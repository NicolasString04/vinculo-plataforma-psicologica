/**
 * ELORA — AVALIAÇÕES PÓS-ATENDIMENTO
 * Autor: Nicolas Stringari da Silva
 * BETA 0.1
 */

import {
  doc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import { auth, db } from "../firebase";

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const COLECOES = {
  paciente: "avaliacoesPaciente",
  psicologo: "avaliacoesPsicologo",
};

export const CRITERIOS_PACIENTE = [
  { id: "acolhimento", nome: "Acolhimento e respeito" },
  { id: "comunicacao", nome: "Clareza na comunicação" },
  { id: "pontualidade", nome: "Pontualidade" },
  { id: "conforto", nome: "Conforto durante o atendimento" },
];

export const MAX_COMENTARIO = 1000;
export const MAX_OBSERVACOES = 1000;

// =====================================================
// VALIDADORES
// =====================================================

function exigirConta() {
  const usuario = auth.currentUser;

  if (!usuario) {
    throw new Error(
      "Sua sessão expirou. Entre novamente."
    );
  }

  if (!usuario.emailVerified) {
    throw new Error(
      "Confirme seu e-mail antes de avaliar."
    );
  }

  return usuario;
}

function validarId(id) {
  if (
    typeof id !== "string" ||
    !id.trim() ||
    id.includes("/") ||
    id.length > 128 ||
    id === "demo" ||
    id.startsWith("demo-")
  ) {
    throw new Error(
      "Identificador de atendimento inválido."
    );
  }
}

function validarPerfil(perfil) {
  if (!["paciente", "psicologo"].includes(perfil)) {
    throw new Error("Perfil inválido.");
  }
}

function validarNota(nota, obrigatoria = true) {
  if (
    !obrigatoria &&
    (nota === null || nota === undefined || nota === 0)
  ) {
    return null;
  }

  if (
    !Number.isInteger(nota) ||
    nota < 1 ||
    nota > 5
  ) {
    throw new Error(
      "Selecione uma avaliação entre 1 e 5 estrelas."
    );
  }

  return nota;
}

function validarTexto(valor, limite) {
  if (typeof valor !== "string") {
    throw new Error("Texto inválido.");
  }

  const texto = valor.trim();

  if (texto.length > limite) {
    throw new Error(
      `O texto ultrapassa o limite de ${limite} caracteres.`
    );
  }

  return texto;
}

function validarOpcao(valor, permitidos, mensagem) {
  if (!permitidos.includes(valor)) {
    throw new Error(mensagem);
  }

  return valor;
}

// =====================================================
// VALIDAR VÍNCULO COM O ATENDIMENTO
// =====================================================

function validarAtendimento(
  atendimento,
  usuario,
  perfil
) {
  const campo =
    perfil === "psicologo"
      ? "psicologoUid"
      : "pacienteUid";

  if (atendimento[campo] !== usuario.uid) {
    throw new Error(
      "Você não possui autorização para avaliar este atendimento."
    );
  }

  if (atendimento.status !== "concluido") {
    throw new Error(
      "Somente atendimentos concluídos podem ser avaliados."
    );
  }
}

function validarSessaoAtual(usuario) {
  if (auth.currentUser?.uid !== usuario.uid) {
    throw new Error(
      "Sua conta foi alterada durante a operação."
    );
  }
}

// =====================================================
// AVALIAÇÃO DO PACIENTE
// =====================================================

function organizarAvaliacaoPaciente(dados) {
  return {
    notaGeral: validarNota(dados.notaGeral),

    criterios: Object.fromEntries(
      CRITERIOS_PACIENTE.map(({ id }) => [
        id,
        validarNota(dados.criterios?.[id], false),
      ])
    ),

    comentario: validarTexto(
      dados.comentario ?? "",
      MAX_COMENTARIO
    ),
  };
}

// =====================================================
// VALIDAR DATA DE RETORNO
// =====================================================

function dataValida(valor) {
  if (
    typeof valor !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(valor)
  ) {
    return false;
  }

  const data = new Date(`${valor}T12:00:00Z`);

  return (
    Number.isFinite(data.getTime()) &&
    data.toISOString().slice(0, 10) === valor
  );
}

function organizarRetorno(retorno = {}, atendimento) {
  const tipo = validarOpcao(
    retorno.tipo,

    [
      "7_dias",
      "15_dias",
      "30_dias",
      "personalizado",
      "indefinido",
    ],

    "Selecione uma opção de retorno."
  );

  if (tipo === "personalizado") {
    if (
      !dataValida(retorno.data) ||
      !dataValida(atendimento.data) ||
      retorno.data <= atendimento.data
    ) {
      throw new Error(
        "Selecione uma data posterior ao atendimento."
      );
    }

    return {
      tipo,
      data: retorno.data,
    };
  }

  return {
    tipo,
    data: null,
  };
}

// =====================================================
// REGISTRO PÓS-ATENDIMENTO DO PSICÓLOGO
//
// Não possui estrelas, notas ou classificação
// do paciente.
// =====================================================

function organizarAvaliacaoPsicologo(
  dados,
  atendimento
) {
  const comparecimento = validarOpcao(
    dados.comparecimento,

    [
      "presente",
      "atraso",
      "ausente",
    ],

    "Informe o comparecimento do paciente."
  );

  const resultadoSessao = validarOpcao(
    dados.resultadoSessao,

    [
      "normal",
      "parcial",
      "problema_tecnico",
      "nao_realizado_ausencia",
      "outro",
    ],

    "Informe como ocorreu o atendimento."
  );

  const continuidade = validarOpcao(
    dados.continuidade,

    [
      "acompanhamento",
      "pontual",
      "encaminhamento",
      "encerramento",
      "indefinida",
    ],

    "Informe a continuidade do acompanhamento."
  );

  // Impedir registros contraditórios.

  if (
    (comparecimento === "ausente") !==
    (resultadoSessao === "nao_realizado_ausencia")
  ) {
    throw new Error(
      "O comparecimento e o resultado da sessão são incompatíveis."
    );
  }

  return {
    comparecimento,

    resultadoSessao,

    continuidade,

    retorno: organizarRetorno(
      dados.retorno,
      atendimento
    ),

    observacoes: validarTexto(
      dados.observacoes ?? "",
      MAX_OBSERVACOES
    ),
  };
}

// =====================================================
// CONSULTAR AVALIAÇÃO EXISTENTE
// =====================================================

export async function consultarAvaliacaoAtendimento(
  agendamentoId,
  perfil
) {
  const usuario = exigirConta();

  validarId(agendamentoId);
  validarPerfil(perfil);

  const agendamento = await getDocFromServer(
    doc(db, "agendamentos", agendamentoId)
  );

  if (!agendamento.exists()) {
    throw new Error(
      "Atendimento não encontrado."
    );
  }

  validarAtendimento(
    agendamento.data(),
    usuario,
    perfil
  );

  const avaliacao = await getDocFromServer(
    doc(db, COLECOES[perfil], agendamentoId)
  );

  validarSessaoAtual(usuario);

  if (!avaliacao.exists()) {
    return null;
  }

  return {
    ...avaliacao.data(),
    id: avaliacao.id,
  };
}

// =====================================================
// SALVAR AVALIAÇÃO
// =====================================================

async function salvarAvaliacao(
  agendamentoId,
  perfil,
  dados
) {
  const usuario = exigirConta();

  validarId(agendamentoId);
  validarPerfil(perfil);

  const referenciaAgendamento = doc(
    db,
    "agendamentos",
    agendamentoId
  );

  const referenciaAvaliacao = doc(
    db,
    COLECOES[perfil],
    agendamentoId
  );

  return runTransaction(
    db,

    async (transacao) => {
      const registroAgendamento =
        await transacao.get(referenciaAgendamento);

      if (!registroAgendamento.exists()) {
        throw new Error(
          "Atendimento não encontrado."
        );
      }

      const atendimento =
        registroAgendamento.data();

      validarAtendimento(
        atendimento,
        usuario,
        perfil
      );

      // Validar o tipo de perfil.

      const cadastro = await transacao.get(
        doc(db, "usuarios", usuario.uid)
      );

      if (
        !cadastro.exists() ||
        cadastro.data().tipo !== perfil
      ) {
        throw new Error(
          "Perfil não autorizado."
        );
      }

      // Restringir os registros profissionais
      // às contas autorizadas para a BETA.

      if (perfil === "psicologo") {
        const profissional =
          await transacao.get(
            doc(db, "psicologos", usuario.uid)
          );

        if (
          !profissional.exists() ||
          profissional.data().contaTeste !== true ||
          profissional.data().ativo === false
        ) {
          throw new Error(
            "Perfil profissional não autorizado."
          );
        }
      }

      // Uma avaliação por participante
      // em cada atendimento.

      const registroAvaliacao =
        await transacao.get(referenciaAvaliacao);

      if (registroAvaliacao.exists()) {
        const erro = new Error(
          "Este atendimento já foi avaliado por você."
        );

        erro.code = "elora/avaliacao-existente";

        throw erro;
      }

      const avaliacao =
        perfil === "paciente"

          ? organizarAvaliacaoPaciente(dados)

          : organizarAvaliacaoPsicologo(
              dados,
              atendimento
            );

      validarSessaoAtual(usuario);

      transacao.set(
        referenciaAvaliacao,

        {
          agendamentoId,

          pacienteUid:
            atendimento.pacienteUid,

          psicologoUid:
            atendimento.psicologoUid,

          ...avaliacao,

          criadoEm:
            serverTimestamp(),
        }
      );

      return {
        sucesso: true,
        agendamentoId,
        perfil,
      };
    }
  );
}

// =====================================================
// EXPORTAÇÕES
// =====================================================

export function avaliarComoPaciente(
  agendamentoId,
  dados
) {
  return salvarAvaliacao(
    agendamentoId,
    "paciente",
    dados
  );
}

export function avaliarComoPsicologo(
  agendamentoId,
  dados
) {
  return salvarAvaliacao(
    agendamentoId,
    "psicologo",
    dados
  );
}

// =====================================================
// TRATAMENTO DE ERROS
// =====================================================

export function mensagemErroAvaliacao(erro) {
  switch (erro?.code) {
    case "elora/avaliacao-existente":
      return "Você já avaliou este atendimento.";

    case "permission-denied":
      return "O Firebase não autorizou esta avaliação.";

    case "unavailable":
      return "Servidor indisponível. Verifique sua conexão.";

    case "unauthenticated":
      return "Sua sessão expirou. Entre novamente.";

    case "aborted":
      return "Não foi possível confirmar o registro. Tente novamente.";

    default:
      return (
        erro?.message ||
        "Não foi possível registrar a avaliação."
      );
  }
}