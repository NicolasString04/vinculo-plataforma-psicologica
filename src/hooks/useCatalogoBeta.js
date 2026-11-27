import {
  useEffect,
  useState,
} from "react";

import {
  profissionalApi,
} from "../services/profissionalApi";

export default function useCatalogoBeta(
  uid,
  tipoAtendimento = "agendamento",
  atualizacao = 0
) {
  const [estado, setEstado] =
    useState(null);

  useEffect(() => {
    if (!uid) return;

    let vivo = true;
    let ocupado = false;
    let timer;
    let controlador;

    const periodo =
      tipoAtendimento === "espontaneo"
        ? 20000
        : 60000;

    setEstado(null);

    async function carregar() {
      if (!vivo || ocupado) return;

      clearTimeout(timer);

      ocupado = true;

      controlador =
        new AbortController();

      let proxima = periodo;

      try {
        const dados =
          await profissionalApi(
            "catalogo",
            {
              uid,

              signal:
                controlador.signal,
            }
          );

        if (
          !Array.isArray(dados.profissionais) ||

          dados.profissionais.some(p =>
            !p ||
            typeof p.id !== "string" ||
            typeof p.nome !== "string" ||

            ![
              p.especialidades,
              p.abordagens,
              p.formatos,
              p.proximosHorarios,
            ].every(Array.isArray)
          )
        ) {
          throw new Error(
            "Resposta inválida do catálogo."
          );
        }

        if (vivo) {
          setEstado({
            uid,

            tipoAtendimento,

            profissionais:
              dados.profissionais,

            erro: "",
          });
        }

      } catch (erro) {
        if (erro.status === 429) {
          proxima = 60000;
        }

        if (vivo) {
          setEstado({
            uid,

            tipoAtendimento,

            profissionais: [],

            erro:
              erro.message ||
              "Não foi possível consultar os profissionais.",
          });
        }

      } finally {
        ocupado = false;

        if (vivo) {
          timer = setTimeout(() => {
            if (
              document.visibilityState ===
              "visible"
            ) {
              void carregar();

            } else {
              timer = setTimeout(
                aoVisivel,
                periodo
              );
            }
          }, proxima);
        }
      }
    }

    function aoVisivel() {
      if (
        document.visibilityState ===
        "visible"
      ) {
        void carregar();
      }
    }

    void carregar();

    window.addEventListener(
      "focus",
      aoVisivel
    );

    document.addEventListener(
      "visibilitychange",
      aoVisivel
    );

    return () => {
      vivo = false;

      clearTimeout(timer);

      controlador?.abort();

      window.removeEventListener(
        "focus",
        aoVisivel
      );

      document.removeEventListener(
        "visibilitychange",
        aoVisivel
      );
    };

  }, [
    uid,
    tipoAtendimento,
    atualizacao,
  ]);

  const atual =
    estado?.uid === uid &&
    estado?.tipoAtendimento === tipoAtendimento

      ? estado

      : null;

  return {
    profissionais:
      atual?.profissionais || [],

    carregandoProfissionais:
      Boolean(uid && !atual),

    erroProfissionais:
      atual?.erro || "",
  };
}