import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";

import {
  auth,
  db,
} from "../firebase";

import {
  profissionalApi,
} from "./profissionalApi";

// =====================================================
// ELORA — SERVIÇO DE ACOMPANHAMENTO
// BETA 0.3
// =====================================================

const COLECAO =
  "acompanhamentos";

const COLECAO_ATUAL =
  "acompanhamentosAtuais";

// =====================================================
// STATUS
// =====================================================

export const STATUS_ACOMPANHAMENTO =
  Object.freeze({
    PENDENTE: "pendente",

    ATIVO: "ativo",

    RECUSADO: "recusado",

    CANCELADO: "cancelado",

    ENCERRADO: "encerrado",
  });

export const ROTULOS_ACOMPANHAMENTO =
  Object.freeze({
    pendente: "Aguardando resposta",

    ativo: "Em acompanhamento",

    recusado: "Recusado",

    cancelado: "Cancelado",

    encerrado: "Encerrado",
  });

// =====================================================
// VALIDAR SESSÃO
// =====================================================

function validarSessao(uid) {
  const conta = auth.currentUser;

  if (
    !conta ||
    conta.uid !== uid ||
    !conta.emailVerified
  ) {
    throw new Error(
      "Entre na sua conta com e-mail confirmado."
    );
  }

  return conta;
}

function idValido(id) {
  if (
    typeof id !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(id) ||
    /^__.*__$/.test(id)
  ) {
    throw new Error(
      "Identificador inválido."
    );
  }

  return id;
}

function timestamp(valor) {
  return valor?.toMillis?.() || 0;
}

// =====================================================
// COMUNICAÇÃO COM BACKEND
// =====================================================

async function executar(
  acao,
  corpo
) {
  const conta = auth.currentUser;

  const uid = conta?.uid;

  validarSessao(uid);

  return profissionalApi(
    `acompanhamento/${acao}`,
    {
      uid,

      corpo,
    }
  );
}

// =====================================================
// SOLICITAR — PACIENTE
// =====================================================

export async function solicitarAcompanhamentoPaciente(
  psicologoUid
) {
  return executar(
    "solicitar",
    {
      psicologoUid:
        idValido(psicologoUid),
    }
  );
}

// =====================================================
// SOLICITAR — PSICÓLOGO
//
// agendamentoId comprova uma relação de
// atendimento anteriormente autorizada.
// =====================================================

export async function solicitarAcompanhamentoPsicologo(
  pacienteUid,
  agendamentoId
) {
  return executar(
    "solicitar",
    {
      pacienteUid:
        idValido(pacienteUid),

      agendamentoId:
        idValido(agendamentoId),
    }
  );
}

// =====================================================
// ACEITAR
// =====================================================

export async function aceitarAcompanhamento(
  acompanhamentoId
) {
  return executar(
    "aceitar",
    {
      acompanhamentoId:
        idValido(acompanhamentoId),
    }
  );
}

// =====================================================
// RECUSAR
// =====================================================

export async function recusarAcompanhamento(
  acompanhamentoId
) {
  return executar(
    "recusar",
    {
      acompanhamentoId:
        idValido(acompanhamentoId),
    }
  );
}

// =====================================================
// CANCELAR
// =====================================================

export async function cancelarAcompanhamento(
  acompanhamentoId
) {
  return executar(
    "cancelar",
    {
      acompanhamentoId:
        idValido(acompanhamentoId),
    }
  );
}

// =====================================================
// ENCERRAR
// =====================================================

export async function encerrarAcompanhamento(
  acompanhamentoId
) {
  return executar(
    "encerrar",
    {
      acompanhamentoId:
        idValido(acompanhamentoId),
    }
  );
}

// =====================================================
// OBSERVAR ACOMPANHAMENTO ATUAL DO PACIENTE
// =====================================================

export function observarAcompanhamentoAtual(
  pacienteUid,
  onDados,
  onErro
) {
  validarSessao(pacienteUid);

  const ref = doc(
    db,

    COLECAO_ATUAL,

    idValido(pacienteUid)
  );

  return onSnapshot(
    ref,

    snapshot => {
      if (
        auth.currentUser?.uid !== pacienteUid
      ) {
        return;
      }

      if (!snapshot.exists()) {
        onDados(null);

        return;
      }

      onDados({
        ...snapshot.data(),

        id:
          snapshot.data().acompanhamentoId,
      });
    },

    erro => {
      if (
        auth.currentUser?.uid === pacienteUid
      ) {
        onErro?.(erro);
      }
    }
  );
}

// =====================================================
// OBSERVAR ACOMPANHAMENTOS
//
// Utilizado pelo paciente e pelo psicólogo.
// =====================================================

export function observarAcompanhamentos(
  uid,
  tipo,
  onDados,
  onErro
) {
  validarSessao(uid);

  if (
    !["paciente", "psicologo"].includes(tipo)
  ) {
    throw new Error(
      "Tipo de conta inválido."
    );
  }

  const campo =
    tipo === "paciente"
      ? "pacienteUid"
      : "psicologoUid";

  const consulta = query(
    collection(
      db,
      COLECAO
    ),

    where(
      campo,
      "==",
      idValido(uid)
    ),

    limit(100)
  );

  return onSnapshot(
    consulta,

    snapshot => {
      if (
        auth.currentUser?.uid !== uid
      ) {
        return;
      }

      const registros = snapshot.docs
        .map(documento => ({
          ...documento.data(),

          id: documento.id,
        }))

        .sort(
          (a, b) =>
            timestamp(b.atualizadoEm) -
            timestamp(a.atualizadoEm)
        );

      onDados(registros);
    },

    erro => {
      if (
        auth.currentUser?.uid === uid
      ) {
        onErro?.(erro);
      }
    }
  );
}

// =====================================================
// PERMISSÕES VISUAIS
//
// A autorização real permanece no backend.
// =====================================================

export function permissoesAcompanhamento(
  registro,
  uid
) {
  const participante =
    Boolean(uid) &&
    Boolean(registro) &&
    (
      registro.pacienteUid === uid ||
      registro.psicologoUid === uid
    );

  const pendente =
    registro?.status === "pendente";

  const ativo =
    registro?.status === "ativo";

  const destinatario =
    registro?.destinatarioUid === uid;

  const solicitante =
    registro?.solicitadoPorUid === uid;

  return {
    podeAceitar:
      participante &&
      pendente &&
      destinatario,

    podeRecusar:
      participante &&
      pendente &&
      destinatario,

    podeCancelar:
      participante &&
      pendente &&
      solicitante,

    podeEncerrar:
      participante &&
      ativo,

    podeAgendar:
      participante &&
      ativo,
  };
}

// =====================================================
// SOLICITAR HORÁRIOS
// =====================================================

export async function consultarHorariosAcompanhamento(
  {
    pacienteUid,
    psicologoUid,
    data,
  }
) {
  const uid = auth.currentUser?.uid;

  validarSessao(uid);

  return profissionalApi(
    "agenda/horarios",
    {
      uid,

      corpo: {
        pacienteUid:
          idValido(pacienteUid),

        psicologoUid:
          idValido(psicologoUid),

        data,
      },
    }
  );
}

// =====================================================
// AGENDAR ATENDIMENTO
//
// Funciona para paciente ou psicólogo.
// =====================================================

export async function solicitarSessaoAcompanhamento(
  {
    pacienteUid,
    psicologoUid,
    data,
    hora,
    revisao,
  }
) {
  const uid = auth.currentUser?.uid;

  validarSessao(uid);

  return profissionalApi(
    "agenda/solicitar",
    {
      uid,

      corpo: {
        pacienteUid:
          idValido(pacienteUid),

        psicologoUid:
          idValido(psicologoUid),

        data,

        hora,

        revisao,

        modalidade: "online",
      },
    }
  );
}

// =====================================================
// DECIDIR SOBRE PROPOSTA DE ATENDIMENTO
// =====================================================

export async function decidirSessaoAcompanhamento(
  agendamentoId,
  acao
) {
  if (
    !["aceitar", "recusar", "cancelar"].includes(
      acao
    )
  ) {
    throw new Error(
      "Operação inválida."
    );
  }

  const uid = auth.currentUser?.uid;

  validarSessao(uid);

  return profissionalApi(
    `agenda/${acao}`,
    {
      uid,

      corpo: {
        agendamentoId:
          idValido(agendamentoId),
      },
    }
  );
}