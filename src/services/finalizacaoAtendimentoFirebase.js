/**
 * ELORA — PERSISTÊNCIA E FINALIZAÇÃO DE ATENDIMENTOS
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

import {
  avaliarFinalizacaoAtendimento,
  avaliarJanelaAtendimento,
} from "../utils/janelaAtendimento";

const MAX_ANOTACOES = 10000;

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
      "Confirme seu e-mail antes de continuar."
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
    throw new Error("Atendimento inválido.");
  }
}

function validarRevisao(revisao) {
  if (
    !Number.isSafeInteger(revisao) ||
    revisao < 0
  ) {
    throw new Error("Revisão do rascunho inválida.");
  }
}

function validarNotas({
  rascunho = "",
  observacoes = "",
} = {}) {
  if (typeof rascunho !== "string") {
    throw new Error("Rascunho inválido.");
  }

  if (typeof observacoes !== "string") {
    throw new Error("Observações inválidas.");
  }

  if (
    rascunho.length + observacoes.length >
    MAX_ANOTACOES
  ) {
    throw new Error(
      "As anotações ultrapassam o limite permitido."
    );
  }

  const partes = [];

  if (rascunho.trim()) {
    partes.push(
      "RASCUNHO DO ATENDIMENTO\n" +
      rascunho.trim()
    );
  }

  if (observacoes.trim()) {
    partes.push(
      "OBSERVAÇÕES PROFISSIONAIS\n" +
      observacoes.trim()
    );
  }

  const anotacoes = partes.join("\n\n");

  if (anotacoes.length > MAX_ANOTACOES) {
    throw new Error(
      "As anotações ultrapassam 10.000 caracteres."
    );
  }

  return {
    rascunho,
    observacoes,
    anotacoes,
  };
}

function conflitoRevisao() {
  const erro = new Error(
    "Este rascunho foi alterado em outra aba ou dispositivo. " +
    "Suas alterações não foram sobrescritas. " +
    "Preserve seu conteúdo antes de reabrir a versão mais recente."
  );

  erro.code = "elora/conflito-rascunho";

  return erro;
}

// =====================================================
// REFERÊNCIAS
// =====================================================

function referencias(agendamentoId, usuarioUid) {
  return {
    agendamento: doc(
      db,
      "agendamentos",
      agendamentoId
    ),

    rascunho: doc(
      db,
      "rascunhosSala",
      agendamentoId
    ),

    relatorio: doc(
      db,
      "relatorios",
      `sala_${agendamentoId}`
    ),

    usuario: doc(
      db,
      "usuarios",
      usuarioUid
    ),

    profissional: doc(
      db,
      "psicologos",
      usuarioUid
    ),
  };
}

// =====================================================
// VALIDAR PROFISSIONAL RESPONSÁVEL
// =====================================================

function validarResponsavel(atendimento, usuario) {
  if (
    atendimento.psicologoUid !== usuario.uid
  ) {
    throw new Error(
      "Somente o psicólogo responsável pode acessar estas anotações."
    );
  }

  if (atendimento.modalidade !== "online") {
    throw new Error(
      "Este serviço é exclusivo para atendimentos online."
    );
  }
}

async function validarProfissional(
  transacao,
  refs
) {
  const cadastro =
    await transacao.get(refs.usuario);

  const profissional =
    await transacao.get(refs.profissional);

  if (
    !cadastro.exists() ||
    cadastro.data().tipo !== "psicologo" ||
    !profissional.exists() ||
    profissional.data().contaTeste !== true ||
    profissional.data().ativo === false
  ) {
    throw new Error(
      "Perfil profissional não autorizado para esta versão de testes."
    );
  }

  return cadastro.data();
}

function validarSessaoAtual(usuario) {
  if (auth.currentUser?.uid !== usuario.uid) {
    throw new Error(
      "Sua conta foi alterada durante a operação."
    );
  }
}

// =====================================================
// RECUPERAR RASCUNHO TEMPORÁRIO
// =====================================================

export async function carregarRascunhoAtendimento(
  agendamentoId
) {
  const usuario = exigirConta();

  validarId(agendamentoId);

  const refs = referencias(
    agendamentoId,
    usuario.uid
  );

  // Utilizar os dados confirmados pelo servidor.
  // Não iniciar um editor vazio caso a consulta falhe.

  const agendamento =
    await getDocFromServer(refs.agendamento);

  if (!agendamento.exists()) {
    throw new Error(
      "Atendimento não encontrado."
    );
  }

  const atendimento = agendamento.data();

  validarResponsavel(atendimento, usuario);

  const registro =
    await getDocFromServer(refs.rascunho);

  validarSessaoAtual(usuario);

  if (!registro.exists()) {
    return {
      rascunho: "",
      observacoes: "",
      revisao: 0,
      atualizadoEm: null,
    };
  }

  const dados = registro.data();

  if (
    dados.psicologoUid !== usuario.uid ||
    dados.pacienteUid !== atendimento.pacienteUid ||
    dados.agendamentoId !== agendamentoId
  ) {
    throw new Error(
      "O rascunho não pertence a este atendimento."
    );
  }

  validarRevisao(dados.revisao);

  const notas = validarNotas(dados);

  return {
    rascunho: notas.rascunho,
    observacoes: notas.observacoes,
    revisao: dados.revisao,
    atualizadoEm: dados.atualizadoEm || null,
  };
}

// =====================================================
// SALVAR RASCUNHO TEMPORÁRIO
// =====================================================

export async function salvarRascunhoAtendimento(
  agendamentoId,
  notas = {}
) {
  const usuario = exigirConta();

  validarId(agendamentoId);

  const {
    rascunho,
    observacoes,
  } = validarNotas(notas);

  const revisaoEsperada =
    notas.revisao ?? 0;

  validarRevisao(revisaoEsperada);

  const refs = referencias(
    agendamentoId,
    usuario.uid
  );

  return runTransaction(
    db,

    async (transacao) => {
      const registroAgendamento =
        await transacao.get(refs.agendamento);

      if (!registroAgendamento.exists()) {
        throw new Error(
          "Atendimento não encontrado."
        );
      }

      const atendimento =
        registroAgendamento.data();

      validarResponsavel(
        atendimento,
        usuario
      );

      if (atendimento.status !== "confirmado") {
        throw new Error(
          "O atendimento não está disponível para receber anotações."
        );
      }

      // Permite salvar durante a chamada e após
      // o término do horário, enquanto confirmado.

      const janela =
        avaliarJanelaAtendimento(atendimento);

      const finalizacao =
        avaliarFinalizacaoAtendimento(
          atendimento,
          usuario.uid
        );

      if (
        !janela.liberado &&
        !finalizacao.liberado
      ) {
        throw new Error(
          "O período de registro ainda não está disponível."
        );
      }

      await validarProfissional(
        transacao,
        refs
      );

      const registroRascunho =
        await transacao.get(refs.rascunho);

      const anterior =
        registroRascunho.exists()
          ? registroRascunho.data()
          : null;

      if (
        anterior &&
        (
          anterior.psicologoUid !== usuario.uid ||
          anterior.pacienteUid !== atendimento.pacienteUid ||
          anterior.agendamentoId !== agendamentoId
        )
      ) {
        throw new Error(
          "Rascunho incompatível com o atendimento."
        );
      }

      const revisaoAtual =
        anterior?.revisao ?? 0;

      validarRevisao(revisaoAtual);

      if (revisaoAtual !== revisaoEsperada) {
        throw conflitoRevisao();
      }

      validarSessaoAtual(usuario);

      const novaRevisao =
        revisaoAtual + 1;

      transacao.set(
        refs.rascunho,

        {
          agendamentoId,

          psicologoUid:
            usuario.uid,

          pacienteUid:
            atendimento.pacienteUid,

          rascunho,

          observacoes,

          revisao:
            novaRevisao,

          criadoEm:
            anterior
              ? anterior.criadoEm
              : serverTimestamp(),

          atualizadoEm:
            serverTimestamp(),
        }
      );

      return {
        sucesso: true,

        revisao:
          novaRevisao,

        agendamentoId,
      };
    }
  );
}

// =====================================================
// FINALIZAR DEFINITIVAMENTE O ATENDIMENTO
// =====================================================

export async function finalizarAtendimento(
  agendamentoId,
  notas = {}
) {
  const usuario = exigirConta();

  validarId(agendamentoId);

  const {
    anotacoes,
  } = validarNotas(notas);

  const revisaoEsperada =
    notas.revisao ?? 0;

  validarRevisao(revisaoEsperada);

  const refs = referencias(
    agendamentoId,
    usuario.uid
  );

  return runTransaction(
    db,

    async (transacao) => {
      // =============================================
      // LEITURA DO AGENDAMENTO
      // =============================================

      const registroAgendamento =
        await transacao.get(
          refs.agendamento
        );

      if (!registroAgendamento.exists()) {
        throw new Error(
          "Atendimento não encontrado."
        );
      }

      const atendimento =
        registroAgendamento.data();

      validarResponsavel(
        atendimento,
        usuario
      );

      if (atendimento.status === "concluido") {
        return {
          sucesso: true,
          jaFinalizado: true,
          agendamentoId,
          relatorioId: `sala_${agendamentoId}`,
        };
      }

      const permissao =
        avaliarFinalizacaoAtendimento(
          atendimento,
          usuario.uid
        );

      if (!permissao.liberado) {
        throw new Error(
          permissao.motivo
        );
      }

      // =============================================
      // VALIDAR PERFIL PROFISSIONAL
      // =============================================

      const cadastro =
        await validarProfissional(
          transacao,
          refs
        );

      const nomeProfissional =
        cadastro.nome;

      if (!nomeProfissional) {
        throw new Error(
          "Nome profissional não encontrado."
        );
      }

      // =============================================
      // IDENTIFICAR PACIENTE
      // =============================================

      const referenciaPaciente = doc(
        db,
        "pacientesBusca",
        atendimento.pacienteUid
      );

      const registroPaciente =
        await transacao.get(
          referenciaPaciente
        );

      if (!registroPaciente.exists()) {
        throw new Error(
          "Não foi possível localizar o paciente."
        );
      }

      const paciente =
        registroPaciente.data();

      // =============================================
      // CONFERIR ÚLTIMA REVISÃO DO RASCUNHO
      // =============================================

      const registroRascunho =
        await transacao.get(
          refs.rascunho
        );

      const anterior =
        registroRascunho.exists()
          ? registroRascunho.data()
          : null;

      if (
        anterior &&
        (
          anterior.psicologoUid !== usuario.uid ||
          anterior.pacienteUid !== atendimento.pacienteUid ||
          anterior.agendamentoId !== agendamentoId
        )
      ) {
        throw new Error(
          "Rascunho incompatível com o atendimento."
        );
      }

      const revisaoAtual =
        anterior?.revisao ?? 0;

      validarRevisao(revisaoAtual);

      if (revisaoAtual !== revisaoEsperada) {
        throw conflitoRevisao();
      }

      validarSessaoAtual(usuario);

      // =============================================
      // SALVAR NA ÁREA DE RELATÓRIOS
      // =============================================

      transacao.set(
        refs.relatorio,

        {
          psicologoUid:
            usuario.uid,

          pacienteUid:
            atendimento.pacienteUid,

          pacienteNome:
            paciente.nome,

          pacienteFotoURL:
            paciente.fotoURL || "",

          profissionalNome:
            nomeProfissional,

          atendimentoUid:
            agendamentoId,

          dataAtendimento:
            atendimento.data,

          horaAtendimento:
            atendimento.hora,

          anotacoes,

          status: "rascunho",

          criadoEm:
            serverTimestamp(),
        }
      );

      // =============================================
      // CONCLUIR ATENDIMENTO
      // =============================================

      transacao.update(
        refs.agendamento,

        {
          status: "concluido",

          concluidoEm:
            serverTimestamp(),

          atualizadoEm:
            serverTimestamp(),
        }
      );

      // =============================================
      // REMOVER RASCUNHO TEMPORÁRIO
      // =============================================
      //
      // A exclusão só ocorrerá se a transação inteira
      // for aceita pelo Firestore.
      // =============================================

      if (registroRascunho.exists()) {
        transacao.delete(
          refs.rascunho
        );
      }

      return {
        sucesso: true,

        jaFinalizado: false,

        agendamentoId,

        relatorioId:
          `sala_${agendamentoId}`,
      };
    }
  );
}

// =====================================================
// TRATAMENTO DE ERROS
// =====================================================

export function mensagemErroFinalizacao(erro) {
  switch (erro?.code) {
    case "elora/conflito-rascunho":
      return erro.message;

    case "permission-denied":
      return (
        "O Firestore não autorizou esta operação. " +
        "Confira as permissões do atendimento."
      );

    case "unavailable":
      return (
        "O servidor está indisponível. " +
        "Mantenha a tela aberta e tente novamente."
      );

    case "unauthenticated":
      return (
        "Sua sessão expirou. Entre novamente."
      );

    case "aborted":
      return (
        "A operação sofreu uma alteração simultânea. " +
        "Tente novamente."
      );

    default:
      return (
        erro?.message ||
        "Não foi possível concluir a operação."
      );
  }
}