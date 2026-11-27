import {
  doc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import { auth, db } from "../firebase";

import {
  criarDisponibilidadePadrao,
  validarDisponibilidade,
  FUSO_DISPONIBILIDADE,
} from "../utils/disponibilidade";

const COLECAO = "disponibilidades";

// =====================================================
// AUTENTICAÇÃO
// =====================================================

function exigirProfissional(uid) {
  const usuario = auth.currentUser;

  if (
    !usuario ||
    usuario.uid !== uid ||
    !usuario.emailVerified
  ) {
    throw new Error(
      "Entre em uma conta profissional com e-mail confirmado."
    );
  }

  return usuario;
}

// =====================================================
// RENOVAR TOKEN DE AUTENTICAÇÃO
// =====================================================

async function verificarAutorizacao(uid) {
  const usuario = exigirProfissional(uid);

  const resultado =
    await usuario.getIdTokenResult(true);

  exigirProfissional(uid);

  if (resultado.claims.email_verified !== true) {
    throw new Error(
      "O Firebase ainda não reconheceu a confirmação do seu e-mail."
    );
  }

  return usuario;
}

// =====================================================
// CARREGAR CONFIGURAÇÃO
// =====================================================

export async function carregarDisponibilidade(uid) {
  exigirProfissional(uid);

  const referencia = doc(
    db,
    COLECAO,
    uid
  );

  const snapshot =
    await getDocFromServer(referencia);

  exigirProfissional(uid);

  if (!snapshot.exists()) {
    return {
      config: criarDisponibilidadePadrao(),
      revisao: 0,
      existente: false,
    };
  }

  const dados = snapshot.data();

  if (
    dados.psicologoUid !== uid ||
    dados.fuso !== FUSO_DISPONIBILIDADE ||
    !Number.isSafeInteger(dados.revisao) ||
    dados.revisao < 1
  ) {
    throw new Error(
      "A configuração armazenada é inválida."
    );
  }

  return {
    config: validarDisponibilidade(dados),
    revisao: dados.revisao,
    existente: true,
  };
}

// =====================================================
// SALVAR CONFIGURAÇÃO
// =====================================================

export async function salvarDisponibilidade(
  uid,
  config,
  revisaoEsperada
) {
  let etapa = "Verificação da autenticação";

  try {
    await verificarAutorizacao(uid);

    etapa = "Validação da configuração";

    const dados =
      validarDisponibilidade(config);

    if (
      !Number.isSafeInteger(revisaoEsperada) ||
      revisaoEsperada < 0
    ) {
      throw new Error(
        "Revisão da configuração inválida."
      );
    }

    const referencia = doc(
      db,
      COLECAO,
      uid
    );

    etapa = "Início da transação";

    const resultado = await runTransaction(
      db,

      async (transacao) => {
        exigirProfissional(uid);

        etapa = "Leitura do documento";

        const snapshot =
          await transacao.get(referencia);

        const revisaoAtual =
          snapshot.exists()
            ? snapshot.data().revisao
            : 0;

        etapa = "Verificação da revisão";

        if (
          revisaoAtual !== revisaoEsperada
        ) {
          const erro = new Error(
            "Sua disponibilidade foi alterada em outra sessão. Recarregue antes de salvar novamente."
          );

          erro.code =
            "elora/disponibilidade-desatualizada";

          throw erro;
        }

        const novaRevisao =
          revisaoAtual + 1;

        if (
          !Number.isSafeInteger(novaRevisao)
        ) {
          throw new Error(
            "Limite de revisão alcançado."
          );
        }

        exigirProfissional(uid);

        // Estrutura explícita para garantir
        // compatibilidade com firestore.rules.

        const documento = {
          psicologoUid: uid,

          duracao: dados.duracao,

          intervalo: dados.intervalo,

          limite: dados.limite,

          dias: dados.dias,

          fuso: FUSO_DISPONIBILIDADE,

          revisao: novaRevisao,

          atualizadoEm: serverTimestamp(),
        };

        console.info(
          "[ELORA] Preparando salvamento da disponibilidade",
          {
            operacao: snapshot.exists()
              ? "update"
              : "create",

            duracao: documento.duracao,

            intervalo: documento.intervalo,

            limite: documento.limite,

            revisao: documento.revisao,

            dias: Object.keys(documento.dias),

            campos: Object.keys(documento),

            emailVerificado: true,
          }
        );

        etapa = "Gravação e confirmação pelo Firestore";

        transacao.set(
          referencia,
          documento
        );

        return {
          sucesso: true,
          revisao: novaRevisao,
        };
      }
    );

    console.info(
      "[ELORA] Disponibilidade salva com sucesso."
    );

    return resultado;

  } catch (erro) {
    console.error(
      "[ELORA] Erro ao salvar disponibilidade",
      {
        etapa,
        codigo: erro?.code || "sem-codigo",
        mensagem: erro?.message,
      }
    );

    throw erro;
  }
}

// =====================================================
// TRATAMENTO DE ERROS
// =====================================================

export function mensagemErroDisponibilidade(erro) {
  switch (erro?.code) {
    case "permission-denied":
      return (
        "O Firebase recusou a operação de disponibilidade. Consulte o console para identificar a etapa da falha."
      );

    case "unavailable":
      return (
        "Servidor indisponível. Verifique sua conexão."
      );

    case "unauthenticated":
      return (
        "Sua sessão expirou. Entre novamente."
      );

    case "aborted":
      return (
        "Não foi possível confirmar o salvamento. Tente novamente."
      );

    case "elora/disponibilidade-desatualizada":
      return (
        "Sua configuração foi alterada em outra sessão. Recarregue antes de salvar."
      );

    default:
      return (
        erro?.message ||
        "Não foi possível atualizar a disponibilidade."
      );
  }
}