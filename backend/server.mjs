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
  initializeApp,
  getApps,
  applicationDefault,
} from "firebase-admin/app";

import {
  getAuth,
} from "firebase-admin/auth";

import {
  getFirestore,
} from "firebase-admin/firestore";

import {
  processarFeedback,
} from "./feedback.mjs";

import {
  processarProfissional,
} from "./profissional.mjs";

import {
  processarAdmin,
} from "./admin.mjs";

import {
  criarControleRequisicoes,
} from "./limitesRequisicoes.mjs";

import {
  processarTriagem,
} from "./triagemPersistente.mjs";

import {
  AVISO_TESTE,
} from "./seguranca.mjs";

// =====================================================
// ELORA — BACKEND
// BETA 0.4
//
// Ambiente local e Google Cloud Run.
// Triagem autenticada e persistente.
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

// Sessões em andamento ficam em memória.
// Triagens concluídas são salvas no Firestore.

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

function obterAppFirebase() {
  return (
    getApps().find(
      item =>
        item.name === "elora-feedback"
    ) ||

    initializeApp(
      {
        credential:
          applicationDefault(),

        projectId:
          process.env.FIREBASE_PROJECT_ID,
      },

      "elora-feedback"
    )
  );
}

function obterAuth() {
  return getAuth(
    obterAppFirebase()
  );
}

function obterFirestore() {
  return getFirestore(
    obterAppFirebase()
  );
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

        {
          status: 413,
        }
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
      new Error(
        "JSON inválido."
      ),

      {
        status: 400,
      }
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
// Não interfere nas rotas profissionais e feedback.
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

              persistenciaTriagem:
                !EM_NUVEM,

              autenticacaoObrigatoria:
                true,

              limiteGeracaoMs:
                7500,

              aviso:
                AVISO_TESTE,
            }
          );
        }

        // =============================================
        // CENTRAL DE FEEDBACK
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
        // API ADMINISTRATIVA
        //
        // Exige permissão `admin` no token.
        // =============================================

        if (
          req.url?.startsWith(
            "/api/admin/"
          )
        ) {
          return await controle.executar(
            req,

            res,

            processarAdmin
          );
        }

        // =============================================
        // API PROFISSIONAL
        //
        // Catálogo
        // Agendamentos
        // Acompanhamentos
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
        // VALIDAR ROTAS DA TRIAGEM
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
        // PROTEÇÃO TEMPORÁRIA NA NUVEM
        //
        // A triagem permanece experimental e local.
        // =============================================

       if (
  EM_NUVEM &&
  req.url !== "/api/triagem/historico"
) {
          return enviarJson(
            res,

            503,

            {
              erro:
                "Triagem temporariamente indisponível no ambiente online.",
            }
          );
        }

        // =============================================
        // VALIDAR MÉTODO HTTP
        // =============================================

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

        // =============================================
        // CONTROLE DE REQUISIÇÕES LOCAIS
        // =============================================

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

        // =============================================
        // VALIDAR ROTA ESPECÍFICA
        // =============================================

        const rotasTriagem = [
          "/api/triagem/iniciar",
          "/api/triagem/mensagem",
          "/api/triagem/finalizar",
          "/api/triagem/encerrar",
          "/api/triagem/historico",
        ];

        if (
          !rotasTriagem.includes(
            req.url
          )
        ) {
          return enviarJson(
            res,

            404,

            {
              erro:
                "Rota de triagem não encontrada.",
            }
          );
        }

        // =============================================
        // LEITURA DOS DADOS
        // =============================================

        const dados =
          await lerJson(req);

        // =============================================
        // PROCESSADOR DA TRIAGEM BETA 0.4
        //
        // Autenticação do paciente.
        // Controle de propriedade das sessões.
        // Motor de IA.
        // Persistência no Firestore.
        // Consulta do histórico.
        // =============================================

        const resultado =
          await processarTriagem({
            req,

            dados,

            auth:
              obterAuth(),

            db:
              obterFirestore(),

            sessoes,

            modo:
              MODO,

            modelo:
              MODELO,

            ollamaUrl:
              OLLAMA_URL,
          });

        return enviarJson(
          res,

          200,

          resultado
        );

      } catch (erro) {

        // =============================================
        // TRATAMENTO CENTRAL DE ERROS
        //
        // Não expor tokens, credenciais,
        // informações pessoais ou relatos.
        // =============================================

        const status =
          Number.isInteger(erro?.status) &&

          erro.status >= 400 &&

          erro.status <= 599

            ? erro.status

            : 502;

        if (status >= 500) {
          console.error(
            `[elora-backend] Falha interna: status=${status}`
          );
        }

        return enviarJson(
          res,

          status,

          {
            erro:
              status < 500 ||

              status === 503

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
  const servidor =
    criarServidor();

  servidor.listen(
    PORTA,

    HOST,

    () => {
      console.log(
        "=========================================="
      );

      console.log(
        "ELORA — BACKEND BETA 0.4"
      );

      console.log(
        `Servidor: http://${HOST}:${PORTA}`
      );

      console.log(
        `Ambiente: ${EM_NUVEM ? "cloud" : "local"}`
      );

      console.log(
        `Triagem: ${EM_NUVEM ? "desabilitada" : "habilitada"}`
      );

      if (!EM_NUVEM) {
        console.log(
          `Modo de IA: ${MODO}`
        );

        if (MODO === "ollama") {
          console.log(
            `Modelo local: ${MODELO}`
          );

          console.log(
            "Limite de geração: 7500 ms"
          );
        }

        console.log(
          "Persistência: Firebase Firestore"
        );

        console.log(
          "Autenticação de pacientes: obrigatória"
        );

        console.log(
          "Use somente relatos fictícios."
        );
      }

      console.log(
        "=========================================="
      );
    }
  );

  // Remove sessões expiradas mesmo quando
  // não houver novas requisições.

  const limpeza = setInterval(
    limparExpirados,
    60000
  );

  limpeza.unref();

  servidor.on("close", () => {
    clearInterval(limpeza);
  });
}