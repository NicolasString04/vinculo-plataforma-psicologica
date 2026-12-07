import http from "node:http";

import {
  readFileSync,
  existsSync,
} from "node:fs";

import {
  dirname,
  join,
  resolve,
} from "node:path";

import {
  fileURLToPath,
} from "node:url";

import {
  randomUUID,
} from "node:crypto";

import {
  initializeApp,
  getApps,
  applicationDefault,
} from "firebase-admin/app";

import {
  getAuth,
} from "firebase-admin/auth";

import {
  processarFeedback,
} from "./feedback.mjs";

import {
  processarProfissional,
} from "./profissional.mjs";

import {
  criarControleRequisicoes,
} from "./limitesRequisicoes.mjs";

import {
  buscarConhecimento,
  fontesDisponibilizadas,
} from "./biblioteca/busca.mjs";

import {
  CONHECIMENTOS,
} from "./biblioteca/conhecimentos.mjs";

import {
  perguntasRespondidas,
  MAX_RESPOSTAS,
  gerarPergunta,
  gerarResumo,
} from "./ia.mjs";

import {
  AVISO,
  AVISO_TESTE,
  ORIENTACAO_CRITICA,
  sinalDeRisco,
} from "./seguranca.mjs";

// =====================================================
// ELORA — BACKEND
// BETA 0.1
//
// Ambiente local e Google Cloud Run.
// Controle de requisições por UID autenticado.
// =====================================================

const RAIZ = dirname(
  fileURLToPath(import.meta.url)
);

// =====================================================
// CARREGAR VARIÁVEIS DE AMBIENTE
// =====================================================

function carregarEnv() {
  const caminho = join(RAIZ, ".env");

  if (!existsSync(caminho)) return;

  for (
    const linha of readFileSync(
      caminho,
      "utf8"
    ).split(/\r?\n/)
  ) {
    const par = linha.match(
      /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/
    );

    if (
      !par ||

      par[2].startsWith("#") ||

      process.env[par[1]] !== undefined
    ) {
      continue;
    }

    process.env[par[1]] = par[2].replace(
      /^(['"])(.*)\1$/,
      "$2"
    );
  }
}

carregarEnv();

// =====================================================
// IDENTIFICAR AMBIENTE
// =====================================================

const EM_NUVEM =
  Boolean(process.env.K_SERVICE) ||

  process.env.ELORA_AMBIENTE === "cloud";

const PORTA = Number(
  process.env.PORT ??
  process.env.ELORA_PORT ??
  8787
);

const HOST = EM_NUVEM
  ? "0.0.0.0"
  : "127.0.0.1";

if (
  !Number.isInteger(PORTA) ||
  PORTA < 1 ||
  PORTA > 65535
) {
  throw new Error(
    "Porta HTTP inválida."
  );
}

// =====================================================
// ORIGENS AUTORIZADAS
// =====================================================

const ORIGENS_NUVEM = new Set([
  "https://elora-tcc.web.app",

  "https://elora-tcc.firebaseapp.com",

  ...(process.env.ELORA_ORIGENS ?? "")
    .split(",")
    .map(valor => valor.trim())
    .filter(Boolean),
]);

function origemPermitida(origem) {
  if (!origem) {
    return true;
  }

  return EM_NUVEM

    ? ORIGENS_NUVEM.has(origem)

    : /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(
        origem
      );
}

// =====================================================
// CONFIGURAÇÕES DA INTELIGÊNCIA ARTIFICIAL
// =====================================================

const MODO = (
  process.env.ELORA_MODO ?? "demo"
).toLowerCase();

const MODELO =
  process.env.OLLAMA_MODEL ??
  "qwen2.5:1.5b";

const OLLAMA_URL =
  process.env.OLLAMA_URL ??
  "http://127.0.0.1:11434";

if (
  !["demo", "ollama"].includes(MODO)
) {
  throw new Error(
    "ELORA_MODO deve ser 'demo' ou 'ollama'."
  );
}

// =====================================================
// CONFIGURAÇÕES DA TRIAGEM
// =====================================================

const TEMPO_SESSAO =
  30 * 60 * 1000;

const ABERTURA_TRIAGEM =
  "Olá, tudo bem? Seja bem-vindo(a) à Elora. " +
  "O que fez você procurar a Elora hoje? " +
  "Me conte um pouco sobre você e sobre o que está acontecendo. " +
  "Pode compartilhar com suas próprias palavras, no seu tempo.";

const sessoes = new Map();

const limitesLocais = new Map();

// =====================================================
// FIREBASE ADMIN
//
// Reutiliza a mesma instância utilizada pelos
// serviços profissional e feedback.
//
// Local: credenciais ADC.
// Cloud Run: identidade da conta de serviço.
// =====================================================

function obterAuth() {
  const app =

    getApps().find(
      item => item.name === "elora-feedback"
    ) ||

    initializeApp(
      {
        credential: applicationDefault(),

        projectId:
          process.env.FIREBASE_PROJECT_ID,
      },

      "elora-feedback"
    );

  return getAuth(app);
}

// =====================================================
// CONTROLE CENTRAL DE REQUISIÇÕES
// =====================================================

const controle = criarControleRequisicoes({
  verificarToken: token =>
    obterAuth().verifyIdToken(
      token,

      true
    ),
});

// =====================================================
// RESPOSTAS JSON
// =====================================================

function enviarJson(
  res,
  codigo,
  dados,
  retryAfter = null
) {
  if (
    res.destroyed ||
    res.writableEnded
  ) {
    return;
  }

  if (res.headersSent) {
    res.end();

    return;
  }

  const headers = {
    "Content-Type":
      "application/json; charset=utf-8",

    "Cache-Control":
      "no-store",

    "X-Content-Type-Options":
      "nosniff",

    "Referrer-Policy":
      "no-referrer",
  };

  if (
    Number.isInteger(retryAfter) &&
    retryAfter > 0
  ) {
    headers["Retry-After"] =
      String(retryAfter);
  }

  res.writeHead(
    codigo,
    headers
  );

  res.end(
    JSON.stringify(dados)
  );
}

// =====================================================
// LEITURA SEGURA DAS REQUISIÇÕES
// =====================================================

async function lerJson(req) {
  const partes = [];

  let tamanho = 0;

  for await (const parte of req) {
    const buffer =
      Buffer.from(parte);

    tamanho += buffer.length;

    if (tamanho > 12000) {
      throw Object.assign(
        new Error(
          "Mensagem muito longa."
        ),

        { status: 413 }
      );
    }

    partes.push(buffer);
  }

  try {
    const dados = JSON.parse(
      Buffer.concat(partes)
        .toString("utf8") || "{}"
    );

    if (
      !dados ||

      typeof dados !== "object" ||

      Array.isArray(dados)
    ) {
      throw new Error();
    }

    return dados;

  } catch {
    throw Object.assign(
      new Error("JSON inválido."),

      { status: 400 }
    );
  }
}

// =====================================================
// LIMPEZA DE SESSÕES EXPIRADAS
// =====================================================

function limparExpirados() {
  const agora = Date.now();

  for (
    const [id, sessao] of sessoes
  ) {
    if (
      !sessao.ocupado &&

      agora - sessao.atualizadaEm >
        TEMPO_SESSAO
    ) {
      sessoes.delete(id);
    }
  }

  for (
    const [ip, limite] of limitesLocais
  ) {
    if (
      agora - limite.inicio >= 60000
    ) {
      limitesLocais.delete(ip);
    }
  }
}

// =====================================================
// LIMITE EXCLUSIVO DA TRIAGEM LOCAL
//
// O limite de 35 requisições por IP não será mais
// aplicado aos serviços profissionais e feedback.
// =====================================================

function excedeuLimiteLocal(req) {
  const ip =
    req.socket.remoteAddress ??
    "local";

  const agora = Date.now();

  let registro =
    limitesLocais.get(ip);

  if (
    !registro ||

    agora - registro.inicio >= 60000
  ) {
    registro = {
      inicio: agora,

      total: 0,
    };
  }

  registro.total += 1;

  limitesLocais.set(
    ip,
    registro
  );

  return registro.total > 35;
}

// =====================================================
// OBTER SESSÃO DA TRIAGEM
// =====================================================

function obterSessao(id) {
  const sessao =
    typeof id === "string"

      ? sessoes.get(id)

      : null;

  if (!sessao) {
    throw Object.assign(
      new Error(
        "Sessão encerrada ou expirada. Recomece a triagem."
      ),

      { status: 404 }
    );
  }

  sessao.atualizadaEm =
    Date.now();

  return sessao;
}

// =====================================================
// CONHECIMENTOS UTILIZADOS
// =====================================================

function conhecimentosUsados(sessao) {
  return CONHECIMENTOS.filter(
    item =>
      sessao.idsConhecimento.has(
        item.id
      )
  );
}

// =====================================================
// VERIFICAR OLLAMA
// =====================================================

async function conferirOllama() {
  if (MODO === "demo") return;

  try {
    const resposta = await fetch(
      `${OLLAMA_URL.replace(/\/+$/, "")}/api/tags`,

      {
        signal:
          AbortSignal.timeout(5000),
      }
    );

    if (!resposta.ok) {
      throw new Error(
        "O serviço Ollama não respondeu corretamente."
      );
    }

    const dados =
      await resposta.json();

    const instalado =
      (dados.models ?? []).some(
        item =>

          item.name === MODELO ||

          item.model === MODELO
      );

    if (!instalado) {
      throw new Error(
        `O modelo ${MODELO} não está instalado. ` +

        `Execute: ollama pull ${MODELO}`
      );
    }

  } catch (erro) {
    if (
      erro.message?.includes(
        "não está instalado"
      )
    ) {
      throw erro;
    }

    throw new Error(
      "Não foi possível acessar o Ollama local. " +

      "Abra o aplicativo e confira a porta 11434."
    );
  }
}

// =====================================================
// SERVIDOR PRINCIPAL
// =====================================================

export function criarServidor() {
  return http.createServer(
    async (req, res) => {

      try {
        limparExpirados();

        // =============================================
        // VERIFICAR ORIGEM
        // =============================================

        if (
          !origemPermitida(
            req.headers.origin
          )
        ) {
          return enviarJson(
            res,

            403,

            {
              erro:
                "Origem não autorizada.",
            }
          );
        }

        // =============================================
        // SAÚDE DO SERVIDOR
        // =============================================

        if (
          req.method === "GET" &&

          req.url === "/api/triagem/saude"
        ) {
          return enviarJson(
            res,

            200,

            {
              ok: true,

              modo: EM_NUVEM

                ? "triagem_desabilitada"

                : MODO,

              triagemHabilitada:
                !EM_NUVEM,

              modelo:
                !EM_NUVEM &&
                MODO === "ollama"

                  ? MODELO

                  : null,

              aviso: AVISO_TESTE,
            }
          );
        }

        // =============================================
        // CENTRAL DE FEEDBACK
        //
        // Controle por UID autenticado.
        // Preserva as validações do serviço original.
        // =============================================

        if (
          req.url === "/api/feedback"
        ) {
          return await controle.executar(
            req,

            res,

            processarFeedback
          );
        }

        // =============================================
        // API PROFISSIONAL
        //
        // Catálogo
        // Agendamentos
        // Avaliações
        // Plantão psicológico
        // =============================================

        if (
          req.url?.startsWith(
            "/api/profissional/"
          )
        ) {
          return await controle.executar(
            req,

            res,

            processarProfissional
          );
        }

        // =============================================
        // ROTAS DA TRIAGEM
        // =============================================

        if (
          !req.url?.startsWith(
            "/api/triagem/"
          )
        ) {
          return enviarJson(
            res,

            404,

            {
              erro:
                "Rota não encontrada.",
            }
          );
        }

        // =============================================
        // PROTEÇÃO TEMPORÁRIA DA TRIAGEM NA NUVEM
        //
        // A integração da IA online será realizada
        // em uma etapa separada.
        // =============================================

        if (EM_NUVEM) {
          return enviarJson(
            res,

            503,

            {
              erro:
                "Triagem temporariamente indisponível no ambiente online.",
            }
          );
        }

        if (req.method !== "POST") {
          return enviarJson(
            res,

            405,

            {
              erro:
                "Método não permitido.",
            }
          );
        }

        // Manter o controle anterior exclusivamente
        // para a triagem executada localmente.

        if (excedeuLimiteLocal(req)) {
          return enviarJson(
            res,

            429,

            {
              erro:
                "Muitas solicitações. Aguarde um minuto.",
            },

            60
          );
        }

        const dados =
          await lerJson(req);

        // =============================================
        // INICIAR TRIAGEM
        // =============================================

        if (
          req.url === "/api/triagem/iniciar"
        ) {
          await conferirOllama();

          const id =
            randomUUID();

          sessoes.set(id, {
            historico: [
              {
                papel: "elora",

                texto: ABERTURA_TRIAGEM,
              },
            ],

            idsConhecimento:
              new Set(),

            atualizadaEm:
              Date.now(),

            risco: false,

            ocupado: false,
          });

          return enviarJson(
            res,

            200,

            {
              sessaoId: id,

              mensagem:
                ABERTURA_TRIAGEM,

              numeroRespostas: 0,

              limite:
                MAX_RESPOSTAS,

              modo: MODO,

              aviso:
                AVISO_TESTE,
            }
          );
        }

        // =============================================
        // ENCERRAR TRIAGEM
        // =============================================

        if (
          req.url === "/api/triagem/encerrar"
        ) {
          obterSessao(
            dados.sessaoId
          );

          sessoes.delete(
            dados.sessaoId
          );

          return enviarJson(
            res,

            200,

            {
              encerrada: true,
            }
          );
        }

        // =============================================
        // CONVERSAR COM A IA
        // =============================================

        if (
          req.url === "/api/triagem/mensagem"
        ) {
          const sessao =
            obterSessao(
              dados.sessaoId
            );

          if (sessao.ocupado) {
            return enviarJson(
              res,

              409,

              {
                erro:
                  "Aguarde a resposta anterior.",
              }
            );
          }

          if (sessao.risco) {
            return enviarJson(
              res,

              200,

              {
                tipo: "risco",

                mensagem:
                  ORIENTACAO_CRITICA,
              }
            );
          }

          const texto =
            dados.texto;

          if (
            typeof texto !== "string" ||

            texto.trim().length < 2 ||

            texto.length > 1800
          ) {
            return enviarJson(
              res,

              400,

              {
                erro:
                  "Escreva uma mensagem entre 2 e 1800 caracteres.",
              }
            );
          }

          const total =
            perguntasRespondidas(
              sessao.historico
            );

          if (
            total >= MAX_RESPOSTAS
          ) {
            return enviarJson(
              res,

              400,

              {
                erro:
                  "Limite de mensagens atingido. Finalize o resumo.",
              }
            );
          }

          sessao.ocupado = true;

          try {
            // =========================================
            // PROTOCOLO DE SEGURANÇA
            // =========================================

            if (sinalDeRisco(texto)) {
              sessao.risco = true;

              return enviarJson(
                res,

                200,

                {
                  tipo: "risco",

                  mensagem:
                    ORIENTACAO_CRITICA,
                }
              );
            }

            // =========================================
            // CONSTRUIR HISTÓRICO
            // =========================================

            const historico = [
              ...sessao.historico,

              {
                papel: "paciente",

                texto: texto.trim(),
              },
            ];

            const busca = historico

              .filter(
                mensagem =>
                  mensagem.papel === "paciente"
              )

              .slice(-3)

              .map(
                mensagem =>
                  mensagem.texto
              )

              .join(" ");

            const conhecimentos =
              buscarConhecimento(busca);

            // =========================================
            // GERAR PRÓXIMA PERGUNTA
            // =========================================

            const resposta =
              await gerarPergunta({
                historico,

                conhecimentos,

                model: MODELO,

                ollamaUrl: OLLAMA_URL,

                demo: MODO === "demo",
              });

            if (
              resposta.risco === "possivel"
            ) {
              sessao.risco = true;

              return enviarJson(
                res,

                200,

                {
                  tipo: "risco",

                  mensagem:
                    ORIENTACAO_CRITICA,
                }
              );
            }

            sessao.historico = [
              ...historico,

              {
                papel: "elora",

                texto:
                  resposta.mensagem.slice(
                    0,
                    1500
                  ),
              },
            ];

            for (
              const item of conhecimentos
            ) {
              sessao.idsConhecimento.add(
                item.id
              );
            }

            return enviarJson(
              res,

              200,

              {
                tipo: "pergunta",

                mensagem:
                  resposta.mensagem.slice(
                    0,
                    1500
                  ),

                numeroRespostas:
                  perguntasRespondidas(
                    historico
                  ),

                limite:
                  MAX_RESPOSTAS,
              }
            );

          } finally {
            sessao.ocupado = false;
          }
        }

        // =============================================
        // GERAR RESUMO DA TRIAGEM
        // =============================================

        if (
          req.url === "/api/triagem/finalizar"
        ) {
          const sessao =
            obterSessao(
              dados.sessaoId
            );

          if (sessao.ocupado) {
            return enviarJson(
              res,

              409,

              {
                erro:
                  "Aguarde a resposta anterior.",
              }
            );
          }

          if (sessao.risco) {
            return enviarJson(
              res,

              403,

              {
                erro:
                  "Em situação de risco, o resumo automático está indisponível.",
              }
            );
          }

          if (
            !sessao.historico.some(
              mensagem =>
                mensagem.papel === "paciente"
            )
          ) {
            return enviarJson(
              res,

              400,

              {
                erro:
                  "Compartilhe ao menos um relato fictício antes de finalizar.",
              }
            );
          }

          sessao.ocupado = true;

          try {
            const conhecimentos =
              conhecimentosUsados(
                sessao
              );

            const resumo =
              await gerarResumo({
                historico:
                  sessao.historico,

                conhecimentos,

                model: MODELO,

                ollamaUrl: OLLAMA_URL,

                demo: MODO === "demo",
              });

            const resultado = {
              ...resumo,

              aviso: AVISO,

              avisoTeste:
                AVISO_TESTE,

              fontes:
                fontesDisponibilizadas(
                  conhecimentos
                ).map(
                  fonte => ({
                    ...fonte,

                    observacao:
                      "Referência catalogada; não significa que o texto integral tenha sido consultado.",
                  })
                ),

              status:
                "prototipo_sem_validacao_clinica",

              modo: MODO,
            };

            sessoes.delete(
              dados.sessaoId
            );

            return enviarJson(
              res,

              200,

              resultado
            );

          } finally {
            sessao.ocupado = false;
          }
        }

        // =============================================
        // ROTA NÃO ENCONTRADA
        // =============================================

        return enviarJson(
          res,

          404,

          {
            erro:
              "Rota não encontrada.",
          }
        );

      } catch (erro) {

        // =============================================
        // TRATAMENTO CENTRAL DE ERROS
        //
        // Não registrar tokens, credenciais,
        // informações pessoais ou relatos.
        // =============================================

        const status =
          Number.isInteger(erro?.status) &&

          erro.status >= 400 &&

          erro.status <= 599

            ? erro.status

            : 502;

        return enviarJson(
          res,

          status,

          {
            erro:
              status < 500 ||

              status === 503 ||

              !EM_NUVEM

                ? (
                    erro?.message ||

                    "Falha ao processar a solicitação."
                  )

                : "Não foi possível concluir a operação.",
          },

          erro?.retryAfter
        );
      }
    }
  );
}

// =====================================================
// INICIAR SERVIDOR
//
// Ambiente local:
// 127.0.0.1:8787
//
// Cloud Run:
// 0.0.0.0:PORT
// =====================================================

if (
  process.argv[1] &&

  fileURLToPath(import.meta.url) ===
    resolve(process.argv[1])
) {
  criarServidor().listen(
    PORTA,

    HOST,

    () => {
      console.log(
        `Elora backend: http://${HOST}:${PORTA} | ambiente ${EM_NUVEM ? "cloud" : "local"}`
      );

      if (
        !EM_NUVEM &&

        MODO === "ollama"
      ) {
        console.log(
          `Modelo local: ${MODELO}`
        );
      }

      console.log(
        "Use somente relatos fictícios. Encerre com Ctrl+C."
      );
    }
  );
}