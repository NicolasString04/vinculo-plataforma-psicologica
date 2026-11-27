import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";

import { auth, db } from "../firebase";

// =====================================================
// ELORA — AGENDAMENTOS FIREBASE
// BETA 0.1
//
// A duração agora é definida pelo profissional.
// Criação e decisões são realizadas pelo backend.
// =====================================================

// Mantido para compatibilidade com imports antigos.

export const DURACAO_ATENDIMENTO = 50;

export const FUSO_ATENDIMENTO =
  "America/Sao_Paulo";

export const STATUS_AGENDAMENTO =
  Object.freeze({
    SOLICITADO: "solicitado",
    CONFIRMADO: "confirmado",
    RECUSADO: "recusado",
    CANCELADO: "cancelado",
    CONCLUIDO: "concluido",
  });

// =====================================================
// AUTENTICAÇÃO
// =====================================================

function usuarioAutenticado() {
  const usuario = auth.currentUser;

  if (
    !usuario ||
    !usuario.emailVerified
  ) {
    throw new Error(
      "Entre na sua conta com e-mail confirmado."
    );
  }

  return usuario;
}

// =====================================================
// COMUNICAÇÃO COM A API
// =====================================================

async function apiAgenda(
  acao,
  corpo,
  signal
) {
  const usuario =
    usuarioAutenticado();

  const token =
    await usuario.getIdToken();

  if (
    auth.currentUser?.uid !== usuario.uid
  ) {
    throw new Error(
      "Sessão alterada."
    );
  }

  const timeout =
    AbortSignal.timeout(15000);

  const controle = signal

    ? AbortSignal.any([
        signal,
        timeout,
      ])

    : timeout;

  const resposta = await fetch(
    `/api/profissional/agenda/${acao}`,

    {
      method: "POST",

      headers: {
        Authorization:
          `Bearer ${token}`,

        "Content-Type":
          "application/json",
      },

      body: JSON.stringify(corpo),

      cache: "no-store",

      signal: controle,
    }
  );

  const dados =
    await resposta.json().catch(
      () => null
    );

  if (!resposta.ok || !dados) {
    const erro = new Error(
      dados?.erro ||
      "Não foi possível consultar o backend de agendamentos."
    );

    erro.status = resposta.status;

    throw erro;
  }

  if (
    auth.currentUser?.uid !== usuario.uid
  ) {
    throw new Error(
      "Sessão alterada."
    );
  }

  return dados;
}

// =====================================================
// 1. CONSULTAR HORÁRIOS REAIS
// =====================================================

export async function consultarHorariosDisponiveis(
  psicologoUid,
  data,
  signal
) {
  const resultado = await apiAgenda(
    "horarios",

    {
      psicologoUid,
      data,
    },

    signal
  );

  if (
    resultado.data !== data ||

    typeof resultado.configurado !== "boolean" ||

    !Array.isArray(resultado.horarios)
  ) {
    throw new Error(
      "Resposta de disponibilidade inválida."
    );
  }

  return resultado;
}

// =====================================================
// 2. CRIAR SOLICITAÇÃO — PACIENTE
// =====================================================

export async function criarSolicitacao({
  psicologoUid,
  data,
  hora,
  modalidade = "online",
  revisao,
}) {
  const resultado = await apiAgenda(
    "solicitar",

    {
      psicologoUid,

      data,

      hora,

      modalidade,

      revisao,
    }
  );

  if (
    typeof resultado.id !== "string" ||
    !resultado.id ||
    resultado.status !== "solicitado"
  ) {
    throw new Error(
      "Não foi possível confirmar a solicitação. Confira Meus Atendimentos."
    );
  }

  return resultado.id;
}

// =====================================================
// 3. ACEITAR SOLICITAÇÃO — PSICÓLOGO
// =====================================================

export function aceitarSolicitacao(
  agendamentoId
) {
  return apiAgenda(
    "aceitar",

    { agendamentoId }
  );
}

// =====================================================
// 4. RECUSAR SOLICITAÇÃO — PSICÓLOGO
// =====================================================

export async function recusarSolicitacao(
  agendamentoId
) {
  await apiAgenda(
    "recusar",

    { agendamentoId }
  );

  return true;
}

// =====================================================
// 5. CANCELAR AGENDAMENTO
// =====================================================

export async function cancelarAgendamento(
  agendamentoId
) {
  await apiAgenda(
    "cancelar",

    { agendamentoId }
  );

  return true;
}

// =====================================================
// COMPATIBILIDADE COM O FORMATO ANTIGO
//
// Não é mais utilizado para criar
// ou confirmar novas reservas.
// =====================================================

export function gerarBloqueios(
  data,
  hora
) {
  if (
    typeof data !== "string" ||

    !/^\d{4}-\d{2}-\d{2}$/.test(data) ||

    !/^(0[8-9]|1[0-9]|20):(00|30)$/.test(hora)
  ) {
    throw new Error(
      "Horário legado inválido."
    );
  }

  const [h, m] =
    hora.split(":").map(Number);

  const proximo =
    h * 60 + m + 30;

  return [
    `${data}_${hora.replace(":", "")}`,

    `${data}_${String(
      Math.floor(proximo / 60)
    ).padStart(2, "0")}${String(
      proximo % 60
    ).padStart(2, "0")}`,
  ];
}

// =====================================================
// 6. CONSULTAR UM AGENDAMENTO
// =====================================================

export async function buscarAgendamento(
  agendamentoId
) {
  usuarioAutenticado();

  const registro = await getDoc(
    doc(
      db,
      "agendamentos",
      agendamentoId
    )
  );

  return registro.exists()

    ? {
        ...registro.data(),

        id: registro.id,
      }

    : null;
}

// =====================================================
// ESCUTAR ALTERAÇÕES EM TEMPO REAL
// =====================================================

function escutar(
  campo,
  receber,
  tratarErro
) {
  const usuario =
    usuarioAutenticado();

  const consulta = query(
    collection(db, "agendamentos"),

    where(
      campo,
      "==",
      usuario.uid
    ),

    limit(100)
  );

  return onSnapshot(
    consulta,

    snapshot => {
      if (
        auth.currentUser?.uid !== usuario.uid
      ) {
        return;
      }

      const lista = snapshot.docs.map(
        documento => ({
          ...documento.data(),

          id: documento.id,
        })
      );

      lista.sort(
        (a, b) =>
          `${a.data}T${a.hora}`.localeCompare(
            `${b.data}T${b.hora}`
          )
      );

      receber(lista);
    },

    tratarErro
  );
}

// =====================================================
// 7. ESCUTAR AGENDAMENTOS — PACIENTE
// =====================================================

export function escutarAgendamentosPaciente(
  receber,
  tratarErro = console.error
) {
  return escutar(
    "pacienteUid",

    receber,

    tratarErro
  );
}

// =====================================================
// 8. ESCUTAR AGENDAMENTOS — PSICÓLOGO
// =====================================================

export function escutarAgendamentosPsicologo(
  receber,
  tratarErro = console.error
) {
  return escutar(
    "psicologoUid",

    receber,

    tratarErro
  );
}

// =====================================================
// MENSAGENS DE ERRO
// =====================================================

export function mensagemErroAgendamento(erro) {
  if (
    erro?.message === "HORARIO_OCUPADO"
  ) {
    return (
      "Este horário já está reservado. " +
      "Escolha outro."
    );
  }

  switch (erro?.code) {
    case "permission-denied":

      return (
        "O Firebase não autorizou esta operação. " +
        "Confira o perfil da conta."
      );

    case "unavailable":

      return (
        "Servidor indisponível. " +
        "Verifique sua conexão."
      );

    case "failed-precondition":

      return (
        "Não foi possível concluir a operação. " +
        "Confira a disponibilidade."
      );

    default:

      return erro?.name === "TimeoutError"

        ? "O servidor demorou a responder. Confira Meus Atendimentos antes de tentar novamente."

        : erro?.message ||
          "Não foi possível concluir o agendamento.";
  }
}