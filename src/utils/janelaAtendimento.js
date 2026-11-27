/**
 * ELORA — JANELA DE ATENDIMENTO
 * BETA 0.1
 *
 * Compatibilidade com duração variável.
 */

// =====================================================
// CONFIGURAÇÕES
// =====================================================

export const FUSO_SESSAO =
  "America/Sao_Paulo";

export const ANTECEDENCIA_SESSAO_MIN = 10;

// Mantido para compatibilidade com imports antigos.

export const DURACAO_SESSAO_MIN = 50;

// NOVO — DURAÇÕES PERMITIDAS

export const DURACOES_SESSAO =
  Object.freeze([
    30,
    40,
    45,
    50,
    60,
    90,
  ]);

export const STATUS_TERMINAIS =
  Object.freeze([
    "concluido",
    "cancelado",
    "recusado",
  ]);

const MINUTO_MS = 60_000;

// =====================================================
// IDENTIFICAR HORÁRIO DO FIRESTORE
// =====================================================

function inicioFirestoreEmMs(agendamento) {
  const timestamp =
    agendamento?.inicioEm;

  if (
    !timestamp ||
    typeof timestamp.toMillis !== "function"
  ) {
    return NaN;
  }

  const inicio =
    timestamp.toMillis();

  return Number.isFinite(inicio)

    ? inicio

    : NaN;
}

// =====================================================
// IDENTIFICAR HORÁRIO DO AGENDAMENTO
// =====================================================

export function inicioAgendamentoEmMs(
  agendamento
) {
  const inicioFirestore =
    inicioFirestoreEmMs(agendamento);

  if (
    Number.isFinite(inicioFirestore)
  ) {
    return inicioFirestore;
  }

  // Compatibilidade para exibição de dados antigos.
  // Não autoriza a entrada na sala sem timestamp.

  if (
    !agendamento?.data ||
    !agendamento?.hora
  ) {
    return NaN;
  }

  if (
    typeof agendamento.data !== "string" ||
    typeof agendamento.hora !== "string"
  ) {
    return NaN;
  }

  const formatoData =
    /^\d{4}-\d{2}-\d{2}$/;

  const formatoHora =
    /^([01]\d|2[0-3]):[0-5]\d$/;

  if (
    !formatoData.test(agendamento.data) ||

    !formatoHora.test(agendamento.hora)
  ) {
    return NaN;
  }

  return Date.parse(
    `${agendamento.data}T${agendamento.hora}:00-03:00`
  );
}

// =====================================================
// FORMATAR HORÁRIO
// =====================================================

export function formatarInicioSessao(
  agendamento
) {
  const inicio =
    inicioAgendamentoEmMs(agendamento);

  if (
    !Number.isFinite(inicio)
  ) {
    return "Horário não informado";
  }

  return new Intl.DateTimeFormat(
    "pt-BR",

    {
      timeZone: FUSO_SESSAO,

      dateStyle: "short",

      timeStyle: "short",
    }
  ).format(
    new Date(inicio)
  );
}

// =====================================================
// IDENTIFICAR ATENDIMENTO ENCERRADO
// =====================================================

export function atendimentoEncerrado(
  agendamento
) {
  return STATUS_TERMINAIS.includes(
    agendamento?.status
  );
}

// =====================================================
// MOTIVOS DE BLOQUEIO
// =====================================================

function motivoStatus(status) {
  switch (status) {
    case "concluido":
      return (
        "Este atendimento já foi concluído. " +
        "A sala não permite novos acessos."
      );

    case "cancelado":
      return (
        "Este atendimento foi cancelado."
      );

    case "recusado":
      return (
        "Esta solicitação foi recusada pelo profissional."
      );

    case "solicitado":
      return (
        "Aguardando confirmação do psicólogo."
      );

    default:
      return (
        "Somente agendamentos confirmados permitem entrar na sala."
      );
  }
}

// =====================================================
// CALCULAR JANELA DA SESSÃO
//
// NOVO:
// A duração vem do próprio agendamento.
// =====================================================

function calcularHorarios(agendamento) {
  const inicio =
    inicioFirestoreEmMs(agendamento);

  const duracao =
    agendamento?.duracao;

  if (
    !Number.isFinite(inicio) ||

    !DURACOES_SESSAO.includes(duracao)
  ) {
    return null;
  }

  const abertura =
    inicio -
    ANTECEDENCIA_SESSAO_MIN *
      MINUTO_MS;

  const encerramento =
    inicio +
    duracao * MINUTO_MS;

  return {
    inicio,

    abertura,

    encerramento,

    duracao,
  };
}

// =====================================================
// VERIFICAR DISPONIBILIDADE DA SALA
// =====================================================

export function avaliarJanelaAtendimento(
  agendamento,
  agoraMs = Date.now()
) {
  // ===================================================
  // VALIDAR AGENDAMENTO
  // ===================================================

  if (!agendamento) {
    return {
      liberado: false,

      codigo: "nao_encontrado",

      motivo:
        "Agendamento não encontrado.",
    };
  }

  if (!Number.isFinite(agoraMs)) {
    return {
      liberado: false,

      codigo: "horario_invalido",

      motivo:
        "Não foi possível verificar o horário atual.",
    };
  }

  // ===================================================
  // ATENDIMENTO ENCERRADO DEFINITIVAMENTE
  // ===================================================

  if (
    atendimentoEncerrado(agendamento)
  ) {
    return {
      liberado: false,

      definitivo: true,

      codigo: agendamento.status,

      motivo: motivoStatus(
        agendamento.status
      ),
    };
  }

  // ===================================================
  // AGENDAMENTO NÃO CONFIRMADO
  // ===================================================

  if (
    agendamento.status !== "confirmado"
  ) {
    return {
      liberado: false,

      codigo: "nao_confirmado",

      motivo: motivoStatus(
        agendamento.status
      ),
    };
  }

  // ===================================================
  // MODALIDADE ONLINE
  // ===================================================

  if (
    agendamento.modalidade !== "online"
  ) {
    return {
      liberado: false,

      codigo: "modalidade_invalida",

      motivo:
        "Este atendimento não possui uma sala de videochamada.",
    };
  }

  // ===================================================
  // CALCULAR HORÁRIOS
  // ===================================================

  const horarios =
    calcularHorarios(agendamento);

  if (!horarios) {
    return {
      liberado: false,

      codigo: "dados_invalidos",

      motivo:
        "Os dados de horário ou duração da sessão estão inválidos.",
    };
  }

  const {
    inicio,
    abertura,
    encerramento,
    duracao,
  } = horarios;

  // ===================================================
  // SALA AINDA NÃO DISPONÍVEL
  // ===================================================

  if (agoraMs < abertura) {
    return {
      liberado: false,

      codigo: "aguardando_abertura",

      motivo:
        `A sala abre ${ANTECEDENCIA_SESSAO_MIN} minutos antes da consulta: ` +
        `${formatarInicioSessao(agendamento)}.`,

      inicio,

      abertura,

      encerramento,

      duracao,

      restanteMs:
        abertura - agoraMs,
    };
  }

  // ===================================================
  // HORÁRIO DA VIDEOCHAMADA ENCERRADO
  // ===================================================

  if (
    agoraMs >= encerramento
  ) {
    return {
      liberado: false,

      codigo: "horario_encerrado",

      definitivo: false,

      motivo:
        "O período agendado para esta videochamada já terminou.",

      inicio,

      abertura,

      encerramento,

      duracao,

      restanteMs: 0,
    };
  }

  // ===================================================
  // ACESSO ANTECIPADO
  // ===================================================

  if (agoraMs < inicio) {
    return {
      liberado: true,

      codigo: "antecedencia",

      motivo:
        "A sala está disponível. Aguarde o horário de início do atendimento.",

      inicio,

      abertura,

      encerramento,

      duracao,

      restanteMs:
        encerramento - agoraMs,
    };
  }

  // ===================================================
  // ATENDIMENTO DISPONÍVEL
  // ===================================================

  return {
    liberado: true,

    codigo: "disponivel",

    motivo:
      "Entrada disponível durante o período autorizado.",

    inicio,

    abertura,

    encerramento,

    duracao,

    restanteMs:
      encerramento - agoraMs,
  };
}

// =====================================================
// VERIFICAR POSSIBILIDADE DE FINALIZAÇÃO
// =====================================================

export function avaliarFinalizacaoAtendimento(
  agendamento,
  psicologoUid,
  agoraMs = Date.now()
) {
  // ===================================================
  // VALIDAR AGENDAMENTO
  // ===================================================

  if (!agendamento) {
    return {
      liberado: false,

      motivo:
        "Agendamento não encontrado.",
    };
  }

  // ===================================================
  // VALIDAR PROFISSIONAL
  // ===================================================

  if (
    !psicologoUid ||

    agendamento.psicologoUid !==
      psicologoUid
  ) {
    return {
      liberado: false,

      motivo:
        "Somente o psicólogo responsável pode finalizar este atendimento.",
    };
  }

  // ===================================================
  // BLOQUEAR ATENDIMENTOS ENCERRADOS
  // ===================================================

  if (
    atendimentoEncerrado(agendamento)
  ) {
    return {
      liberado: false,

      definitivo: true,

      motivo: motivoStatus(
        agendamento.status
      ),
    };
  }

  // ===================================================
  // VALIDAR STATUS
  // ===================================================

  if (
    agendamento.status !== "confirmado"
  ) {
    return {
      liberado: false,

      motivo:
        "O atendimento precisa estar confirmado.",
    };
  }

  // ===================================================
  // VALIDAR MODALIDADE
  // ===================================================

  if (
    agendamento.modalidade !== "online"
  ) {
    return {
      liberado: false,

      motivo:
        "Esta finalização é exclusiva para atendimentos online.",
    };
  }

  // ===================================================
  // VALIDAR HORÁRIOS
  // ===================================================

  const horarios =
    calcularHorarios(agendamento);

  if (
    !horarios ||
    !Number.isFinite(agoraMs)
  ) {
    return {
      liberado: false,

      motivo:
        "Os dados de horário do atendimento estão inválidos.",
    };
  }

  // ===================================================
  // IMPEDIR FINALIZAÇÃO ANTES DO INÍCIO
  // ===================================================

  if (
    agoraMs < horarios.inicio
  ) {
    return {
      liberado: false,

      motivo:
        "O atendimento ainda não chegou ao horário de início.",
    };
  }

  // ===================================================
  // FINALIZAÇÃO DISPONÍVEL
  // ===================================================

  const horarioEncerrado =
    agoraMs >= horarios.encerramento;

  return {
    liberado: true,

    horarioEncerrado,

    motivo: horarioEncerrado

      ? "O horário da chamada terminou. Finalize o atendimento e salve suas anotações."

      : "O atendimento pode ser finalizado pelo profissional.",
  };
}