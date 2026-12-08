import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  limit,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";

import { auth, db } from "../firebase";

// =====================================================
// ELORA — AGENDAMENTOS FIREBASE
// BETA 0.3 — AGENDAMENTO BILATERAL
// =====================================================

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

  if (!usuario || !usuario.emailVerified) {
    throw new Error(
      "Entre na sua conta com e-mail confirmado."
    );
  }

  return usuario;
}

// =====================================================
// COMUNICAÇÃO COM A API
// =====================================================

async function apiAgenda(acao, corpo, signal) {
  const usuario = usuarioAutenticado();
  const token = await usuario.getIdToken();

  if (auth.currentUser?.uid !== usuario.uid) {
    throw new Error("Sessão alterada.");
  }

  const timeout = AbortSignal.timeout(15000);

  const controle = signal
    ? AbortSignal.any([signal, timeout])
    : timeout;

  const resposta = await fetch(
    `/api/profissional/agenda/${acao}`,
    {
      method: "POST",

      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },

      body: JSON.stringify(corpo),
      cache: "no-store",
      signal: controle,
    }
  );

  const dados = await resposta.json().catch(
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

  if (auth.currentUser?.uid !== usuario.uid) {
    throw new Error("Sessão alterada.");
  }

  return dados;
}

// =====================================================
// IDENTIFICAR ORIGEM DA SOLICITAÇÃO
// =====================================================

export function origemSolicitacao(agendamento) {
  if (!agendamento) return null;

  if (agendamento.tipoAtendimento === "espontaneo") {
    return null;
  }

  // Compatibilidade com os agendamentos antigos.

  const origem =
    agendamento.solicitadoPor ?? "paciente";

  return ["paciente", "psicologo"].includes(origem)
    ? origem
    : null;
}

export function destinatarioSolicitacao(agendamento) {
  const origem = origemSolicitacao(agendamento);

  if (origem === "psicologo") {
    return agendamento.pacienteUid || null;
  }

  if (origem === "paciente") {
    return agendamento.psicologoUid || null;
  }

  return null;
}

export function solicitanteAgendamento(agendamento) {
  const origem = origemSolicitacao(agendamento);

  if (origem === "psicologo") {
    return agendamento.psicologoUid || null;
  }

  if (origem === "paciente") {
    return agendamento.pacienteUid || null;
  }

  return null;
}

export function propostaRecebida(
  agendamento,
  uid = auth.currentUser?.uid
) {
  return Boolean(
    uid &&
    agendamento?.status === "solicitado" &&
    destinatarioSolicitacao(agendamento) === uid
  );
}

export function propostaEnviada(
  agendamento,
  uid = auth.currentUser?.uid
) {
  return Boolean(
    uid &&
    agendamento?.status === "solicitado" &&
    solicitanteAgendamento(agendamento) === uid
  );
}

// =====================================================
// PERMISSÕES VISUAIS
//
// O backend continua sendo a autoridade definitiva
// para aceitar, recusar ou cancelar uma sessão.
// =====================================================

function inicioEmMs(agendamento) {
  const timestamp = agendamento?.inicioEm?.toMillis?.();

  if (Number.isFinite(timestamp)) {
    return timestamp;
  }

  return Date.parse(
    `${agendamento?.data}T${agendamento?.hora}:00-03:00`
  );
}

export function permissoesAgendamento(
  agendamento,
  uid = auth.currentUser?.uid,
  agora = Date.now()
) {
  const participante = Boolean(
    uid &&
    agendamento &&
    (
      agendamento.pacienteUid === uid ||
      agendamento.psicologoUid === uid
    )
  );

  const inicio = inicioEmMs(agendamento);

  const futuro =
    Number.isFinite(inicio) &&
    agora < inicio;

  const pendente =
    agendamento?.status === "solicitado";

  const confirmado =
    agendamento?.status === "confirmado";

  const recebida =
    participante &&
    propostaRecebida(agendamento, uid);

  const enviada =
    participante &&
    propostaEnviada(agendamento, uid);

  return {
    participante,

    recebida,

    enviada,

    expirado:
      pendente && !futuro,

    podeAceitar:
      recebida && futuro,

    podeRecusar:
      recebida && futuro,

    podeCancelar:
      participante &&
      futuro &&
      (pendente || confirmado),
  };
}

// =====================================================
// RÓTULO DO AGENDAMENTO
// =====================================================

export function rotuloSolicitacao(
  agendamento,
  uid = auth.currentUser?.uid
) {
  if (agendamento?.status !== "solicitado") {
    return {
      confirmado: "Atendimento confirmado",
      concluido: "Atendimento concluído",
      cancelado: "Atendimento cancelado",
      recusado: "Solicitação recusada",
    }[agendamento?.status] || "Atendimento";
  }

  if (propostaRecebida(agendamento, uid)) {
    return "Aguardando sua confirmação";
  }

  if (propostaEnviada(agendamento, uid)) {
    return origemSolicitacao(agendamento) === "psicologo"
      ? "Aguardando confirmação do paciente"
      : "Aguardando confirmação do psicólogo";
  }

  return "Aguardando confirmação";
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
    { psicologoUid, data },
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
// 3. CONSULTAR AGENDAMENTO ATUAL NO SERVIDOR
// =====================================================

async function consultarParaDecisao(agendamentoId) {
  const usuario = usuarioAutenticado();

  if (
    typeof agendamentoId !== "string" ||
    !agendamentoId ||
    agendamentoId.includes("/")
  ) {
    throw new Error("Identificador inválido.");
  }

  const registro = await getDocFromServer(
    doc(db, "agendamentos", agendamentoId)
  );

  if (auth.currentUser?.uid !== usuario.uid) {
    throw new Error("Sessão alterada.");
  }

  if (!registro.exists()) {
    throw new Error("Atendimento não encontrado.");
  }

  const agendamento = {
    ...registro.data(),
    id: registro.id,
  };

  const permissoes = permissoesAgendamento(
    agendamento,
    usuario.uid
  );

  if (!permissoes.participante) {
    throw new Error(
      "Você não participa deste atendimento."
    );
  }

  return {
    usuario,
    agendamento,
    permissoes,
  };
}

// =====================================================
// 4. ACEITAR SOLICITAÇÃO — BILATERAL
// =====================================================

export async function aceitarSolicitacao(
  agendamentoId
) {
  const {
    usuario,
    permissoes,
  } = await consultarParaDecisao(agendamentoId);

  if (!permissoes.podeAceitar) {
    throw new Error(
      "Esta solicitação não está disponível para sua confirmação."
    );
  }

  if (auth.currentUser?.uid !== usuario.uid) {
    throw new Error("Sessão alterada.");
  }

  return apiAgenda(
    "aceitar",
    { agendamentoId }
  );
}

// =====================================================
// 5. RECUSAR SOLICITAÇÃO — BILATERAL
// =====================================================

export async function recusarSolicitacao(
  agendamentoId
) {
  const {
    usuario,
    permissoes,
  } = await consultarParaDecisao(agendamentoId);

  if (!permissoes.podeRecusar) {
    throw new Error(
      "Esta solicitação não está disponível para sua decisão."
    );
  }

  if (auth.currentUser?.uid !== usuario.uid) {
    throw new Error("Sessão alterada.");
  }

  await apiAgenda(
    "recusar",
    { agendamentoId }
  );

  return true;
}

// =====================================================
// NOMES EXPLÍCITOS PARA A INTERFACE DO PACIENTE
// =====================================================

export async function aceitarPropostaPsicologo(
  agendamentoId
) {
  const {
    usuario,
    agendamento,
    permissoes,
  } = await consultarParaDecisao(agendamentoId);

  if (
    origemSolicitacao(agendamento) !== "psicologo" ||
    agendamento.pacienteUid !== usuario.uid ||
    !permissoes.podeAceitar
  ) {
    throw new Error(
      "Esta proposta não está disponível para seu aceite."
    );
  }

  return apiAgenda(
    "aceitar",
    { agendamentoId }
  );
}

export async function recusarPropostaPsicologo(
  agendamentoId
) {
  const {
    usuario,
    agendamento,
    permissoes,
  } = await consultarParaDecisao(agendamentoId);

  if (
    origemSolicitacao(agendamento) !== "psicologo" ||
    agendamento.pacienteUid !== usuario.uid ||
    !permissoes.podeRecusar
  ) {
    throw new Error(
      "Esta proposta não está disponível para sua decisão."
    );
  }

  await apiAgenda(
    "recusar",
    { agendamentoId }
  );

  return true;
}

// =====================================================
// 6. CANCELAR AGENDAMENTO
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
// =====================================================

export function gerarBloqueios(data, hora) {
  if (
    typeof data !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data) ||
    !/^(0[8-9]|1[0-9]|20):(00|30)$/.test(hora)
  ) {
    throw new Error("Horário legado inválido.");
  }

  const [h, m] = hora.split(":").map(Number);
  const proximo = h * 60 + m + 30;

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
// 7. CONSULTAR UM AGENDAMENTO
// =====================================================

export async function buscarAgendamento(
  agendamentoId
) {
  const usuario = usuarioAutenticado();

  const registro = await getDoc(
    doc(db, "agendamentos", agendamentoId)
  );

  if (auth.currentUser?.uid !== usuario.uid) {
    throw new Error("Sessão alterada.");
  }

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
  const usuario = usuarioAutenticado();

  const consulta = query(
    collection(db, "agendamentos"),
    where(campo, "==", usuario.uid),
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

    erro => {
      if (
        auth.currentUser?.uid === usuario.uid
      ) {
        tratarErro(erro);
      }
    }
  );
}

// =====================================================
// 8. ESCUTAR AGENDAMENTOS — PACIENTE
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
// 9. ESCUTAR AGENDAMENTOS — PSICÓLOGO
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
// 10. ESCUTAR PROPOSTAS RECEBIDAS
//
// Consulta especificamente as propostas pendentes,
// sem depender do histórico geral de agendamentos.
// =====================================================

export function escutarPropostasRecebidas(
  tipo,
  receber,
  tratarErro = console.error
) {
  const usuario = usuarioAutenticado();

  if (!["paciente", "psicologo"].includes(tipo)) {
    throw new Error("Perfil inválido.");
  }

  const campo = tipo === "paciente"
    ? "pacienteUid"
    : "psicologoUid";

  const consulta = query(
    collection(db, "agendamentos"),
    where(campo, "==", usuario.uid),
    where("status", "==", "solicitado"),
    limit(100)
  );

  return onSnapshot(
    consulta,

    { includeMetadataChanges: true },

    snapshot => {
      if (
        auth.currentUser?.uid !== usuario.uid
      ) {
        return;
      }

      if (snapshot.metadata.fromCache) {
        receber([], false);
        return;
      }

      const propostas = snapshot.docs
        .map(documento => ({
          ...documento.data(),
          id: documento.id,
        }))
        .filter(
          agendamento =>
            propostaRecebida(
              agendamento,
              usuario.uid
            )
        );

      receber(propostas, true);
    },

    erro => {
      if (
        auth.currentUser?.uid === usuario.uid
      ) {
        tratarErro(erro);
      }
    }
  );
}

// =====================================================
// MENSAGENS DE ERRO
// =====================================================

export function mensagemErroAgendamento(erro) {
  if (erro?.message === "HORARIO_OCUPADO") {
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