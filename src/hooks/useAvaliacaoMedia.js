import {
  useEffect,
  useState,
} from "react";

import {
  profissionalApi,
} from "../services/profissionalApi";

// =====================================================
// AVALIAÇÃO MÉDIA DO PSICÓLOGO
// =====================================================

export default function useAvaliacaoMedia(
  uid,
  visivel
) {
  const [resultado, setResultado] = useState(null);

  useEffect(() => {
    if (!uid || !visivel) return;

    let ativo = true;
    let ocupado = false;

    const controle = new AbortController();

    async function carregar() {
      if (ocupado) return;

      ocupado = true;

      try {
        const dados = await profissionalApi(
          "avaliacoes",

          {
            uid,

            signal: controle.signal,
          }
        );

        if (
          !Number.isInteger(dados.quantidade) ||

          dados.quantidade < 0 ||

          (
            dados.quantidade > 0 &&
            (
              !Number.isFinite(dados.media) ||
              dados.media < 1 ||
              dados.media > 5
            )
          )
        ) {
          throw new Error("Resposta inválida.");
        }

        if (ativo) {
          setResultado({
            uid,
            ...dados,
          });
        }

      } catch {
        if (ativo) {
          setResultado({
            uid,
            erro: true,
          });
        }

      } finally {
        ocupado = false;
      }
    }

    setResultado(null);

    void carregar();

    const timer = setInterval(
      carregar,
      60_000
    );

    window.addEventListener(
      "focus",
      carregar
    );

    return () => {
      ativo = false;

      controle.abort();

      clearInterval(timer);

      window.removeEventListener(
        "focus",
        carregar
      );
    };

  }, [uid, visivel]);

  return resultado?.uid === uid
    ? resultado
    : null;
}