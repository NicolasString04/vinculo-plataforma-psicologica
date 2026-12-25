import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { auth } from "../firebase";

import {
  escutarPlantaoLido,
  plantaoNotificavel,
} from "../utils/plantaoLido";

import {
  profissionalApi,
} from "../services/profissionalApi";

// =====================================================
// ELORA — PLANTÃO DO PACIENTE
// BETA 0.1
// =====================================================

const STATUS = [
  "pendente",
  "aceito",
  "recusado",
  "cancelado",
  "expirado",
];

// =====================================================
// VALIDAR RESPOSTA DO BACKEND
// =====================================================

function validar(s, uid) {
  if (s === null) {
    return null;
  }

  if (
    !s ||

    typeof s.id !== "string" ||

    s.pacienteUid !== uid ||

    !STATUS.includes(s.status) ||

    !Number.isFinite(s.expiraEm) ||

    (
      s.status === "aceito" &&
      typeof s.agendamentoId !== "string"
    )
  ) {
    throw new Error(
      "Resposta inválida da solicitação de plantão."
    );
  }

  return s;
}

// =====================================================
// HOOK PRINCIPAL
// =====================================================

export default function usePlantaoPaciente(uid) {
  const [estado, setEstado] =
    useState(null);

  const [operacao, setOperacao] =
    useState(null);

  const [revisao, setRevisao] =
    useState(0);

  const [, setVistos] =
    useState(0);

  useEffect(
    () => escutarPlantaoLido(
      () => setVistos(v => v + 1)
    ),
    []
  );

  const emCurso =
    useRef(null);

  const geracao =
    useRef(0);

  // ===================================================
  // ATUALIZAÇÃO MANUAL
  // ===================================================

  const atualizar = useCallback(() => {
    setRevisao(v => v + 1);
  }, []);

  // ===================================================
  // CONSULTAR SOLICITAÇÕES REAIS
  // ===================================================

  useEffect(() => {
    if (!uid) {
      return;
    }

    let vivo = true;

    let ocupado = false;

    let timer;

    let controlador;

    async function consultar() {
      if (
        !vivo ||

        ocupado ||

        emCurso.current
      ) {
        return;
      }

      clearTimeout(timer);

      ocupado = true;

      controlador =
        new AbortController();

      const versao =
        geracao.current;

      let atraso = 12000;

      try {
        const dados =
          await profissionalApi(
            "plantao/estado",

            {
              uid,

              corpo: {},

              signal:
                controlador.signal,
            }
          );

        const solicitacao =
          validar(
            dados.solicitacao,
            uid
          );

        atraso =
          solicitacao?.status === "pendente"

            ? 6000

            : 12000;

        if (
          vivo &&

          geracao.current === versao &&

          !emCurso.current
        ) {
          setEstado({
            uid,

            solicitacao,

            erro: "",

            verificado: true,
          });
        }

      } catch (erro) {
        if (erro.status === 429) {
          atraso = 60000;
        }

        if (
          vivo &&

          geracao.current === versao &&

          !emCurso.current
        ) {
          setEstado(anterior => ({
            uid,

            solicitacao:
              anterior &&
              anterior.uid === uid

                ? anterior.solicitacao

                : null,

            erro:
              erro.message ||
              "Não foi possível consultar o plantão.",

            verificado: false,
          }));
        }

      } finally {
        ocupado = false;

        if (vivo) {
          timer = setTimeout(
            consultar,
            atraso
          );
        }
      }
    }

    // Consulta mesmo quando o pop-up está fechado.

    void consultar();

    window.addEventListener(
      "focus",
      consultar
    );

    return () => {
      vivo = false;

      clearTimeout(timer);

      controlador?.abort();

      window.removeEventListener(
        "focus",
        consultar
      );
    };

  }, [uid, revisao]);

  // ===================================================
  // INVALIDAR OPERAÇÕES DE CONTAS ANTERIORES
  // ===================================================

  useEffect(() => {
    return () => {
      geracao.current += 1;

      emCurso.current = null;
    };
  }, [uid]);

  // ===================================================
  // ESTADO SEGURO DA CONTA ATUAL
  //
  // CORRIGIDO:
  // Não acessar propriedades de estados nulos.
  // ===================================================

  const atual =
    uid &&
    estado &&
    estado.uid === uid

      ? estado

      : null;

  const operacaoAtual =
    uid &&
    operacao &&
    operacao.uid === uid

      ? operacao

      : null;

  // ===================================================
  // EXECUTAR OPERAÇÃO
  // ===================================================

  async function executar(
    acao,
    corpo,
    profissional
  ) {
    if (
      !uid ||

      emCurso.current ||

      auth.currentUser?.uid !== uid
    ) {
      return false;
    }

    const chave =
      Symbol(acao);

    emCurso.current =
      chave;

    const versao =
      ++geracao.current;

    setOperacao({
      uid,

      acao,

      erro: "",

      ocupado: true,
    });

    try {
      const dados =
        await profissionalApi(
          `plantao/${acao}`,

          {
            uid,

            corpo,
          }
        );

      if (
        auth.currentUser?.uid !== uid ||

        geracao.current !== versao
      ) {
        return false;
      }

      let solicitacao;

      // ===============================================
      // SOLICITAR ATENDIMENTO
      // ===============================================

      if (acao === "solicitar") {
        if (
          typeof dados.id !== "string" ||

          dados.status !== "pendente" ||

          !Number.isFinite(dados.expiraEm)
        ) {
          throw new Error(
            "Confira o estado da solicitação antes de tentar novamente."
          );
        }

        solicitacao = {
          ...dados,

          pacienteUid:
            uid,

          psicologoUid:
            profissional.id,

          psicologoNome:
            profissional.nome,

          agendamentoId:
            null,
        };

      } else {
        solicitacao =
          validar(
            dados,
            uid
          );
      }

      setEstado({
        uid,

        solicitacao,

        erro: "",

        verificado: true,
      });

      setOperacao(null);

      return true;

    } catch (erro) {
      if (
        auth.currentUser?.uid === uid &&

        geracao.current === versao
      ) {
        setOperacao({
          uid,

          ocupado: false,

          erro:
            erro.name === "TimeoutError"

              ? "O servidor demorou a responder. Consulte o estado antes de reenviar."

              : erro.message ||
                "Não foi possível concluir a operação.",
        });

        setEstado(anterior =>
          anterior &&
          anterior.uid === uid

            ? {
                ...anterior,

                verificado: false,
              }

            : null
        );
      }

      return false;

    } finally {
      if (
        emCurso.current === chave
      ) {
        emCurso.current = null;

        atualizar();
      }
    }
  }

  // ===================================================
  // SOLICITAÇÃO ATUAL
  // ===================================================

  const pedido =
    atual?.solicitacao || null;

  // ===================================================
  // RETORNO DO HOOK
  //
  // CORRIGIDO — PROTEÇÃO CONTRA NULL
  // ===================================================

  return {
    pedido,

    // Só o que ainda merece aviso no sino
    // (aceito/recusado/expirado somem depois de vistos).
    notificacao:
      plantaoNotificavel(uid, pedido)
        ? pedido
        : null,

    verificado:
      atual?.verificado === true,

    carregando:
      Boolean(uid && !atual),

    erro:
      atual?.erro || "",

    erroAcao:
      operacaoAtual?.erro || "",

    ocupado:
      operacaoAtual?.ocupado === true,

    atualizar,

    limparErro: () =>
      setOperacao(null),

    // ===============================================
    // SOLICITAR ATENDIMENTO REAL
    // ===============================================

    solicitar: (profissional, motivo) =>
      executar(
        "solicitar",

        {
          psicologoUid:
            profissional.id,

          motivo,

          dadosFicticios: true,
        },

        profissional
      ),

    // ===============================================
    // CANCELAR SOLICITAÇÃO
    // ===============================================

    cancelar: () =>
      pedido?.status === "pendente" &&

      executar(
        "cancelar",

        {
          solicitacaoId:
            pedido.id,
        }
      ),
  };
}