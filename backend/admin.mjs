import {
  initializeApp,
  getApps,
  applicationDefault,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";

import {
  getFirestore,
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

// =====================================================
// ELORA — API ADMINISTRATIVA
//
// Acesso restrito a contas com a permissão
// personalizada `admin: true` (custom claim).
//
// Princípios:
//  - Somente dados agregados e cadastrais mínimos.
//  - Nunca lê relatos de triagem, notas clínicas,
//    mensagens, CPF, telefone ou endereço.
//  - Pacientes aparecem com nome abreviado nos
//    atendimentos.
//  - Toda alteração gera um registro de auditoria.
//  - Não há exclusão de contas: prontuários têm
//    prazo legal de guarda. O controle é por bloqueio.
// =====================================================

const DIA = 86_400_000;
const FUSO_MS = 3 * 60 * 60 * 1000; // America/Sao_Paulo (UTC-3)

const MAX_LISTA = 200;
const MAX_ATENDIMENTOS = 100;
const MAX_REPORTES = 100;

const ACOES_PSICOLOGO = {
  aprovar: {
    statusVerificacao: "aprovado",
    ativo: true,
  },

  rejeitar: {
    statusVerificacao: "rejeitado",
    publicarPerfil: false,
  },

  suspender: {
    ativo: false,
  },

  reativar: {
    ativo: true,
  },

  // Também impede o login da conta.
  bloquear: {
    ativo: false,
    _bloqueio: true,
  },

  desbloquear: {
    ativo: true,
    _bloqueio: false,
  },
};

const STATUS_REPORTE = [
  "novo",
  "em_analise",
  "resolvido",
  "arquivado",
];

const STATUS_AGENDAMENTO = [
  "solicitado",
  "pendente",
  "aceito",
  "confirmado",
  "recusado",
  "cancelado",
  "encerrado",
  "expirado",
];

function falha(status, mensagem) {
  return Object.assign(
    new Error(mensagem),
    { status }
  );
}

// =====================================================
// FIREBASE ADMIN
// =====================================================

function obterAdmin() {
  const app =
    getApps().find(
      (a) => a.name === "elora-feedback"
    ) ||
    initializeApp(
      {
        credential: applicationDefault(),

        projectId:
          process.env.FIREBASE_PROJECT_ID,
      },

      "elora-feedback"
    );

  return {
    auth: getAuth(app),
    db: getFirestore(app),
  };
}

// =====================================================
// RESPOSTAS E LEITURA
// =====================================================

function responder(res, status, dados) {
  res.writeHead(status, {
    "Content-Type":
      "application/json; charset=utf-8",

    "Cache-Control": "no-store",

    "X-Content-Type-Options": "nosniff",
  });

  res.end(JSON.stringify(dados));
}

async function lerJson(req) {
  const partes = [];

  let tamanho = 0;

  for await (const parte of req) {
    tamanho += parte.length;

    if (tamanho > 2048) {
      throw falha(413, "Mensagem muito longa.");
    }

    partes.push(Buffer.from(parte));
  }

  try {
    const dados = JSON.parse(
      Buffer.concat(partes).toString("utf8") ||
        "{}"
    );

    if (
      !dados ||
      typeof dados !== "object" ||
      Array.isArray(dados)
    ) {
      throw new Error();
    }

    return dados;
  } catch {
    throw falha(400, "JSON inválido.");
  }
}

// =====================================================
// AUTORIZAÇÃO: SOMENTE ADMINISTRADORES
// =====================================================

async function exigirAdmin(req, auth) {
  const cabecalho =
    req.headers.authorization;

  const token =
    typeof cabecalho === "string" &&
    cabecalho.length <= 8192
      ? /^Bearer (\S+)$/.exec(cabecalho)?.[1]
      : null;

  if (!token) {
    throw falha(401, "Faça login novamente.");
  }

  let conta;

  try {
    conta = await auth.verifyIdToken(
      token,
      true
    );
  } catch {
    throw falha(401, "Sessão inválida.");
  }

  // Resposta idêntica para quem não é admin,
  // sem revelar a existência do painel.

  if (
    conta.admin !== true ||
    conta.email_verified !== true
  ) {
    throw falha(403, "Acesso restrito.");
  }

  return conta;
}

// =====================================================
// UTILITÁRIOS
// =====================================================

function iso(valor) {
  return typeof valor?.toDate === "function"
    ? valor.toDate().toISOString()
    : null;
}

function ms(valor) {
  return typeof valor?.toMillis === "function"
    ? valor.toMillis()
    : 0;
}

function texto(valor, limite = 200) {
  return typeof valor === "string"
    ? valor.slice(0, limite)
    : "";
}

function listaTexto(valor, itens = 12) {
  return Array.isArray(valor)
    ? valor
        .filter((v) => typeof v === "string")
        .slice(0, itens)
        .map((v) => v.slice(0, 80))
    : [];
}

function nomeAbreviado(nome) {
  const partes = texto(nome, 120)
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (partes.length === 0) return "";
  if (partes.length === 1) return partes[0];

  return `${partes[0]} ${partes.at(-1)[0]}.`;
}

function chaveDia(milissegundos) {
  return new Date(milissegundos - FUSO_MS)
    .toISOString()
    .slice(0, 10);
}

async function contar(consulta) {
  const resultado =
    await consulta.count().get();

  return resultado.data().count;
}

// Contas desativadas no Firebase Authentication.

async function contasBloqueadas(auth, uids) {
  const bloqueadas = new Set();

  try {
    for (let i = 0; i < uids.length; i += 100) {
      const lote = uids
        .slice(i, i + 100)
        .map((uid) => ({ uid }));

      const resultado = await auth.getUsers(lote);

      for (const u of resultado.users) {
        if (u.disabled) bloqueadas.add(u.uid);
      }
    }
  } catch {
    // Sem a informação, a lista continua utilizável.
  }

  return bloqueadas;
}

async function nomesPorUid(db, uids) {
  const unicos = [...new Set(uids)].filter(Boolean);

  if (unicos.length === 0) return new Map();

  const documentos = await db.getAll(
    ...unicos.map((uid) =>
      db.collection("usuarios").doc(uid)
    ),
    { fieldMask: ["nome", "nomeSocial"] }
  );

  return new Map(
    documentos.map((doc) => {
      const d = doc.exists ? doc.data() : {};

      return [
        doc.id,
        texto(d.nomeSocial || d.nome, 120),
      ];
    })
  );
}

// =====================================================
// RESUMO (DASHBOARD)
// =====================================================

async function resumo(db) {
  const usuarios = db.collection("usuarios");
  const psicologos = db.collection("psicologos");
  const agendamentos = db.collection("agendamentos");
  const reportes = db.collection("reportes");

  const desde = Timestamp.fromMillis(
    Date.now() - 30 * DIA
  );

  const [
    pacientes,
    totalPsicologos,
    pendentes,
    aprovados,
    rejeitados,
    suspensos,
    contasTeste,
    totalAgendamentos,
    realizados,
    relatorios,
    avaliacoes,
    triagens,
    plantoes,
    acompanhamentosAtivos,
    reportesNovos,
    porStatus,
    recentes,
    ultimosReportes,
    ultimosPsicologos,
    ultimosAtendimentos,
  ] = await Promise.all([
    contar(usuarios.where("tipo", "==", "paciente")),

    contar(psicologos),

    contar(
      psicologos.where(
        "statusVerificacao",
        "==",
        "pendente"
      )
    ),

    contar(
      psicologos.where(
        "statusVerificacao",
        "in",
        ["aprovado", "verificado"]
      )
    ),

    contar(
      psicologos.where(
        "statusVerificacao",
        "==",
        "rejeitado"
      )
    ),

    contar(psicologos.where("ativo", "==", false)),

    contar(
      psicologos.where("contaTeste", "==", true)
    ),

    contar(agendamentos),

    contar(
      agendamentos.where("status", "==", "encerrado")
    ),

    // Somente a contagem. O conteúdo é clínico
    // e nunca é lido pelo painel.
    contar(db.collection("relatorios")),

    contar(db.collection("avaliacoesPaciente")),

    contar(db.collectionGroup("registros")),

    contar(db.collection("solicitacoesPlantao")),

    contar(
      db
        .collection("acompanhamentos")
        .where("status", "==", "ativo")
    ),

    contar(reportes.where("status", "==", "novo")),

    Promise.all(
      STATUS_AGENDAMENTO.map(async (status) => [
        status,
        await contar(
          agendamentos.where("status", "==", status)
        ),
      ])
    ),

    agendamentos
      .where("criadoEm", ">=", desde)
      .select("criadoEm")
      .get(),

    reportes
      .orderBy("criadoEm", "desc")
      .limit(5)
      .get(),

    psicologos
      .orderBy("criadoEm", "desc")
      .limit(5)
      .get(),

    agendamentos
      .orderBy("criadoEm", "desc")
      .limit(5)
      .get(),
  ]);

  // Atendimentos criados por dia (últimos 30 dias).

  const porDia = new Map();

  for (const doc of recentes.docs) {
    const chave = chaveDia(ms(doc.data().criadoEm));
    porDia.set(chave, (porDia.get(chave) ?? 0) + 1);
  }

  const serie = Array.from({ length: 30 }, (_, i) => {
    const instante = Date.now() - (29 - i) * DIA;
    const data = chaveDia(instante);

    return { data, total: porDia.get(data) ?? 0 };
  });

  // Atividade recente (sem dados pessoais sensíveis).

  const atividade = [
    ...ultimosReportes.docs.map((doc) => {
      const d = doc.data();

      return {
        tipo: "reporte",
        texto: `Novo ${
          d.tipo === "bug" ? "bug" : "feedback"
        }: ${texto(d.titulo, 80)}`,
        em: iso(d.criadoEm),
      };
    }),

    ...ultimosPsicologos.docs.map((doc) => {
      const d = doc.data();

      return {
        tipo: "psicologo",
        texto: `Novo psicólogo cadastrado: ${nomeAbreviado(
          d.nomePublico
        )}`,
        em: iso(d.criadoEm),
      };
    }),

    ...ultimosAtendimentos.docs.map((doc) => {
      const d = doc.data();

      return {
        tipo: "atendimento",
        texto: `Atendimento ${texto(d.status, 20) || "criado"}`,
        em: iso(d.criadoEm),
      };
    }),
  ]
    .filter((a) => a.em)
    .sort((a, b) => b.em.localeCompare(a.em))
    .slice(0, 8);

  return {
    geradoEm: new Date().toISOString(),

    pacientes,

    psicologos: {
      total: totalPsicologos,
      pendentes,
      aprovados,
      rejeitados,
      suspensos,
      contasTeste,
    },

    agendamentos: {
      total: totalAgendamentos,
      realizados,

      porStatus: Object.fromEntries(
        porStatus.filter(([, total]) => total > 0)
      ),
    },

    serieAtendimentos: serie,

    acompanhamentosAtivos,
    relatorios,
    avaliacoes,
    triagens,
    plantoes,
    reportesNovos,
    atividade,
  };
}

// =====================================================
// PSICÓLOGOS
// =====================================================

async function listarPsicologos(db, auth) {
  const consulta = await db
    .collection("psicologos")
    .orderBy("criadoEm", "desc")
    .limit(MAX_LISTA)
    .get();

  const bloqueadas = await contasBloqueadas(
    auth,
    consulta.docs.map((doc) => doc.id)
  );

  return {
    limite: MAX_LISTA,

    psicologos: consulta.docs.map((doc) => {
      const d = doc.data();

      return {
        uid: doc.id,

        nome: texto(d.nomePublico, 120),
        crp: texto(d.crp, 40),
        areaAtuacao: texto(d.areaAtuacao, 120),

        especialidades: listaTexto(d.especialidades),
        abordagens: listaTexto(d.abordagens),
        modalidades: listaTexto(d.modalidades, 4),
        biografia: texto(d.biografia, 600),

        aceitaAgendamentos:
          d.aceitaAgendamentos !== false,

        atendimentoEspontaneo:
          d.atendimentoEspontaneo === true,

        statusVerificacao:
          d.statusVerificacao ?? "pendente",

        ativo: d.ativo !== false,

        bloqueado: bloqueadas.has(doc.id),

        contaTeste: d.contaTeste === true,

        criadoEm: iso(d.criadoEm),
      };
    }),
  };
}

function validarUid(uid) {
  if (
    typeof uid !== "string" ||
    !/^[A-Za-z0-9]{6,128}$/.test(uid)
  ) {
    throw falha(400, "Conta inválida.");
  }

  return uid;
}

async function alterarBloqueio(auth, uid, bloquear) {
  await auth.updateUser(uid, { disabled: bloquear });

  if (bloquear) {
    await auth.revokeRefreshTokens(uid);
  }
}

async function alterarPsicologo(
  db,
  auth,
  admin,
  dados
) {
  const uid = validarUid(dados.uid);
  const { acao } = dados;

  if (
    typeof acao !== "string" ||
    !Object.hasOwn(ACOES_PSICOLOGO, acao)
  ) {
    throw falha(400, "Ação inválida.");
  }

  if (uid === admin.uid) {
    throw falha(400, "Você não pode alterar a própria conta.");
  }

  const { _bloqueio, ...alteracoes } =
    ACOES_PSICOLOGO[acao];

  const referencia = db
    .collection("psicologos")
    .doc(uid);

  await db.runTransaction(async (t) => {
    const atual = await t.get(referencia);

    if (!atual.exists) {
      throw falha(
        404,
        "Psicólogo não encontrado."
      );
    }

    t.update(referencia, {
      ...alteracoes,

      verificadoPor: admin.uid,

      verificadoEm: FieldValue.serverTimestamp(),
    });

    t.set(db.collection("auditoriaAdmin").doc(), {
      adminUid: admin.uid,
      acao,
      alvo: "psicologo",
      alvoUid: uid,
      em: FieldValue.serverTimestamp(),
    });
  });

  if (typeof _bloqueio === "boolean") {
    await alterarBloqueio(auth, uid, _bloqueio);
  }

  return { ok: true };
}

// =====================================================
// PACIENTES
// =====================================================

async function listarPacientes(db, auth) {
  const consulta = await db
    .collection("usuarios")
    .where("tipo", "==", "paciente")
    .select("nome", "nomeSocial", "email", "criadoEm")
    .limit(500)
    .get();

  const linhas = consulta.docs
    .map((doc) => {
      const d = doc.data();

      return {
        uid: doc.id,
        nome: texto(d.nomeSocial || d.nome, 120),
        email: texto(d.email, 254),
        criadoEm: iso(d.criadoEm),
        _ordem: ms(d.criadoEm),
      };
    })
    .sort((a, b) => b._ordem - a._ordem)
    .slice(0, MAX_LISTA);

  const bloqueadas = await contasBloqueadas(
    auth,
    linhas.map((l) => l.uid)
  );

  return {
    limite: MAX_LISTA,

    pacientes: linhas.map(({ _ordem, ...l }) => ({
      ...l,
      bloqueado: bloqueadas.has(l.uid),
    })),
  };
}

async function alterarPaciente(
  db,
  auth,
  admin,
  dados
) {
  const uid = validarUid(dados.uid);
  const { acao } = dados;

  if (!["bloquear", "desbloquear"].includes(acao)) {
    throw falha(400, "Ação inválida.");
  }

  if (uid === admin.uid) {
    throw falha(400, "Você não pode alterar a própria conta.");
  }

  const perfil = await db
    .collection("usuarios")
    .doc(uid)
    .get();

  if (!perfil.exists || perfil.data().tipo !== "paciente") {
    throw falha(404, "Paciente não encontrado.");
  }

  await alterarBloqueio(auth, uid, acao === "bloquear");

  await db.collection("auditoriaAdmin").doc().set({
    adminUid: admin.uid,
    acao,
    alvo: "paciente",
    alvoUid: uid,
    em: FieldValue.serverTimestamp(),
  });

  return { ok: true };
}

// =====================================================
// REPORTES (BUGS E FEEDBACKS)
// =====================================================

async function listarReportes(db) {
  const consulta = await db
    .collection("reportes")
    .orderBy("criadoEm", "desc")
    .limit(MAX_REPORTES)
    .get();

  return {
    limite: MAX_REPORTES,

    reportes: consulta.docs.map((doc) => {
      const d = doc.data();

      return {
        id: doc.id,
        tipo: d.tipo === "bug" ? "bug" : "feedback",
        titulo: texto(d.titulo, 120),
        descricao: texto(d.descricao, 2000),
        area: texto(d.area, 40),
        tipoConta: texto(d.tipoConta, 20),
        anexos: Number.isInteger(d.anexos) ? d.anexos : 0,
        status: STATUS_REPORTE.includes(d.status)
          ? d.status
          : "novo",
        criadoEm: iso(d.criadoEm),
      };
    }),
  };
}

async function alterarReporte(db, admin, dados) {
  const { id, status } = dados;

  if (
    typeof id !== "string" ||
    !/^[A-Za-z0-9]{10,40}$/.test(id)
  ) {
    throw falha(400, "Reporte inválido.");
  }

  if (!STATUS_REPORTE.includes(status)) {
    throw falha(400, "Situação inválida.");
  }

  const referencia = db.collection("reportes").doc(id);

  const atual = await referencia.get();

  if (!atual.exists) {
    throw falha(404, "Reporte não encontrado.");
  }

  await referencia.update({
    status,
    atualizadoPor: admin.uid,
    atualizadoEm: FieldValue.serverTimestamp(),
  });

  await db.collection("auditoriaAdmin").doc().set({
    adminUid: admin.uid,
    acao: "reporte_status",
    alvo: "reporte",
    alvoId: id,
    status,
    em: FieldValue.serverTimestamp(),
  });

  return { ok: true };
}

// =====================================================
// ATENDIMENTOS
// =====================================================

async function listarAtendimentos(db) {
  const consulta = await db
    .collection("agendamentos")
    .orderBy("criadoEm", "desc")
    .limit(MAX_ATENDIMENTOS)
    .get();

  const nomes = await nomesPorUid(
    db,
    consulta.docs.flatMap((doc) => [
      doc.data().psicologoUid,
      doc.data().pacienteUid,
    ])
  );

  return {
    limite: MAX_ATENDIMENTOS,

    atendimentos: consulta.docs.map((doc) => {
      const d = doc.data();

      return {
        id: doc.id,
        status: texto(d.status, 20),
        tipo:
          d.tipoAtendimento === "espontaneo"
            ? "espontaneo"
            : "agendado",
        psicologo: nomes.get(d.psicologoUid) || "—",
        paciente:
          nomeAbreviado(nomes.get(d.pacienteUid)) ||
          "—",
        inicioEm: iso(d.inicioEm),
        criadoEm: iso(d.criadoEm),
      };
    }),
  };
}

// =====================================================
// ADMINISTRADORES (CONFIGURAÇÕES)
// =====================================================

async function listarAdmins(auth) {
  const resultado = await auth.listUsers(1000);

  return {
    admins: resultado.users
      .filter((u) => u.customClaims?.admin === true)
      .map((u) => ({
        uid: u.uid,
        email: texto(u.email, 254),
        nome: texto(u.displayName, 120),
        emailVerificado: u.emailVerified === true,
      })),
  };
}

async function alterarAdmin(auth, db, admin, dados) {
  const { acao } = dados;
  const email =
    typeof dados.email === "string"
      ? dados.email.trim().toLowerCase()
      : "";

  if (
    email.length > 254 ||
    !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)
  ) {
    throw falha(400, "E-mail inválido.");
  }

  if (!["conceder", "remover"].includes(acao)) {
    throw falha(400, "Ação inválida.");
  }

  let conta;

  try {
    conta = await auth.getUserByEmail(email);
  } catch {
    throw falha(
      404,
      "Nenhuma conta encontrada com este e-mail."
    );
  }

  if (acao === "remover" && conta.uid === admin.uid) {
    throw falha(
      400,
      "Você não pode remover a própria permissão."
    );
  }

  await auth.setCustomUserClaims(conta.uid, {
    ...(conta.customClaims ?? {}),
    admin: acao === "conceder" ? true : null,
  });

  await auth.revokeRefreshTokens(conta.uid);

  await db.collection("auditoriaAdmin").doc().set({
    adminUid: admin.uid,
    acao: `admin_${acao}`,
    alvo: "admin",
    alvoUid: conta.uid,
    em: FieldValue.serverTimestamp(),
  });

  return { ok: true };
}

// =====================================================
// ROTEADOR
// =====================================================

export async function processarAdmin(
  req,
  res,
  servicos = null
) {
  try {
    const { auth, db } =
      servicos ?? obterAdmin();

    const admin = await exigirAdmin(req, auth);

    const chave = `${req.method} ${req.url}`;

    switch (chave) {
      case "GET /api/admin/resumo":
        return responder(res, 200, await resumo(db));

      case "GET /api/admin/psicologos":
        return responder(
          res,
          200,
          await listarPsicologos(db, auth)
        );

      case "POST /api/admin/psicologos/status":
        return responder(
          res,
          200,
          await alterarPsicologo(
            db,
            auth,
            admin,
            await lerJson(req)
          )
        );

      case "GET /api/admin/pacientes":
        return responder(
          res,
          200,
          await listarPacientes(db, auth)
        );

      case "POST /api/admin/pacientes/status":
        return responder(
          res,
          200,
          await alterarPaciente(
            db,
            auth,
            admin,
            await lerJson(req)
          )
        );

      case "GET /api/admin/reportes":
        return responder(
          res,
          200,
          await listarReportes(db)
        );

      case "POST /api/admin/reportes/status":
        return responder(
          res,
          200,
          await alterarReporte(
            db,
            admin,
            await lerJson(req)
          )
        );

      case "GET /api/admin/atendimentos":
        return responder(
          res,
          200,
          await listarAtendimentos(db)
        );

      case "GET /api/admin/admins":
        return responder(
          res,
          200,
          await listarAdmins(auth)
        );

      case "POST /api/admin/admins/alterar":
        return responder(
          res,
          200,
          await alterarAdmin(
            auth,
            db,
            admin,
            await lerJson(req)
          )
        );

      default:
        throw falha(404, "Rota não encontrada.");
    }
  } catch (erro) {
    const status =
      Number.isInteger(erro?.status) &&
      erro.status >= 400 &&
      erro.status <= 599
        ? erro.status
        : 500;

    if (status >= 500) {
      console.error(
        `[elora-admin] Falha interna: status=${status}`
      );
    }

    return responder(res, status, {
      erro:
        status < 500
          ? erro.message
          : "Não foi possível concluir a operação.",
    });
  }
}
