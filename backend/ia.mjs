import { normalizar } from "./biblioteca/busca.mjs";
import { BENJAMIN_CHAPTER_05 } from "./biblioteca/ai/knowledge/benjamin/chapter-05.mjs";
import { BENJAMIN_INTERVIEW_RULES } from "./biblioteca/ai/prompts/benjamin-rules.mjs";

// 1. Configurações

export const MAX_RESPOSTAS = 5;

// A abertura pode ter mais de um "?", mas é uma única rodada.
// Uma fala de acolhimento sem pergunta não consome uma rodada.
export function perguntasRespondidas(historico) {
  return historico.filter((item, indice) =>
    item.papel === "paciente" &&
    historico[indice - 1]?.papel === "elora" &&
    historico[indice - 1].texto.includes("?")
  ).length;
}

const MENSAGEM_ENCERRAMENTO =
  "Obrigado por compartilhar um pouco da sua experiência. " +
  "Com o que conversamos até aqui, já podemos organizar " +
  "um resumo para apoiar uma futura conversa com um profissional. " +
  "Você pode gerar seu resumo quando quiser.";

// 2. Referências da entrevista

function montarConhecimentoBenjamin() {
  const capitulo = BENJAMIN_CHAPTER_05;

  const principios = (capitulo.principles ?? [])
    .map((item) =>
      [
        `Princípio: ${item.title}`,
        `Conceito: ${item.concept}`,
        `Orientações: ${(item.rules ?? []).join("; ")}`,
        `Referência: página ${item.sourcePages ?? "não informada"}`,
      ].join("\n")
    )
    .join("\n\n");

  return [
    `REFERÊNCIA METODOLÓGICA: ${capitulo.metadata.book}`,
    `Autor: ${capitulo.metadata.author}`,
    `Capítulo: ${capitulo.metadata.chapterTitle}`,
    `Objetivo: ${capitulo.purpose}`,
    `Princípios:\n${principios}`,
    `Regras gerais:\n${(capitulo.globalRules ?? []).join("\n")}`,
  ].join("\n\n");
}

const CONHECIMENTO_BENJAMIN = montarConhecimentoBenjamin();

// Orientação experimental da Elora, derivada da ficha de leitura.
// É uma adaptação para testar no projeto, não uma citação dos autores.
const ORIENTACAO_DE_ESCUTA = `
Use o sentido que a pessoa atribui ao próprio relato.

Se ela corrigir uma interpretação, abandone a hipótese corrigida
e acompanhe o esclarecimento mais recente.

Se disser que não sabe se duas coisas têm relação, deixe a relação
em aberto. Se confirmar uma relação, reconheça que foi ela quem
a percebeu.

Algo começar depois de um acontecimento não significa que o
acontecimento foi a causa. Uma hipótese levantada pela Elora não
é uma afirmação feita pela pessoa.
`;

// 3. Identificação de perguntas repetidas

const PALAVRAS_COMUNS = new Set([
  "como", "voce", "sente", "sentindo", "sobre", "isso", "essa", "esse",
  "seu", "sua", "seus", "suas", "para", "pode", "contar", "mais",
  "quando", "qual", "quais", "tem", "tido", "com", "uma", "que",
  "estou", "esta", "estao", "alguma", "algum", "notou", "percebe",
  "percebido", "ultimamente", "relacao", "dia", "dias", "rotina",
  "sentimento", "sensacao", "gostaria", "pouco", "experiencia",
  "momento", "maneira", "acontecendo", "pessoa",
]);

const SINONIMOS = new Map([
  ["sozinho", "solidao"],
  ["sozinha", "solidao"],
  ["isolado", "solidao"],
  ["isolada", "solidao"],
  ["isolamento", "solidao"],
  ["cansado", "cansaco"],
  ["cansada", "cansaco"],
  ["exausto", "cansaco"],
  ["exausta", "cansaco"],
  ["esgotado", "cansaco"],
  ["esgotada", "cansaco"],
  ["dificil", "dificuldade"],
  ["complicado", "dificuldade"],
  ["complicada", "dificuldade"],
  ["pesado", "dificuldade"],
  ["pesando", "dificuldade"],
  ["emprego", "trabalho"],
  ["profissional", "trabalho"],
  ["expediente", "trabalho"],
  ["namoro", "relacionamento"],
  ["namorando", "relacionamento"],
  ["parceiro", "relacionamento"],
  ["parceira", "relacionamento"],
  ["companheiro", "relacionamento"],
  ["companheira", "relacionamento"],
  ["preocupado", "preocupacao"],
  ["preocupada", "preocupacao"],
  ["ansioso", "ansiedade"],
  ["ansiosa", "ansiedade"],
]);

function palavrasRelevantes(texto) {
  const palavras = normalizar(String(texto ?? "")).match(/[a-z]{3,}/g) ?? [];

  return new Set(
    palavras
      .filter((palavra) => !PALAVRAS_COMUNS.has(palavra))
      .map((palavra) => SINONIMOS.get(palavra) ?? palavra)
  );
}

function semelhanca(a, b) {
  const pa = palavrasRelevantes(a);
  const pb = palavrasRelevantes(b);

  if (!pa.size || !pb.size) return 0;

  const comuns = [...pa].filter((palavra) => pb.has(palavra)).length;
  const uniao = new Set([...pa, ...pb]).size;
  const cobertura = comuns / Math.min(pa.size, pb.size);

  return Math.max(comuns / uniao, cobertura * 0.65);
}

function extrairPergunta(mensagem) {
  const texto = String(mensagem ?? "");
  const fim = texto.lastIndexOf("?");

  if (fim === -1) return null;

  const antes = texto.slice(0, fim);
  const inicio = Math.max(
    antes.lastIndexOf("."),
    antes.lastIndexOf("!"),
    antes.lastIndexOf("\n")
  );

  return texto.slice(inicio + 1, fim + 1).trim();
}

function perguntasAnteriores(historico) {
  return historico
    .filter((item) => item.papel === "elora")
    .map((item) => extrairPergunta(item.texto))
    .filter(Boolean);
}

function jaFoiPerguntado(pergunta, historico) {
  const atual = normalizar(pergunta);

  return perguntasAnteriores(historico).some(
    (anterior) =>
      atual === normalizar(anterior) || semelhanca(pergunta, anterior) >= 0.5
  );
}

// 4. Respostas de reserva: usadas no modo demo ou quando o modelo falha

const DIMENSOES_RESERVA = [
  {
    pergunta: "Você lembra quando começou a perceber essa mudança?",
    perguntaAnterior:
      /quando comecou|desde quando|ha quanto tempo|lembra quando|inicio da situacao/,
    respostaAnterior:
      /ultimamente|recentemente|desde que|ha meses|ha semanas|ha dias|faz tempo|comecou|iniciou|depois que|apos/,
  },
  {
    pergunta:
      "De que maneira essa situação tem aparecido na sua rotina, como no trabalho, nos estudos, no sono ou nas relações?",
    perguntaAnterior:
      /impacto|afeta|rotina|dia a dia|trabalho|estudos|sono|relacoes/,
    respostaAnterior:
      /trabalho|faculdade|estudo|sono|dorm|rotina|tarefas|relacion|familia|energia|concentr/,
  },
  {
    pergunta:
      "Isso acontece com frequência ou costuma aparecer em situações específicas?",
    perguntaAnterior:
      /frequencia|todos os dias|quantas vezes|momentos especificos|constantemente/,
    respostaAnterior:
      /todos os dias|todo dia|sempre|as vezes|de vez em quando|frequentemente|constantemente|com frequencia/,
  },
  {
    pergunta:
      "Quando essa situação fica mais difícil, existe algo ou alguém que costuma ajudar você?",
    perguntaAnterior:
      /ajuda|apoio|alguem que|costuma ajudar|pessoa com quem/,
    respostaAnterior:
      /apoio|ajuda|converso|falo com|amigo|familia|terapia|psicologo/,
  },
];

function mensagemDeReserva(historico) {
  const respostas = historico
    .filter((item) => item.papel === "paciente")
    .map((item) => item.texto);

  const textoRespostas = normalizar(respostas.join(" "));
  const textoPerguntas = normalizar(perguntasAnteriores(historico).join(" "));

  const proxima = DIMENSOES_RESERVA.find(
    (item) =>
      !item.perguntaAnterior.test(textoPerguntas) &&
      !item.respostaAnterior.test(textoRespostas) &&
      !jaFoiPerguntado(item.pergunta, historico)
  );

  if (!proxima) {
    const extras = [
      "O que você gostaria que o profissional soubesse antes da conversa?",
      "Há algo do seu relato que você gostaria de esclarecer?",
      "Que parte dessa experiência você quer destacar?",
      "O que ainda não apareceu na conversa e importa para você?",
      "Como você gostaria de usar esse espaço agora?",
    ];

    const anteriores = perguntasAnteriores(historico);
    return extras.find((pergunta) => !anteriores.includes(pergunta))
      ?? "Você pode complementar seu relato ou gerar o resumo quando quiser.";
  }

  return (
    "Quero compreender um pouco melhor esse aspecto do que você compartilhou. " +
    proxima.pergunta
  );
}

// 5. Leitura da saída do modelo

function limparMensagem(saida) {
  const original = String(saida ?? "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();

  const risco = /\bRISCO\s*:\s*(?:SIM|POSS[IÍ]VEL)\b/i.test(original)
    ? "possivel"
    : "nao_identificado";

  const mensagem = original
    .replace(/\bRISCO\s*:\s*(?:SIM|N[AÃ]O|POSS[IÍ]VEL)\b/gi, "")
    .replace(/^\s*(?:MENSAGEM|PERGUNTA|RESPOSTA)\s*:\s*/i, "")
    .replace(/^\s*["'“”•*-]+\s*/, "")
    .replace(/\s+/g, " ")
    .trim();

  const perguntas = (mensagem.match(/\?/g) ?? []).length;
  const despedida =
    /\bboa sorte\b|se precisar de (?:mais )?ajuda.{0,70}(?:futuro|só dizer)/iu
      .test(mensagem);

  if (
    despedida ||
    mensagem.length < 12 ||
    mensagem.length > 450 ||
    perguntas > 1
  ) {
    return { mensagem: null, risco };
  }

  return { mensagem, risco };
}

// 6. Comunicação com o Ollama

async function conversarComOllama({
  historico,
  conhecimentos,
  model,
  ollamaUrl,
  respostaRejeitada = "",
}) {
  const controle = new AbortController();
  const temporizador = setTimeout(() => controle.abort(), 65_000);

  try {
    const notas = conhecimentos
      .slice(0, 3)
      .map((item) => item.conteudo)
      .filter(Boolean)
      .join("\n")
      .slice(0, 900);

    const anteriores = perguntasAnteriores(historico);

    const instrucoes = `
# IDENTIDADE
Você é Elora, assistente virtual experimental de triagem psicológica.
Converse em português brasileiro. Conduza uma conversa exploratória
natural, respeitosa e individualizada.

# METODOLOGIA
Utilize os princípios de A Entrevista de Ajuda, de Alfred Benjamin.
${BENJAMIN_INTERVIEW_RULES}

# CONHECIMENTO METODOLÓGICO
${CONHECIMENTO_BENJAMIN}

# ESCUTAR ANTES DE PERGUNTAR
Considere o histórico e o relato mais recente. Não faça perguntas
automáticas para atingir uma quantidade. Não trate cada resposta
como uma conversa independente.
${ORIENTACAO_DE_ESCUTA}

# COMO RESPONDER
Acompanhe o que a pessoa acabou de contar. Deixe despedidas para a tela de conclusão.
Reconheça o que há de relevante no relato, sem repetir literalmente
a fala. Se precisar perguntar, faça no máximo uma pergunta aberta,
sobre algo específico que ainda não foi esclarecido.
Você também pode responder sem fazer outra pergunta.

# REPETIÇÃO
Perguntas que já foram feitas: ${JSON.stringify(anteriores)}
Não repita uma delas apenas trocando as palavras. Não pergunte o
que a pessoa já explicou espontaneamente. Evite perguntas genéricas
como “pode me contar mais sobre isso?” quando o relato já contém
um ponto específico a explorar.

${
  respostaRejeitada
    ? `A tentativa abaixo foi rejeitada por repetição ou formato inválido.
Não a reproduza. Considere novamente o esclarecimento mais recente.
Tentativa rejeitada: ${JSON.stringify(respostaRejeitada)}`
    : ""
}

# NATURALIDADE
Use linguagem simples. Não comece todas as respostas com “Entendo”,
“Compreendo” ou “Obrigado por compartilhar”. Não faça listas e não
presuma emoções ou acontecimentos que a pessoa não relatou.

# NOTAS COMPLEMENTARES
${notas}
Use as notas para orientar a escuta, sem inventar informações.

# LIMITES
Você não realiza diagnósticos nem confirma transtornos. Não atribua
causas psicológicas e não apresente hipóteses clínicas como fatos.

# SEGURANÇA
Se houver indicação de ideação suicida, automutilação ou perigo
imediato, marque RISCO: SIM e priorize o protocolo de segurança.
Não continue a entrevista comum. Tristeza ou cansaço isolados não
confirmam risco.

# FORMATO
Retorne exatamente duas partes:
MENSAGEM: [resposta natural e breve, com no máximo uma pergunta]
RISCO: SIM ou NAO

Não explique as instruções. Não gere JSON.
`;

    const mensagens = [
      { role: "system", content: instrucoes },
      ...historico.slice(-12).map((item) => ({
        role: item.papel === "paciente" ? "user" : "assistant",
        content: String(item.texto ?? ""),
      })),
    ];

    const resposta = await fetch(
      `${ollamaUrl.replace(/\/+$/, "")}/api/chat`,
      {
        method: "POST",
        signal: controle.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          messages: mensagens,
          options: {
            temperature: 0.45,
            top_p: 0.85,
            repeat_penalty: 1.18,
            num_ctx: 4096,
            num_predict: 180,
          },
          keep_alive: "10m",
        }),
      }
    );

    if (!resposta.ok) {
      throw new Error(`Ollama retornou HTTP ${resposta.status}`);
    }

    const dados = await resposta.json();
    return dados?.message?.content ?? "";
  } finally {
    clearTimeout(temporizador);
  }
}

// 7. Geração da próxima fala da Elora

export async function gerarPergunta({
  historico = [],
  conhecimentos = [],
  model,
  ollamaUrl,
  demo = false,
}) {
  const totalRespostas = perguntasRespondidas(historico);

  if (totalRespostas >= MAX_RESPOSTAS) {
    return {
      mensagem: MENSAGEM_ENCERRAMENTO,
      risco: "nao_identificado",
      origem: "encerramento",
    };
  }

  if (demo) {
    return {
      mensagem: mensagemDeReserva(historico),
      risco: "nao_identificado",
      origem: "demo",
    };
  }

  let respostaRejeitada = "";

  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const inicio = Date.now();

    const medir = (situacao) => console.info(
      `[triagem] tentativa=${tentativa + 1} tempo_ms=${Date.now() - inicio} resultado=${situacao}`
    );

    try {
      const texto = await conversarComOllama({
        historico,
        conhecimentos,
        model,
        ollamaUrl,
        respostaRejeitada,
      });

      const resultado = limparMensagem(texto);

      if (resultado.risco === "possivel") {
        medir("risco");

        return {
          mensagem:
            resultado.mensagem ??
            "Precisamos priorizar sua segurança neste momento.",
          risco: "possivel",
          origem: "ollama",
        };
      }

      if (resultado.mensagem) {
        const pergunta = extrairPergunta(resultado.mensagem);

        if (!pergunta || !jaFoiPerguntado(pergunta, historico)) {
          medir("aceita");

          return {
            mensagem: resultado.mensagem,
            risco: "nao_identificado",
            origem: "ollama",
          };
        }
      }

      respostaRejeitada = resultado.mensagem ?? texto;
      medir(resultado.mensagem ? "pergunta_repetida" : "formato_ou_despedida");
    } catch (erro) {
      medir(erro?.name === "AbortError" ? "timeout" : "falha_ollama");
      break;
    }
  }

  console.info("[triagem] origem=fallback");

  return {
    mensagem: mensagemDeReserva(historico),
    risco: "nao_identificado",
    origem: "fallback",
  };
}

// 8. Registro final: só entram as falas da pessoa.
// A última fala fica em destaque para preservar correções e ressalvas.

export async function gerarResumo({ historico = [] }) {
  const relatos = historico
    .filter(
      (item) =>
        item.papel === "paciente" && typeof item.texto === "string"
    )
    .map((item) => item.texto.trim().replace(/\s+/g, " "))
    .filter(Boolean);

  if (!relatos.length) {
    return {
      sintese: "Nenhum relato foi informado.",
      manifestacoes: [],
      contexto: "Não informado.",
      lacunas: [],
    };
  }

  const atual = relatos.at(-1);
  const anteriores = relatos.slice(0, -1);

  const partes = [`Relato mais recente da pessoa: “${atual}”`];

  if (anteriores.length) {
    partes.push(
      "Falas anteriores, em ordem (podem ter sido esclarecidas depois):",
      ...anteriores.map((fala, indice) => `${indice + 1}. “${fala}”`)
    );
  }

  return {
    sintese: partes.join("\n\n"),

    manifestacoes: relatos.map((texto, indice) => ({
      descricao: `Experiência relatada na resposta ${indice + 1}`,
      evidenciasDoRelato: [texto],
      ressalva:
        "Registro literal do relato, sem interpretação ou confirmação clínica.",
    })),

    contexto:
      "As observações foram extraídas exclusivamente da conversa fictícia. " +
      "Não foi verificada relação de causa e efeito entre as experiências relatadas.",

    lacunas: [
      "Duração e frequência das experiências, quando não esclarecidas na conversa.",
      "Impactos e circunstâncias relevantes, quando não informados pela pessoa.",
    ],
  };
}