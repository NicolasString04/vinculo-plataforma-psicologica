import {
  useEffect,
  useRef,
  useState,
} from "react";

import { auth } from "../firebase";

import {
  profissionalApi,
} from "../services/profissionalApi";

// =====================================================
// ELORA — SOLICITAÇÕES DO PLANTÃO PROFISSIONAL
// BETA 0.1
// =====================================================

const INTERVALO_CONSULTA = 6000;

const STATUS_VALIDOS = [
  "pendente",
  "aceito",
  "recusado",
  "cancelado",
  "expirado",
];

const DURACOES_VALIDAS = [
  30, 40, 45, 50, 60, 90,
];

// =====================================================
// VALIDAR RESPOSTA DO BACKEND
// =====================================================

function validarSolicitacao(dados, uid) {
  if (dados === null) {
    return null;
  }

  if (
    !dados ||

    typeof dados.id !== "string" ||

    !dados.id ||

    dados.id.includes("/") ||

    dados.psicologoUid !== uid ||

    typeof dados.pacienteUid !== "string" ||

    !STATUS_VALIDOS.includes(dados.status) ||

    !DURACOES_VALIDAS.includes(dados.duracao) ||

    !Number.isFinite(dados.expiraEm) ||

    (
      dados.status === "aceito" &&
      (
        typeof dados.agendamentoId !== "string" ||
        !dados.agendamentoId ||
        dados.agendamentoId.includes("/")
      )
    )
  ) {
    throw new Error(
      "Resposta inválida da solicitação de plantão."
    );
  }

  return dados;
}

// =====================================================
// HOOK PRINCIPAL
// =====================================================

export default function usePlantaoPsicologo(
  uid,
  ativo
) {
  const [estado, setEstado] =
    useState(null);

  const [operacao, setOperacao] =
    useState(null);

  const controleRef =
    useRef(null);

  // ===================================================
  // CONSULTAR SOLICITAÇÕES
  // ===================================================

  useEffect(() => {
    setEstado(null);
    setOperacao(null);

    if (!uid || !ativo) {
      controleRef.current = null;
      return;
    }

    let vivo = true;

    let consultando = false;

    let decidindo = false;

    let versao = 0;

    let timer = null;

    let controlador = null;

    let controladorAcao = null;

    // ===============================================
    // VALIDAR SESSÃO ATUAL
    // ===============================================

    function sessaoValida() {
      return (
        vivo &&
        auth.currentUser?.uid === uid &&
        auth.currentUser?.emailVerified === true
      );
    }

    // ===============================================
    // AGENDAR PRÓXIMA CONSULTA
    // ===============================================

    function agendar(atraso) {
      clearTimeout(timer);

      if (!vivo) return;

      timer = setTimeout(
        consultar,
        atraso
      );
    }

    // ===============================================
    // CONSULTA REAL AO BACKEND
    // ===============================================

    async function consultar() {
      if (
        !sessaoValida() ||
        consultando ||
        decidindo
      ) {
        return;
      }

      clearTimeout(timer);

      consultando = true;

      controlador =
        new AbortController();

      const versaoAtual =
        versao;

      let atraso =
        INTERVALO_CONSULTA;

      try {
        const resposta =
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
          validarSolicitacao(
            resposta.solicitacao,
            uid
          );

        if (
          sessaoValida() &&
          versaoAtual === versao &&
          !decidindo
        ) {
          setEstado({
            uid,

            solicitacao,

            verificado: true,

            erro: "",
          });
        }

      } catch (falha) {
        if (falha.status === 429) {
          atraso = 60000;
        }

        if (
          sessaoValida() &&
          versaoAtual === versao &&
          !decidindo
        ) {
          setEstado(anterior => ({
            uid,

            solicitacao:
              anterior?.uid === uid
                ? anterior?.solicitacao ?? null
                : null,

            verificado: false,

            erro:
              falha.message ||
              "Não foi possível consultar as solicitações.",
          }));
        }

      } finally {
        consultando = false;

        if (vivo && !decidindo) {
          agendar(atraso);
        }
      }
    }

    // ===============================================
    // ACEITAR OU RECUSAR
    // ===============================================

    async function decidir(
      solicitacao,
      acao
    ) {
      if (
        !sessaoValida() ||

        decidindo ||

        !solicitacao ||

        solicitacao.psicologoUid !== uid ||

        solicitacao.status !== "pendente" ||

        solicitacao.expiraEm <= Date.now() ||

        !["aceitar", "recusar"].includes(acao)
      ) {
        return false;
      }

      decidindo = true;

      versao += 1;

      clearTimeout(timer);

      // Impede que uma consulta anterior
      // sobrescreva o resultado da decisão.

      controlador?.abort();

      controladorAcao =
        new AbortController();

      setOperacao({
        uid,

        acao,

        ocupado: true,

        erro: "",
      });

      let atraso = 0;

      try {
        const resposta =
          await profissionalApi(
            `plantao/${acao}`,

            {
              uid,

              corpo: {
                solicitacaoId:
                  solicitacao.id,
              },

              signal:
                controladorAcao.signal,
            }
          );

        const resultado =
          validarSolicitacao(
            resposta,
            uid
          );

        if (
          !resultado ||
          resultado.id !== solicitacao.id
        ) {
          throw new Error(
            "Não foi possível confirmar a decisão."
          );
        }

        if (!sessaoValida()) {
          return false;
        }

        setEstado({
          uid,

          solicitacao: resultado,

          verificado: true,

          erro: "",
        });

        setOperacao(null);

        return true;

      } catch (falha) {
        if (falha.status === 429) {
          atraso = 60000;
        }

        if (sessaoValida()) {
          setOperacao({
            uid,

            acao,

            ocupado: false,

            erro:
              falha.name === "TimeoutError"

                ? "O servidor demorou a responder. Vamos consultar a situação da solicitação."

                : falha.message ||
                  "Não foi possível concluir a operação.",
          });

          setEstado(anterior =>
            anterior?.uid === uid

              ? {
                  ...anterior,

                  verificado: false,
                }

              : null
          );
        }

        return false;

      } finally {
        decidindo = false;

        if (vivo) {
          agendar(atraso);
        }
      }
    }

    // ===============================================
    // ATUALIZAÇÃO MANUAL
    // ===============================================

    const controle = {
      consultar,

      decidir,
    };

    controleRef.current =
      controle;

    // Consulta imediatamente ao ativar o plantão.

    void consultar();

    // Também consulta ao voltar para o navegador.

    window.addEventListener(
      "focus",
      consultar
    );

    function aoVisivel() {
      if (
        document.visibilityState === "visible"
      ) {
        void consultar();
      }
    }

    document.addEventListener(
      "visibilitychange",
      aoVisivel
    );

    // ===============================================
    // LIMPEZA DA SESSÃO
    // ===============================================

    return () => {
      vivo = false;

      versao += 1;

      clearTimeout(timer);

      controlador?.abort();

      controladorAcao?.abort();

      window.removeEventListener(
        "focus",
        consultar
      );

      document.removeEventListener(
        "visibilitychange",
        aoVisivel
      );

      if (
        controleRef.current === controle
      ) {
        controleRef.current = null;
      }
    };

  }, [uid, ativo]);

  // ===================================================
  // ESTADO SEGURO DA CONTA ATUAL
  // ===================================================

  const atual =
    uid &&
    ativo &&
    estado &&
    estado.uid === uid

      ? estado

      : null;

  const operacaoAtual =
    uid &&
    ativo &&
    operacao &&
    operacao.uid === uid

      ? operacao

      : null;

  const pedido =
    atual?.solicitacao ?? null;

  const verificado =
    atual?.verificado === true;

  const ocupado =
    operacaoAtual?.ocupado === true;

  // ===================================================
  // EXECUTAR DECISÃO
  // ===================================================

  function decidir(acao) {
    if (
      !pedido ||
      !verificado ||
      ocupado ||
      !controleRef.current
    ) {
      return Promise.resolve(false);
    }

    return controleRef.current.decidir(
      pedido,
      acao
    );
  }

  // ===================================================
  // RETORNO DO HOOK
  // ===================================================

  return {
    pedido,

    verificado,

    ocupado,

    carregando:
      Boolean(uid && ativo && !atual),

    erro:
      atual?.erro || "",

    erroAcao:
      operacaoAtual?.erro || "",

    atualizar: () =>
      controleRef.current?.consultar(),

    aceitar: () =>
      decidir("aceitar"),

    recusar: () =>
      decidir("recusar"),
  };
}