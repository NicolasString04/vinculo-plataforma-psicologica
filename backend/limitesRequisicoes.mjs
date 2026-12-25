/**
 * ELORA BETA 0.1
 * Controle de requisições por UID.
 */

const MINUTO = 60_000;
const HORA = 60 * MINUTO;

const MAX_REGISTROS = 20_000;

// =====================================================
// LIMITES POR FUNCIONALIDADE
// =====================================================

const ROTAS = new Map([
  [
    "/api/profissional/catalogo",
    ["GET", "catalogo", 12, MINUTO],
  ],

  [
    "/api/profissional/plantao/estado",
    ["POST", "estado", 30, MINUTO],
  ],

  [
    "/api/profissional/plantao",
    ["POST", "presenca", 12, MINUTO],
  ],

  [
    "/api/profissional/agenda/horarios",
    ["POST", "horarios", 15, MINUTO],
  ],

  [
    "/api/profissional/avaliacoes",
    ["GET", "avaliacoes", 12, MINUTO],
  ],

  [
    "/api/feedback",
    ["POST", "feedback", 10, HORA],
  ],

  // Painel administrativo.

  [
    "/api/admin/resumo",
    ["GET", "admin", 30, MINUTO],
  ],

  [
    "/api/admin/psicologos",
    ["GET", "admin", 30, MINUTO],
  ],

  [
    "/api/admin/psicologos/status",
    ["POST", "admin", 20, MINUTO],
  ],

  [
    "/api/admin/pacientes",
    ["GET", "admin", 30, MINUTO],
  ],

  [
    "/api/admin/pacientes/status",
    ["POST", "admin", 20, MINUTO],
  ],

  [
    "/api/admin/reportes",
    ["GET", "admin", 30, MINUTO],
  ],

  [
    "/api/admin/reportes/status",
    ["POST", "admin", 30, MINUTO],
  ],

  [
    "/api/admin/atendimentos",
    ["GET", "admin", 30, MINUTO],
  ],

  [
    "/api/admin/admins",
    ["GET", "admin", 20, MINUTO],
  ],

  [
    "/api/admin/admins/alterar",
    ["POST", "admin", 10, MINUTO],
  ],
]);

// Acompanhamento psicologico — BETA 0.3.

for (const acao of [
  "solicitar",
  "aceitar",
  "recusar",
  "cancelar",
  "encerrar",
]) {
  ROTAS.set(
    `/api/profissional/acompanhamento/${acao}`,

    ["POST", "acompanhamento", 12, MINUTO]
  );
}

// Operações que modificam atendimentos.

for (
  const acao of [
    "solicitar",
    "aceitar",
    "recusar",
    "cancelar",
  ]
) {
  for (const grupo of ["agenda", "plantao"]) {
    ROTAS.set(
      `/api/profissional/${grupo}/${acao}`,

      ["POST", "operacoes", 12, MINUTO]
    );
  }
}

// =====================================================
// TRATAMENTO DE ERROS
// =====================================================

function falha(
  status,
  mensagem,
  retryAfter = null
) {
  return Object.assign(
    new Error(mensagem),
    {
      status,
      retryAfter,
    }
  );
}

const ERROS_TOKEN = new Set([
  "auth/argument-error",
  "auth/invalid-argument",
  "auth/invalid-id-token",
  "auth/id-token-expired",
  "auth/id-token-revoked",
  "auth/user-disabled",
  "auth/user-not-found",
]);

// =====================================================
// CONTROLADOR DE REQUISIÇÕES
// =====================================================

export function criarControleRequisicoes({
  verificarToken,
  agora = Date.now,
}) {
  const registros = new Map();

  let ultimaLimpeza = 0;

  let feedbacksAtivos = 0;

  // ===================================================
  // CONSUMIR LIMITE
  // ===================================================

  function consumir(
    chave,
    maximo,
    periodo
  ) {
    const instante = agora();

    // Limpeza periódica dos registros expirados.

    if (
      instante - ultimaLimpeza >= MINUTO ||

      registros.size >= MAX_REGISTROS
    ) {
      for (
        const [id, item] of registros
      ) {
        if (item.expiraEm <= instante) {
          registros.delete(id);
        }
      }

      ultimaLimpeza = instante;
    }

    let item = registros.get(chave);

    if (
      !item ||
      item.expiraEm <= instante
    ) {
      if (
        !item &&
        registros.size >= MAX_REGISTROS
      ) {
        throw falha(
          429,
          "Servidor ocupado. Tente novamente.",
          60
        );
      }

      item = {
        total: 0,

        expiraEm: instante + periodo,
      };

      registros.set(chave, item);
    }

    if (item.total >= maximo) {
      throw falha(
        429,

        "Muitas solicitações. Aguarde um momento.",

        Math.max(
          1,

          Math.ceil(
            (item.expiraEm - instante) / 1000
          )
        )
      );
    }

    item.total += 1;
  }

  // ===================================================
  // AUTENTICAR E VALIDAR REQUISIÇÃO
  // ===================================================

  async function autorizar(req) {
    const rota = ROTAS.get(req.url);

    if (!rota) {
      throw falha(
        404,
        "Rota não encontrada."
      );
    }

    const [
      metodo,
      grupo,
      maximo,
      periodo,
    ] = rota;

    if (req.method !== metodo) {
      throw falha(
        405,
        "Método não permitido."
      );
    }

    // Recuperar o token do Firebase.

    const cabecalho =
      req.headers.authorization;

    const token =
      typeof cabecalho === "string" &&
      cabecalho.length <= 8192

        ? /^Bearer (\S+)$/.exec(
            cabecalho
          )?.[1]

        : null;

    if (!token) {
      throw falha(
        401,
        "Faça login novamente."
      );
    }

    // =================================================
    // PROTEÇÃO GERAL POR INSTÂNCIA
    //
    // Evita verificações ilimitadas de tokens.
    // Não depende do IP do proxy do Cloud Run.
    // =================================================

    consumir(
      "global:autenticacao",

      1200,

      MINUTO
    );

    let conta;

    try {
      conta = await verificarToken(token);

    } catch (erro) {
      if (ERROS_TOKEN.has(erro?.code)) {
        throw falha(
          401,
          "Sessão inválida."
        );
      }

      throw falha(
        503,
        "Não foi possível verificar a sessão. Tente novamente."
      );
    }

    // Nunca utilizar um UID informado pelo frontend.
    // Utilizar exclusivamente o UID do token validado.

    if (
      typeof conta?.uid !== "string" ||
      !conta.uid
    ) {
      throw falha(
        401,
        "Sessão inválida."
      );
    }

    if (conta.email_verified !== true) {
      throw falha(
        403,
        "Confirme seu e-mail."
      );
    }

    // =================================================
    // LIMITE TOTAL DO USUÁRIO
    // =================================================

    consumir(
      `uid:${conta.uid}:total`,

      80,

      MINUTO
    );

    // =================================================
    // LIMITE ESPECÍFICO DA FUNCIONALIDADE
    // =================================================

    consumir(
      `uid:${conta.uid}:${grupo}`,

      maximo,

      periodo
    );
  }

  // ===================================================
  // EXECUTAR SERVIÇO AUTORIZADO
  // ===================================================

  async function executar(
    req,
    res,
    handler
  ) {
    await autorizar(req);

    if (req.url !== "/api/feedback") {
      return await handler(req, res);
    }

    // =================================================
    // PROTEÇÃO DE MEMÓRIA
    //
    // Limita envios simultâneos de feedback,
    // considerando o processamento de anexos.
    // =================================================

    if (feedbacksAtivos >= 2) {
      throw falha(
        429,

        "Serviço de feedback ocupado. Tente novamente.",

        10
      );
    }

    feedbacksAtivos += 1;

    try {
      return await handler(req, res);

    } finally {
      feedbacksAtivos -= 1;
    }
  }

  return {
    executar,
  };
}