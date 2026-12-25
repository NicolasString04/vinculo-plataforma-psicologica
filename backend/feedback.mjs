import nodemailer from "nodemailer";

import {
  initializeApp,
  getApps,
  applicationDefault,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";
import {
  getFirestore,
  FieldValue,
} from "firebase-admin/firestore";

import { randomUUID } from "node:crypto";

import {
  carregarLogoFeedback,
  montarEmailFeedback,
} from "./feedbackTemplate.mjs";

// ================================================
// ELORA BETA — SERVIÇO DE FEEDBACK
// ================================================

const MAX_BODY = 8 * 1024 * 1024;
const MAX_ANEXOS_BYTES = 5 * 1024 * 1024;

const MAX_RELATOS = 5;
const MAX_ANEXOS = 3;

const TIPOS_PERMITIDOS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "text/plain": "txt",
};

const limites = new Map();

function falha(mensagem, status = 400) {
  return Object.assign(
    new Error(mensagem),
    { status }
  );
}

// ================================================
// FIREBASE ADMIN
// ================================================

function obterFirebaseAdmin() {
  let app = getApps().find(
    (item) => item.name === "elora-feedback"
  );

  if (!app) {
    app = initializeApp(
      {
        credential: applicationDefault(),
        projectId: process.env.FIREBASE_PROJECT_ID,
      },
      "elora-feedback"
    );
  }

  return app;
}

function obterFirebaseAuth() {
  return getAuth(obterFirebaseAdmin());
}

function obterFirebaseFirestore() {
  return getFirestore(obterFirebaseAdmin());
}

// ================================================
// AUTENTICAÇÃO
// ================================================

async function autenticar(req) {
  const authorization =
    req.headers.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    throw falha(
      "Faça login antes de enviar feedback.",
      401
    );
  }

  const token = authorization.slice(7);

  const adminAuth = obterFirebaseAuth();

  let usuario;

  try {
    usuario = await adminAuth.verifyIdToken(
      token,
      true
    );

  } catch {
    throw falha(
      "Sessão inválida. Entre novamente.",
      401
    );
  }

  if (!usuario.email_verified) {
    throw falha(
      "Confirme seu e-mail antes de enviar feedback.",
      403
    );
  }

  return usuario;
}

// ================================================
// IDENTIFICAÇÃO AUTOMÁTICA DO USUÁRIO
// ================================================

function normalizarTexto(valor, limite = 150) {
  if (typeof valor !== "string") {
    return "";
  }

  return valor
    .replace(/[\r\n\t]/g, " ")
    .trim()
    .slice(0, limite);
}

function emailValido(email) {
  return (
    typeof email === "string" &&
    email.length <= 254 &&
    /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)
  );
}

async function identificarUsuario(usuario) {
  const adminAuth = obterFirebaseAuth();

  const banco = obterFirebaseFirestore();

  // Recupera o e-mail atual diretamente
  // do Firebase Authentication.

  const conta = await adminAuth.getUser(
    usuario.uid
  );

  if (conta.disabled) {
    throw falha(
      "Esta conta está desativada.",
      403
    );
  }

  if (
    !conta.emailVerified ||
    !emailValido(conta.email)
  ) {
    throw falha(
      "Sua conta precisa de um e-mail válido e confirmado.",
      403
    );
  }

  // Consulta somente o perfil correspondente
  // ao UID autenticado.

  const referencia = banco
    .collection("usuarios")
    .doc(usuario.uid);

  // Recupera apenas os campos necessários.
  // CPF, telefone e outros dados não são consultados.

  const [documento] = await banco.getAll(
    referencia,
    {
      fieldMask: [
        "nome",
        "nomeSocial",
        "tipo",
      ],
    }
  );

  if (!documento.exists) {
    throw falha(
      "Não foi possível localizar seu perfil na Elora.",
      403
    );
  }

  const perfil = documento.data();

  const nomeSocial = normalizarTexto(
    perfil.nomeSocial
  );

  const nomeCadastro = normalizarTexto(
    perfil.nome
  );

  const nome = nomeSocial || nomeCadastro;

  if (!nome) {
    throw falha(
      "Complete seu perfil antes de enviar feedback.",
      403
    );
  }

  const tiposConta = {
    paciente: "Paciente",
    psicologo: "Psicólogo",
  };

  const tipo = Object.hasOwn(
    tiposConta,
    perfil.tipo
  )
    ? tiposConta[perfil.tipo]
    : null;

  if (!tipo) {
    throw falha(
      "Tipo de conta não reconhecido.",
      403
    );
  }

  return {
    nome,
    email: conta.email,
    tipo,
  };
}

// ================================================
// LIMITE DE ENVIO POR USUÁRIO
// ================================================

function verificarLimite(uid) {
  const agora = Date.now();

  const periodo = 60 * 60 * 1000;

  for (const [chave, registro] of limites) {
    if (agora - registro.inicio >= periodo) {
      limites.delete(chave);
    }
  }

  let registro = limites.get(uid);

  if (!registro) {
    registro = {
      inicio: agora,
      total: 0,
    };
  }

  if (registro.total >= 10) {
    throw falha(
      "Limite de envios atingido. Tente novamente mais tarde.",
      429
    );
  }

  registro.total += 1;

  limites.set(uid, registro);
}

// ================================================
// LEITURA SEGURA DO JSON
// ================================================

async function lerDados(req) {
  const partes = [];

  let tamanho = 0;

  for await (const parte of req) {
    const buffer = Buffer.from(parte);

    tamanho += buffer.length;

    if (tamanho > MAX_BODY) {
      throw falha(
        "O envio ultrapassa o tamanho permitido.",
        413
      );
    }

    partes.push(buffer);
  }

  try {
    return JSON.parse(
      Buffer.concat(partes).toString("utf8")
    );

  } catch {
    throw falha("Dados de envio inválidos.");
  }
}

// ================================================
// VALIDAR CONTEÚDO DOS ANEXOS
// ================================================

function assinaturaValida(mime, buffer) {
  switch (mime) {

    case "image/png":
      return buffer.subarray(0, 8).equals(
        Buffer.from([
          137, 80, 78, 71, 13, 10, 26, 10,
        ])
      );

    case "image/jpeg":
      return (
        buffer.length >= 3 &&
        buffer[0] === 255 &&
        buffer[1] === 216 &&
        buffer[2] === 255
      );

    case "image/webp":
      return (
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
      );

    case "application/pdf":
      return (
        buffer.toString("ascii", 0, 5) === "%PDF-"
      );

    case "text/plain":
      try {
        new TextDecoder("utf-8", {
          fatal: true,
        }).decode(buffer);

        return !buffer.includes(0);

      } catch {
        return false;
      }

    default:
      return false;
  }
}

function nomeSeguro(nome) {
  return String(nome || "arquivo")
    .replace(/[/\\]/g, "_")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 100) || "arquivo";
}

// ================================================
// VALIDAR RELATOS
// ================================================

function validarRelatos(dados) {
  if (
    !dados ||
    !Array.isArray(dados.relatos) ||
    dados.relatos.length < 1 ||
    dados.relatos.length > MAX_RELATOS
  ) {
    throw falha(
      "Quantidade de relatos inválida."
    );
  }

  let totalBytes = 0;

  const anexos = [];

  const relatos = dados.relatos.map(
    (relato, indice) => {

      if (
        !relato ||
        !["bug", "feedback"].includes(relato.tipo)
      ) {
        throw falha("Tipo de relato inválido.");
      }

      const titulo =
        typeof relato.titulo === "string"
          ? relato.titulo.trim()
          : "";

      const descricao =
        typeof relato.descricao === "string"
          ? relato.descricao.trim()
          : "";

      if (
        titulo.length < 3 ||
        titulo.length > 120 ||
        descricao.length < 10 ||
        descricao.length > 2000
      ) {
        throw falha(
          "Revise o título e a descrição dos relatos."
        );
      }

      if (
        !Array.isArray(relato.anexos) ||
        relato.anexos.length > MAX_ANEXOS
      ) {
        throw falha(
          "Quantidade de anexos inválida."
        );
      }

      const nomesArquivos = [];

      relato.anexos.forEach((arquivo, i) => {

        if (
          !arquivo ||
          !Object.hasOwn(
            TIPOS_PERMITIDOS,
            arquivo.mime
          ) ||
          typeof arquivo.conteudo !== "string" ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(
            arquivo.conteudo
          ) ||
          arquivo.conteudo.length % 4 !== 0
        ) {
          throw falha("Arquivo inválido.");
        }

        const buffer = Buffer.from(
          arquivo.conteudo,
          "base64"
        );

        totalBytes += buffer.length;

        if (totalBytes > MAX_ANEXOS_BYTES) {
          throw falha(
            "Os anexos devem totalizar até 5 MB.",
            413
          );
        }

        if (!assinaturaValida(arquivo.mime, buffer)) {
          throw falha(
            "O conteúdo do arquivo não corresponde ao formato informado."
          );
        }

        const extensao =
          TIPOS_PERMITIDOS[arquivo.mime];

        const nomeBase = nomeSeguro(
          arquivo.nome
        ).replace(/\.[^.]+$/, "");

        const nome =
          `relato-${indice + 1}-${i + 1}-` +
          `${nomeBase}.${extensao}`;

        anexos.push({
          filename: nome,
          content: buffer,
          contentType: arquivo.mime,
        });

        nomesArquivos.push(nome);
      });

      return {
        tipo: relato.tipo,
        titulo,
        descricao,
        nomesArquivos,
      };
    }
  );

  const areasPermitidas = [
    "inicio",
    "cliente",
    "psicologo",
    "minha-conta",
    "meus-atendimentos",
    "atendimento",
    "triagem",
  ];

  const area = areasPermitidas.includes(dados.area)
    ? dados.area
    : "outra";

  return {
    relatos,
    anexos,
    area,
  };
}

// ================================================
// NOME DAS ÁREAS DO SISTEMA
// ================================================

function nomeArea(area) {
  const areas = {
    inicio: "Página inicial",
    cliente: "Área do paciente",
    psicologo: "Área do psicólogo",
    "minha-conta": "Minha conta",
    "meus-atendimentos": "Meus atendimentos",
    atendimento: "Sala de atendimento",
    triagem: "Triagem psicológica",
    outra: "Outra área do sistema",
  };

  return Object.hasOwn(areas, area)
    ? areas[area]
    : areas.outra;
}

// ================================================
// REGISTRO PARA O PAINEL ADMINISTRATIVO
//
// Guarda título, descrição e metadados. Os anexos
// seguem apenas por e-mail (somente os nomes ficam).
// ================================================

async function salvarReportes(
  feedback,
  identificacao,
  uid,
  protocolo
) {
  try {
    const banco = obterFirebaseFirestore();
    const lote = banco.batch();

    feedback.relatos.forEach((relato, indice) => {
      lote.set(
        banco.collection("reportes").doc(),
        {
          protocolo,
          ordem: indice + 1,
          tipo: relato.tipo,
          titulo: relato.titulo,
          descricao: relato.descricao,
          area: feedback.area,
          tipoConta: identificacao.tipo,
          usuarioUid: uid,
          anexos: relato.nomesArquivos.length,
          status: "novo",
          criadoEm: FieldValue.serverTimestamp(),
        }
      );
    });

    await lote.commit();
  } catch {
    console.error("[Elora Feedback] falha_registro_reporte");
  }
}

// ================================================
// ENVIO DO E-MAIL
// ================================================

async function enviarEmail(dados, usuario) {
  const remetente =
    process.env.FEEDBACK_EMAIL_USER;

  const senha =
    process.env.FEEDBACK_EMAIL_PASS
      ?.replace(/\s/g, "");

  const destino =
    process.env.FEEDBACK_EMAIL_DESTINO;

  // ================================================
  // VERIFICAR CONFIGURAÇÕES
  // ================================================

  if (!remetente || !senha || !destino) {
    throw falha(
      "O serviço de feedback ainda não foi configurado.",
      503
    );
  }

  // ================================================
  // CONFIGURAR NODEMAILER
  // ================================================

  const transportador =
    nodemailer.createTransport({

      service: "gmail",

      auth: {
        user: remetente,
        pass: senha,
      },

      connectionTimeout: 10000,

      greetingTimeout: 10000,

      socketTimeout: 30000,

      disableFileAccess: true,

      disableUrlAccess: true,
    });

  // ================================================
  // INFORMAÇÕES DO ENVIO
  // ================================================

  const protocolo = randomUUID();

  const data = new Date().toLocaleString(
    "pt-BR",
    {
      timeZone: "America/Sao_Paulo",
    }
  );

  try {

    // ================================================
    // CARREGAR LOGO ORIGINAL
    // ================================================

    const logo = await carregarLogoFeedback();

    // ================================================
    // GERAR TEMPLATE PROFISSIONAL
    // ================================================

    const mensagem = montarEmailFeedback({
      dados,

      usuario,

      protocolo,

      data,

      area: nomeArea(dados.area),

      logoDisponivel: Boolean(logo),
    });

    // ================================================
    // ORGANIZAR ANEXOS
    // ================================================

    const anexos = [
      ...dados.anexos,
    ];

    if (logo) {
      anexos.push(logo);
    }

    // ================================================
    // ENCAMINHAR FEEDBACK
    // ================================================

    const resultado =
      await transportador.sendMail({

        from: {
          name: "Elora BETA",
          address: remetente,
        },

        to: destino,

        // Permite responder diretamente
        // ao usuário autenticado.

        replyTo: {
          name: usuario.nome,
          address: usuario.email,
        },

        subject: mensagem.subject,

        // Compatibilidade com leitores
        // que não renderizam HTML.

        text: mensagem.text,

        // Template visual completo.

        html: mensagem.html,

        // Anexos do usuário e logo incorporada.

        attachments: anexos,
      });

    // ================================================
    // VALIDAR RESULTADO
    // ================================================

    if (!resultado.accepted?.length) {
      throw falha(
        "O servidor de e-mail não aceitou o envio.",
        502
      );
    }

    console.log(
      "[Elora Feedback] Envio aceito."
    );

    return protocolo;

  } finally {
    transportador.close();
  }
}

// ================================================
// ROTA PRINCIPAL
// ================================================

export async function processarFeedback(req, res) {
  function responder(status, dados) {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });

    res.end(JSON.stringify(dados));
  }

  if (req.method !== "POST") {
    return responder(405, {
      erro: "Método não permitido.",
    });
  }

  try {
    if (
      !req.headers["content-type"]
        ?.startsWith("application/json")
    ) {
      throw falha(
        "Formato não permitido.",
        415
      );
    }

    // 1. Validar autenticação

    const usuarioAutenticado = await autenticar(req);

    // 2. Controlar limite de envios

    verificarLimite(usuarioAutenticado.uid);

    // 3. Receber os dados do formulário

    const dados = await lerDados(req);

    // 4. Validar relatos e anexos

    const feedback = validarRelatos(dados);

    // 5. Identificar o usuário no Firebase

    const identificacao = await identificarUsuario(
      usuarioAutenticado
    );

    // 6. Encaminhar o feedback identificado

    const protocolo = await enviarEmail(
      feedback,
      identificacao
    );

    // 6.1 Guardar o relato para o painel administrativo.
    // Falha aqui não impede a confirmação do envio.

    await salvarReportes(
      feedback,
      identificacao,
      usuarioAutenticado.uid,
      protocolo
    );

    // 7. Confirmar o envio

    return responder(200, {
      sucesso: true,
      protocolo,
      mensagem: "Feedback encaminhado com sucesso.",
    });

  } catch (erro) {

    // Não registrar informações pessoais,
    // relatos, anexos ou credenciais.

    console.error(
      "[Elora Feedback]",
      erro.code || erro.status || "falha_envio"
    );

    const status =
      Number.isInteger(erro.status) &&
      erro.status >= 400 &&
      erro.status <= 599
        ? erro.status
        : 502;

    return responder(status, {
      erro: erro.status
        ? erro.message
        : "Não foi possível encaminhar o feedback. Tente novamente.",
    });
  }
}