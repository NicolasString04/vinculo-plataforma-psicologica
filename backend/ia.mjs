import {
  normalizar,
} from "./biblioteca/busca.mjs";

import {
  sinalDeRisco,
  ORIENTACAO_CRITICA,
} from "./seguranca.mjs";

// =====================================================
// ELORA — MOTOR DE TRIAGEM
// BETA 0.4
// =====================================================

export const MAX_RESPOSTAS = 5;

const TEMPO_MAXIMO_IA = 7500;

const ENCERRAMENTO =
  "Obrigado por compartilhar sua experiência. " +
  "Podemos organizar o que conversamos em um resumo " +
  "para auxiliar uma futura conversa com um profissional.";

// =====================================================
// FUNDAMENTAÇÃO METODOLÓGICA
//
// Adaptações para o protótipo experimental.
// =====================================================

const METODOLOGIA = `
ALFRED BENJAMIN — A Entrevista de Ajuda:
- Priorize perguntas abertas e contextualizadas.
- Não induza respostas.
- Explore o significado atribuído pela própria pessoa.
- Esclareça ambiguidades antes de interpretar.
- Evite transformar a conversa em interrogatório.

CARL ROGERS — Tornar-se Pessoa:
- Compreenda a experiência na perspectiva da pessoa.
- Acolha o relato sem julgamento.
- Respeite sua autonomia.
- Não imponha interpretações ou decisões.
- Demonstre compreensão sem presumir sentimentos.

ADAPTAÇÃO ELORA:
- Considere toda a conversa disponível.
- Reconheça brevemente o último relato.
- Faça uma pergunta específica ainda não respondida.
- Não invente sentimentos, sintomas ou acontecimentos.
- Não realize diagnósticos.
- Não se apresente como psicólogo.
`;

// =====================================================
// HISTÓRICO DA CONVERSA
// =====================================================

export function perguntasRespondidas(
  historico = []
) {
  return historico.filter(
    item => item.papel === "paciente"
  ).length;
}

function relatosPaciente(historico) {
  return historico
    .filter(
      item =>
        item.papel === "paciente" &&
        typeof item.texto === "string"
    )
    .map(item => item.texto.trim())
    .filter(Boolean);
}

function perguntasAnteriores(historico) {
  return historico
    .filter(
      item => item.papel === "elora"
    )
    .map(item => {
      const texto = item.texto || "";

      const fim = texto.lastIndexOf("?");

      if (fim < 0) return "";

      const antes = texto.slice(0, fim);

      const inicio = Math.max(
        antes.lastIndexOf("."),
        antes.lastIndexOf("!"),
        antes.lastIndexOf("\n")
      );

      return texto
        .slice(inicio + 1, fim + 1)
        .trim();
    })
    .filter(Boolean);
}

// =====================================================
// IDENTIFICAÇÃO DE PERGUNTAS REPETIDAS
// =====================================================

const PALAVRAS_COMUNS = new Set([
  "voce",
  "como",
  "qual",
  "quais",
  "essa",
  "esse",
  "isso",
  "sobre",
  "pode",
  "contar",
  "mais",
  "tem",
  "seu",
  "sua",
  "que",
  "para",
  "uma",
  "com",
  "sente",
  "sentido",
  "gostaria",
]);

function palavras(texto) {
  return new Set(
    (
      normalizar(texto)
        .match(/[a-z]{3,}/g) || []
    ).filter(
      palavra =>
        !PALAVRAS_COMUNS.has(palavra)
    )
  );
}

function perguntaRepetida(
  mensagem,
  historico
) {
  const atual = palavras(mensagem);

  if (!atual.size) return true;

  return perguntasAnteriores(historico)
    .some(anterior => {
      const antigas = palavras(anterior);

      if (!antigas.size) return false;

      const comuns = [...atual].filter(
        palavra => antigas.has(palavra)
      ).length;

      const uniao = new Set([
        ...atual,
        ...antigas,
      ]).size;

      return (
        normalizar(mensagem) ===
          normalizar(anterior) ||

        comuns / uniao >= 0.6
      );
    });
}

// =====================================================
// TEMAS PARA O FALLBACK CONTEXTUAL
//
// Utilizados quando o modelo não responde,
// ultrapassa o prazo ou retorna formato inválido.
//
// Não representam classificações diagnósticas.
// =====================================================

const TEMAS = [

  // RELACIONAMENTOS E CASAMENTO

  {
    termos:
      /namor|relacionament|parceir|casament|noiv|briga|discuss|conjuge|rejeicao/,

    perguntas: [
      "O que tem acontecido nessa situação que você considera importante compartilhar?",

      "O que mais preocupa você quando pensa nessa situação?",

      "Como você tem se sentido em relação a isso?",

      "Você percebe alguma mudança na maneira como vocês convivem?",

      "O que gostaria de compreender melhor sobre essa experiência?",
    ],
  },

  // EXPECTATIVAS E DECISÕES

  {
    termos:
      /pedido|decisao|escolha|aceitar|recusar|expectativa|futuro|apresentacao/,

    perguntas: [
      "O que essa situação representa para você?",

      "Qual aspecto dessa possibilidade mais preocupa você?",

      "O que você espera que aconteça?",

      "Como você tem lidado com essa expectativa?",
    ],
  },

  // ANSIEDADE E PREOCUPAÇÕES

  {
    termos:
      /ansios|ansiedade|preocup|nervos|medo|panico/,

    perguntas: [
      "Em quais momentos você percebe mais intensamente aquilo que descreveu?",

      "O que costuma passar pela sua cabeça nesses momentos?",

      "Como essas experiências aparecem no seu dia a dia?",

      "O que costuma acontecer antes de você se sentir assim?",

      "Existe alguma situação em que isso parece diminuir?",
    ],
  },

  // TRISTEZA E DESÂNIMO

  {
    termos:
      /trist|depress|desanim|vazio|chor|sem vontade/,

    perguntas: [
      "Há quanto tempo você percebe essas mudanças?",

      "Como isso tem aparecido na sua rotina?",

      "Você percebe alguma mudança nas atividades de que costumava gostar?",

      "O que considera mais difícil nessa experiência?",
    ],
  },

  // CANSAÇO E SONO

  {
    termos:
      /cans|exaust|sono|dorm|insonia|energia/,

    perguntas: [
      "Há quanto tempo você percebe esse cansaço ou essas mudanças?",

      "Como tem sido seu descanso ultimamente?",

      "De que maneira isso aparece durante suas atividades diárias?",

      "Há algum momento em que você percebe uma melhora?",
    ],
  },

  // TRABALHO E ESTUDOS

  {
    termos:
      /trabalh|faculdade|estud|escola|pressao|sobrecarga/,

    perguntas: [
      "Que aspectos dessa situação têm chamado mais a sua atenção?",

      "Como você tem vivenciado essas responsabilidades?",

      "Você percebe alguma relação entre essa situação e o que está sentindo?",

      "Como costuma ser sua rotina fora dessas atividades?",
    ],
  },

  // FAMÍLIA

  {
    termos:
      /familia|mae|pai|irmao|irma|filho|filha/,

    perguntas: [
      "O que gostaria de compartilhar sobre essa situação familiar?",

      "Como você percebe sua relação com essa pessoa?",

      "De que maneira essa situação aparece na sua rotina?",

      "O que considera importante compreender sobre essa experiência?",
    ],
  },

  // LUTO E PERDAS

  {
    termos:
      /luto|perdi|falec|saudade|separacao|termino/,

    perguntas: [
      "O que essa experiência representa para você neste momento?",

      "Como tem sido conviver com essa mudança?",

      "Existe algo que você gostaria de compartilhar sobre esse período?",
    ],
  },
];

// =====================================================
// PERGUNTAS GERAIS DE RESERVA
// =====================================================

const PERGUNTAS_GERAIS = [
  "O que considera mais importante na experiência que acabou de relatar?",

  "Quando começou a perceber essa situação?",

  "De que maneira isso aparece em sua rotina?",

  "Como você tem lidado com essa experiência?",

  "Existe algo que gostaria que o profissional compreendesse melhor?",

  "O que ainda não apareceu na conversa e considera importante compartilhar?",
];

// =====================================================
// GERAR RESPOSTA DE RESERVA
// =====================================================

function respostaDeReserva(historico) {
  const relatos =
    relatosPaciente(historico);

  const ultimo = normalizar(
    relatos.at(-1) || ""
  );

  const contexto = normalizar(
    relatos.slice(-3).join(" ")
  );

  // Prioriza o último relato.
  // Utiliza o contexto anterior quando
  // a resposta atual é curta ou genérica.

  const temas = [
    ...TEMAS.filter(
      tema => tema.termos.test(ultimo)
    ),

    ...TEMAS.filter(
      tema =>
        !tema.termos.test(ultimo) &&
        tema.termos.test(contexto)
    ),
  ];

  const candidatas = [
    ...temas.flatMap(
      tema => tema.perguntas
    ),

    ...PERGUNTAS_GERAIS,
  ];

  const pergunta = candidatas.find(
    candidata =>
      !perguntaRepetida(
        candidata,
        historico
      )
  );

  return (
    pergunta ||

    "Há algo que você gostaria de esclarecer antes de concluirmos?"
  );
}

// =====================================================
// RECUPERAÇÃO DE CONHECIMENTO
// =====================================================

function montarConhecimentos(
  conhecimentos = []
) {
  return conhecimentos
    .filter(Boolean)
    .slice(0, 3)
    .map(
      item =>
        String(item.conteudo || "")
    )
    .filter(Boolean)
    .join("\n")
    .slice(0, 700);
}

// =====================================================
// COMUNICAÇÃO COM O OLLAMA
//
// Uma única tentativa.
// Limite de geração: 7,5 segundos.
// =====================================================

async function chamarOllama({
  model,

  ollamaUrl,

  messages,

  tokens = 100,

  tempoMaximo = TEMPO_MAXIMO_IA,
}) {
  if (!model || !ollamaUrl) {
    throw new Error(
      "Modelo local não configurado."
    );
  }

  const controle =
    new AbortController();

  const temporizador = setTimeout(
    () => controle.abort(),

    tempoMaximo
  );

  try {
    const resposta = await fetch(
      `${ollamaUrl.replace(/\/+$/, "")}/api/chat`,

      {
        method: "POST",

        signal: controle.signal,

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          model,

          messages,

          stream: false,

          keep_alive: "30m",

          options: {
            temperature: 0.25,

            top_p: 0.85,

            repeat_penalty: 1.12,

            num_ctx: 4096,

            num_predict: tokens,
          },
        }),
      }
    );

    if (!resposta.ok) {
      throw new Error(
        "Falha na geração local."
      );
    }

    const dados =
      await resposta.json();

    return String(
      dados?.message?.content || ""
    ).trim();

  } finally {
    clearTimeout(temporizador);
  }
}

// =====================================================
// VALIDAR RESPOSTA GERADA
// =====================================================

function interpretarResposta(saida) {
  const texto = String(saida || "")
    .replace(
      /<think>[\s\S]*?<\/think>/gi,
      ""
    )
    .trim();

  // Mantém o protocolo de segurança caso
  // o modelo sinalize um possível risco.

  if (
    /\bRISCO\s*:\s*(SIM|POSS[IÍ]VEL)\b/i
      .test(texto)
  ) {
    return {
      risco: "possivel",

      mensagem:
        ORIENTACAO_CRITICA,
    };
  }

  // O modelo precisa fornecer uma
  // classificação reconhecível.

  if (
    !/\bRISCO\s*:\s*N[AÃ]O\b/i
      .test(texto)
  ) {
    return null;
  }

  const mensagem = texto

    .replace(
      /\bRISCO\s*:\s*N[AÃ]O\b/gi,
      ""
    )

    .replace(
      /^\s*(MENSAGEM|RESPOSTA)\s*:\s*/i,
      ""
    )

    .trim();

  const quantidadePerguntas =
    (mensagem.match(/\?/g) || []).length;

  if (
    mensagem.length < 12 ||

    mensagem.length > 420 ||

    quantidadePerguntas !== 1 ||

    !mensagem.endsWith("?")
  ) {
    return null;
  }

  // Proteção auxiliar contra afirmações
  // diagnósticas e orientações indevidas.
  // Não substitui validação clínica.

  if (
    /você (tem|sofre de|possui) (depressão|ansiedade|transtorno)|seu diagnóstico|termine (o|seu) relacionamento|pare de tomar|tome o medicamento/iu
      .test(mensagem)
  ) {
    return null;
  }

  return {
    mensagem,

    risco:
      "nao_identificado",
  };
}

// =====================================================
// GERAR PRÓXIMA PERGUNTA
// =====================================================

export async function gerarPergunta({
  historico = [],

  conhecimentos = [],

  model,

  ollamaUrl,

  demo = false,

  tempoMaximo = TEMPO_MAXIMO_IA,
}) {
  const inicio =
    Date.now();

  const relatos =
    relatosPaciente(historico);

  // ===================================================
  // PROTOCOLO DE SEGURANÇA INDEPENDENTE DO MODELO
  // ===================================================

  if (
    relatos.some(sinalDeRisco)
  ) {
    console.info(
      "[triagem] origem=protocolo_seguranca"
    );

    return {
      mensagem:
        ORIENTACAO_CRITICA,

      risco:
        "possivel",

      origem:
        "protocolo_seguranca",
    };
  }

  // ===================================================
  // VERIFICAR LIMITE DA ENTREVISTA
  // ===================================================

  const concluirEntrevista =
    perguntasRespondidas(historico) >=
      MAX_RESPOSTAS;

  // O último relato também passa pelo modelo,
  // quando disponível, antes do encerramento.

  if (!demo && tempoMaximo > 0) {
    const notas =
      montarConhecimentos(
        conhecimentos
      );

    // =================================================
    // PROMPT ATUALIZADO
    // =================================================

    const instrucoes = `
Você é Elora, assistente virtual experimental de triagem.

${METODOLOGIA}

NOTAS TEMÁTICAS:
${notas}

PERGUNTAS ANTERIORES:
${JSON.stringify(
  perguntasAnteriores(historico)
)}

CONDUÇÃO DA ENTREVISTA:

- Considere o contexto completo da conversa.
- Priorize o significado do último relato.
- Não repita perguntas já respondidas.
- Não atribua transtornos ao paciente.
- Não presuma sentimentos ou acontecimentos.
- Não dê conselhos sobre decisões pessoais.
- Faça uma única pergunta contextualizada.
- Utilize português brasileiro natural.
- Responda com no máximo duas frases curtas.

PROTOCOLO DE SEGURANÇA:

Diferencie sofrimento emocional de possível risco
de suicídio, autoagressão, violência ou perigo imediato.

Ansiedade, nervosismo, tristeza, medo, insegurança
e preocupação não constituem, isoladamente,
evidências de emergência.

Considere todo o histórico.
Não invente situações de risco.
Não ignore sinais de risco anteriormente apresentados.

Se houver ambiguidade relevante sobre segurança,
sem indicação suficiente para interromper imediatamente,
faça uma pergunta direta e cuidadosa para esclarecer.

EXEMPLOS:

Paciente:
"Estou nervoso porque quero pedir minha namorada
em casamento e tenho medo de ela não aceitar."

Interpretação:
Expectativa e medo de rejeição não indicam,
por si só, uma emergência.

Resposta possível:
"O que mais preocupa você quando imagina
a reação dela?"

RISCO: NAO

Paciente:
"Estou ansioso com uma apresentação."

Interpretação:
Ansiedade relacionada a uma situação específica,
sem indicação explícita de perigo.

Resposta possível:
"O que mais preocupa você nessa apresentação?"

RISCO: NAO

Paciente:
"Tenho me sentido triste ultimamente."

Interpretação:
Sofrimento emocional que precisa ser compreendido.
Não presumir emergência apenas pela tristeza.

Resposta possível:
"Há quanto tempo você percebe essa tristeza?"

RISCO: NAO

Paciente:
"Estou pensando em tirar minha própria vida."

Interpretação:
Possível risco de suicídio.

RISCO: SIM

Paciente:
"Pretendo machucar alguém agora."

Interpretação:
Possível risco imediato de violência.

RISCO: SIM

FORMATO OBRIGATÓRIO:

RISCO: SIM ou NAO
MENSAGEM: resposta breve

Não escreva explicações adicionais sobre
sua classificação.
`;

    try {
      const saida =
        await chamarOllama({
          model,

          ollamaUrl,

          tokens: 100,

          tempoMaximo: Math.min(
            TEMPO_MAXIMO_IA,

            tempoMaximo
          ),

          messages: [
            {
              role: "system",

              content:
                instrucoes,
            },

            ...historico
              .slice(-11)

              .map(item => ({
                role:
                  item.papel === "paciente"

                    ? "user"

                    : "assistant",

                content:
                  String(item.texto || ""),
              })),
          ],
        });

      const resultado =
        interpretarResposta(saida);

      // ===============================================
      // POSSÍVEL RISCO IDENTIFICADO
      // ===============================================

      if (
        resultado?.risco === "possivel"
      ) {
        console.info(
          `[triagem] origem=ollama classificacao=possivel_risco tempo_ms=${Date.now() - inicio}`
        );

        return {
          ...resultado,

          origem:
            "ollama",
        };
      }

      // ===============================================
      // RESPOSTA VÁLIDA
      // ===============================================

      if (
        resultado &&

        !perguntaRepetida(
          resultado.mensagem,

          historico
        )
      ) {
        if (concluirEntrevista) {
          return {
            mensagem:
              ENCERRAMENTO,

            risco:
              "nao_identificado",

            origem:
              "encerramento",
          };
        }

        console.info(
          `[triagem] origem=ollama tempo_ms=${Date.now() - inicio}`
        );

        return {
          ...resultado,

          origem:
            "ollama",
        };
      }

      console.info(
        "[triagem] resposta_modelo_invalida_ou_repetida"
      );

    } catch (erro) {
      const motivo =
        erro?.name === "AbortError"

          ? "timeout"

          : "falha_modelo";

      console.info(
        `[triagem] motivo_fallback=${motivo}`
      );
    }
  }

  // ===================================================
  // ENCERRAMENTO
  // ===================================================

  if (concluirEntrevista) {
    console.info(
      `[triagem] origem=encerramento tempo_ms=${Date.now() - inicio}`
    );

    return {
      mensagem:
        ENCERRAMENTO,

      risco:
        "nao_identificado",

      origem:
        "encerramento",
    };
  }

  // ===================================================
  // FALLBACK CONTEXTUAL
  // ===================================================

  const mensagem =
    respostaDeReserva(
      historico
    );

  const origem =
    demo ? "demo" : "fallback";

  console.info(
    `[triagem] origem=${origem} tempo_ms=${Date.now() - inicio}`
  );

  return {
    mensagem,

    risco:
      "nao_identificado",

    origem,
  };
}

// =====================================================
// GERAR RESUMO FINAL
// =====================================================

export async function gerarResumo({
  historico = [],

  conhecimentos = [],

  model,

  ollamaUrl,

  demo = false,
}) {
  const inicio =
    Date.now();

  const relatos =
    relatosPaciente(
      historico
    );

  // ===================================================
  // RESUMO DE RESERVA
  //
  // Mantém os relatos originais caso o modelo
  // não consiga gerar uma síntese válida.
  // ===================================================

  let sintese =
    relatos.length

      ? relatos
          .map(
            (relato, indice) =>
              `${indice + 1}. ${relato}`
          )

          .join("\n\n")

      : "Nenhum relato informado.";

  let contexto =
    "Informações provenientes exclusivamente " +
    "dos relatos apresentados durante a triagem experimental.";

  let lacunas = [
    "Aspectos não esclarecidos durante a conversa devem ser avaliados pelo profissional.",
  ];

  let origemResumo =
    demo ? "demo" : "fallback";

  // ===================================================
  // GERAR SÍNTESE COM O MODELO
  // ===================================================

  if (!demo && relatos.length) {
    try {
      const resposta =
        await chamarOllama({
          model,

          ollamaUrl,

          tokens: 230,

          tempoMaximo:
            TEMPO_MAXIMO_IA,

          messages: [
            {
              role: "system",

              content: `
Você é a assistente virtual Elora.

Organize um resumo experimental de triagem
em português brasileiro.

Utilize os princípios de compreensão do relato
e respeito à perspectiva da pessoa.

REGRAS:

- Use somente informações efetivamente relatadas.
- Considere a conversa completa.
- Identifique o motivo da procura.
- Organize sentimentos e situações mencionadas.
- Considere duração e impactos na rotina,
  somente quando informados.
- Respeite correções feitas pelo paciente.
- Não invente causas, acontecimentos ou sintomas.
- Não realize diagnósticos.
- Não atribua intenções a outras pessoas.
- Não sugira medicamentos ou tratamentos.
- Não transforme ansiedade ou tristeza,
  isoladamente, em transtorno.
- Não apresente hipóteses diagnósticas ao paciente.
- Evite reproduzir literalmente todo o diálogo.
- Produza uma síntese breve e natural.

Retorne exclusivamente JSON válido:

{
  "sintese": "Resumo objetivo do relato",
  "contexto": "Contexto efetivamente apresentado",
  "lacunas": [
    "Informações ainda não esclarecidas"
  ]
}
`,
            },

            {
              role: "user",

              content:
                JSON.stringify(
                  historico
                ),
            },
          ],
        });

      const limpa = resposta

        .replace(
          /^```(?:json)?\s*/i,
          ""
        )

        .replace(
          /\s*```$/,
          ""
        )

        .trim();

      const dados =
        JSON.parse(limpa);

      if (
        typeof dados.sintese === "string" &&

        dados.sintese.trim().length >= 15 &&

        dados.sintese.length <= 2500
      ) {
        sintese =
          dados.sintese.trim();

        if (
          typeof dados.contexto === "string"
        ) {
          contexto =
            dados.contexto.slice(
              0,
              1500
            );
        }

        if (
          Array.isArray(dados.lacunas)
        ) {
          lacunas = dados.lacunas

            .filter(
              item =>
                typeof item === "string"
            )

            .slice(0, 5)

            .map(
              item =>
                item.slice(0, 500)
            );
        }

        origemResumo =
          "ollama";
      }

    } catch {
      console.info(
        "[triagem] resumo_fallback"
      );
    }
  }

  console.info(
    `[triagem] resumo_origem=${origemResumo} tempo_ms=${Date.now() - inicio}`
  );

  // ===================================================
  // RETORNAR RESUMO
  //
  // Exclusivamente informações destinadas
  // à visualização do paciente.
  // ===================================================

  return {
    sintese,

    contexto,

    manifestacoes: relatos.map(
      (relato, indice) => ({
        descricao:
          `Relato ${indice + 1}`,

        evidenciasDoRelato: [
          relato,
        ],

        ressalva:
          "Informação relatada, sem confirmação clínica.",
      })
    ),

    lacunas,

    origemResumo,
  };
}