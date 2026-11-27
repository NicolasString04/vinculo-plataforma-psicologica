import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  profissionalApi,
} from "../services/profissionalApi";

const INTERVALO_RENOVACAO = 25_000;

export default function usePlantaoSessao(uid) {
  const [ativo, setAtivo] = useState(false);
  const [ocupado, setOcupado] = useState(true);
  const [erro, setErro] = useState("");

  const acaoRef = useRef(null);

  useEffect(() => {
    setAtivo(false);
    setOcupado(true);
    setErro("");

    if (!uid) {
      setOcupado(false);
      return;
    }

    const chave = `elora:plantao:${uid}`;

    let vivo = true;
    let executando = false;
    let ativoLocal = false;
    let sessao = null;
    let liberarTrava = null;
    let timer = null;

    // =================================================
    // PERSISTÊNCIA DA SESSÃO NA ABA
    // =================================================

    function carregarSessao() {
      try {
        return JSON.parse(
          sessionStorage.getItem(chave) || "null"
        );
      } catch {
        return null;
      }
    }

    function salvarSessao(disponivel) {
      sessionStorage.setItem(
        chave,
        JSON.stringify({
          sessao,
          ativo: disponivel,
        })
      );
    }

    function atualizarEstado(disponivel) {
      ativoLocal = disponivel;

      if (vivo) {
        setAtivo(disponivel);
      }
    }

    // =================================================
    // PROTEÇÃO CONTRA ABAS DUPLICADAS
    // =================================================

    function adquirirTrava(id) {
      return new Promise((resolve, reject) => {
        navigator.locks.request(
          `elora:plantao:${uid}:${id}`,

          {
            mode: "exclusive",
            ifAvailable: true,
          },

          async (trava) => {
            if (!vivo || !trava) {
              resolve(false);
              return;
            }

            await new Promise((liberar) => {
              liberarTrava = liberar;
              resolve(true);
            });
          }
        ).catch(reject);
      });
    }

    // =================================================
    // COMUNICAÇÃO COM O BACKEND
    // =================================================

    async function enviar(acao) {
      return profissionalApi("plantao", {
        uid,

        corpo: {
          acao,
          sessao,
        },

        signal: AbortSignal.timeout(15000),
      });
    }

    // =================================================
    // RENOVAR PLANTÃO
    // =================================================

    async function renovar() {
      if (
        !vivo ||
        !ativoLocal ||
        executando ||
        !sessao
      ) {
        return;
      }

      executando = true;

      try {
        const resposta = await enviar("renovar");

        if (!vivo) return;

        if (resposta.ativo !== true) {
          throw new Error("Plantão expirado.");
        }

        atualizarEstado(true);
        setErro("");

      } catch {
        if (!vivo) return;

        atualizarEstado(false);

        try {
          salvarSessao(false);
        } catch {
          // O backend continua controlando a expiração.
        }

        setErro(
          "Não foi possível renovar o plantão. Ative novamente."
        );

      } finally {
        executando = false;
      }
    }

    // =================================================
    // ATIVAR OU DESATIVAR MANUALMENTE
    // =================================================

    acaoRef.current = async function alternar() {
      if (
        !vivo ||
        executando ||
        !sessao
      ) {
        return;
      }

      executando = true;

      setOcupado(true);
      setErro("");

      const ativar = !ativoLocal;

      try {
        // Registra a intenção antes da requisição,
        // permitindo recuperação após um F5.

        salvarSessao(ativar);

        if (!ativar) {
          atualizarEstado(false);
        }

        const resposta = await enviar(
          ativar ? "ativar" : "desativar"
        );

        if (!vivo) return;

        if (resposta.ativo !== ativar) {
          throw new Error(
            "O servidor não confirmou a operação."
          );
        }

        atualizarEstado(resposta.ativo);
        salvarSessao(resposta.ativo);

      } catch (falha) {
        if (!vivo) return;

        atualizarEstado(false);

        try {
          salvarSessao(false);
        } catch {
          // Mantém o controle de expiração no servidor.
        }

        setErro(
          ativar
            ? falha.message ||
              "Não foi possível ativar o plantão."

            : "Desativação não confirmada. O plantão expirará sem novas renovações."
        );

      } finally {
        executando = false;

        if (vivo) {
          setOcupado(false);
        }
      }
    };

    // =================================================
    // RECUPERAR SESSÃO APÓS ATUALIZAR A PÁGINA
    // =================================================

    async function inicializar() {
      try {
        if (!navigator.locks || !crypto.randomUUID) {
          throw new Error(
            "Utilize um navegador atualizado para acessar o plantão."
          );
        }

        const anterior = carregarSessao();

        sessao =
          typeof anterior?.sessao === "string" &&
          /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
            anterior.sessao
          )

            ? anterior.sessao

            : crypto.randomUUID();

        let recuperar =
          anterior?.ativo === true &&
          anterior.sessao === sessao;

        const conseguiuTrava =
          await adquirirTrava(sessao);

        if (!vivo) return;

        // Caso uma aba duplicada tenha copiado
        // o sessionStorage, recebe outro identificador.

        if (!conseguiuTrava) {
          sessao = crypto.randomUUID();
          recuperar = false;

          const novaTrava =
            await adquirirTrava(sessao);

          if (!vivo) return;

          if (!novaTrava) {
            throw new Error(
              "Não foi possível iniciar a sessão do plantão."
            );
          }
        }

        salvarSessao(recuperar);

        if (recuperar) {
          executando = true;

          try {
            const resposta =
              await enviar("renovar");

            if (!vivo) return;

            if (resposta.ativo !== true) {
              throw new Error(
                "Plantão expirado."
              );
            }

            atualizarEstado(true);
            salvarSessao(true);

          } catch {
            if (!vivo) return;

            atualizarEstado(false);
            salvarSessao(false);

            setErro(
              "Não foi possível recuperar o plantão. Ative novamente."
            );

          } finally {
            executando = false;
          }
        }

        if (!vivo) return;

        timer = setInterval(
          renovar,
          INTERVALO_RENOVACAO
        );

        window.addEventListener("focus", renovar);

      } catch (falha) {
        if (vivo) {
          atualizarEstado(false);

          acaoRef.current = null;

          setErro(
            falha.message ||
            "Não foi possível iniciar o plantão."
          );
        }

      } finally {
        if (vivo) {
          setOcupado(false);
        }
      }
    }

    // Evita inicializações duplicadas no
    // StrictMode durante o desenvolvimento.

    const inicio = setTimeout(
      inicializar,
      0
    );

    return () => {
      vivo = false;

      acaoRef.current = null;

      clearTimeout(inicio);
      clearInterval(timer);

      window.removeEventListener(
        "focus",
        renovar
      );

      liberarTrava?.();

      // Não desativar no cleanup:
      // pode ser apenas uma atualização da página.
      // O backend controla a expiração.
    };

  }, [uid]);

  return {
    ativo,
    ocupado,
    erro,

    alternar: () => acaoRef.current?.(),
  };
}