import { useCallback, useEffect, useRef, useState } from "react";

// Ditado por voz usando o reconhecimento do próprio navegador
// (Web Speech API). Chrome/Edge/Safari. O áudio é processado pelo
// serviço de voz do navegador — por isso o aviso de consentimento.

const Reconhecimento =
  typeof window !== "undefined"
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

const MENSAGENS = {
  "not-allowed":
    "Permissão do microfone negada. Libere o microfone no navegador.",
  "service-not-allowed":
    "O navegador bloqueou o reconhecimento de voz.",
  "audio-capture": "Nenhum microfone encontrado.",
  network:
    "Sem conexão com o serviço de voz do navegador.",
};

const PONTUACAO = [
  [/\s+(ponto de interrogação)\b/gi, "?"],
  [/\s+(ponto de exclamação)\b/gi, "!"],
  [/\s+(ponto final)\b/gi, "."],
  [/\s+(vírgula)\b/gi, ","],
  [/\s+(dois pontos)\b/gi, ":"],
  [/\s+(ponto e vírgula)\b/gi, ";"],
  [/\s+(nova linha|novo parágrafo)\b/gi, "\n"],
];

function aplicarPontuacao(texto) {
  let t = texto;

  for (const [regra, simbolo] of PONTUACAO) {
    t = t.replace(regra, simbolo);
  }

  return t;
}

export function useDitado({ aoTexto, idioma = "pt-BR" }) {
  const [ouvindo, setOuvindo] = useState(false);
  const [parcial, setParcial] = useState("");
  const [erro, setErro] = useState("");

  const recRef = useRef(null);
  const queroRef = useRef(false);
  const aoTextoRef = useRef(aoTexto);
  const interinoRef = useRef("");

  // Se a escuta terminar antes do navegador "finalizar" a frase,
  // aproveita o último trecho reconhecido em vez de perdê-lo.
  const descarregarInterino = useCallback(() => {
    const texto = interinoRef.current.trim();

    interinoRef.current = "";

    if (texto) aoTextoRef.current?.(aplicarPontuacao(texto));
  }, []);

  useEffect(() => {
    aoTextoRef.current = aoTexto;
  }, [aoTexto]);

  const parar = useCallback(() => {
    queroRef.current = false;
    descarregarInterino();
    setOuvindo(false);
    setParcial("");

    try {
      recRef.current?.stop();
    } catch {
      /* já parado */
    }
  }, [descarregarInterino]);

  const iniciar = useCallback(() => {
    if (!Reconhecimento || queroRef.current) return;

    setErro("");

    const rec = new Reconhecimento();

    rec.lang = idioma;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = evento => {
      let interino = "";

      for (let i = evento.resultIndex; i < evento.results.length; i++) {
        const r = evento.results[i];
        const texto = r[0]?.transcript || "";

        if (r.isFinal) {
          interinoRef.current = "";

          const limpo = aplicarPontuacao(texto.trim());

          if (limpo) aoTextoRef.current?.(limpo);
        } else {
          interino += texto;
        }
      }

      interinoRef.current = interino;
      setParcial(interino);
    };

    rec.onerror = evento => {
      if (evento.error === "no-speech") return;

      if (evento.error === "aborted") {
        descarregarInterino();
        return;
      }

      setErro(
        MENSAGENS[evento.error] ||
          "Não foi possível usar o ditado por voz."
      );

      queroRef.current = false;
      setOuvindo(false);
      setParcial("");
    };

    // O navegador encerra a escuta sozinho após silêncio/tempo:
    // reinicia enquanto o usuário não parar.
    rec.onend = () => {
      descarregarInterino();

      if (queroRef.current) {
        try {
          rec.start();
          return;
        } catch {
          /* cai para o encerramento abaixo */
        }
      }

      queroRef.current = false;
      setOuvindo(false);
      setParcial("");
    };

    recRef.current = rec;
    queroRef.current = true;

    try {
      rec.start();
      setOuvindo(true);
    } catch {
      queroRef.current = false;
      setErro("Não foi possível iniciar o microfone.");
    }
  }, [idioma, descarregarInterino]);

  useEffect(
    () => () => {
      queroRef.current = false;

      try {
        recRef.current?.abort();
      } catch {
        /* nada */
      }
    },
    []
  );

  return {
    suportado: Boolean(Reconhecimento),
    ouvindo,
    parcial,
    erro,
    iniciar,
    parar,
  };
}
