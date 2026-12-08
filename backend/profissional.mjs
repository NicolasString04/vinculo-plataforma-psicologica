import {
  initializeApp,
  getApps,
  applicationDefault,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";

import {
  getFirestore,
  Timestamp,
  FieldValue,
} from "firebase-admin/firestore";

import {
  processarAgenda,
} from "./agendaDisponibilidade.mjs";

import {
  processarAcompanhamento,
} from "./acompanhamentos.mjs";

import {
  processarPlantaoBeta,
} from "./plantaoBeta.mjs";

// =====================================================
// ELORA — API PROFISSIONAL
// BETA 0.1
// =====================================================

const TTL = 90_000;

function falha(status, mensagem) {
  return Object.assign(
    new Error(mensagem),
    { status }
  );
}

// =====================================================
// FIREBASE ADMIN
// =====================================================

function admin() {
  const app =
    getApps().find(
      a => a.name === "elora-feedback"
    ) ||

    initializeApp(
      {
        credential: applicationDefault(),

        projectId:
          process.env.FIREBASE_PROJECT_ID,
      },

      "elora-feedback"
    );

  return {
    auth: getAuth(app),

    db: getFirestore(app),
  };
}

// =====================================================
// AUTENTICAÇÃO EXCLUSIVA DO PSICÓLOGO
// =====================================================

async function autenticar(req, auth, db) {
  const token = /^Bearer (\S+)$/.exec(
    req.headers.authorization || ""
  )?.[1];

  if (!token) {
    throw falha(
      401,
      "Faça login novamente."
    );
  }

  let conta;

  try {
    conta = await auth.verifyIdToken(
      token,
      true
    );

  } catch {
    throw falha(
      401,
      "Sessão inválida."
    );
  }

  if (!conta.email_verified) {
    throw falha(
      403,
      "Confirme seu e-mail."
    );
  }

  const [
    usuario,
    perfil,
  ] = await Promise.all([
    db.doc(
      `usuarios/${conta.uid}`
    ).get(),

    db.doc(
      `psicologos/${conta.uid}`
    ).get(),
  ]);

  if (
    usuario.data()?.tipo !== "psicologo" ||

    perfil.data()?.contaTeste !== true ||

    perfil.data()?.ativo === false
  ) {
    throw falha(
      403,
      "Profissional não autorizado na BETA."
    );
  }

  return conta.uid;
}

// =====================================================
// LEITURA DO CORPO DA REQUISIÇÃO
// =====================================================

async function lerCorpo(req) {
  let texto = "";

  for await (const parte of req) {
    texto += parte.toString("utf8");

    if (
      Buffer.byteLength(texto, "utf8") >
      2048
    ) {
      throw falha(
        413,
        "Requisição muito grande."
      );
    }
  }

  try {
    const dados = JSON.parse(texto);

    if (
      !dados ||
      typeof dados !== "object" ||
      Array.isArray(dados)
    ) {
      throw new Error();
    }

    return dados;

  } catch {
    throw falha(
      400,
      "JSON inválido."
    );
  }
}

// =====================================================
// AVALIAÇÕES REAIS
// =====================================================

async function avaliar(db, uid) {
  const snapshot = await db
    .collection("avaliacoesPaciente")
    .where(
      "psicologoUid",
      "==",
      uid
    )
    .select("notaGeral")
    .get();

  const notas = snapshot.docs
    .map(d => d.data().notaGeral)
    .filter(
      nota =>
        Number.isInteger(nota) &&
        nota >= 1 &&
        nota <= 5
    );

  const quantidade =
    notas.length;

  const media = quantidade

    ? notas.reduce(
        (soma, nota) => soma + nota,
        0
      ) / quantidade

    : null;

  return {
    quantidade,
    media,
  };
}

// =====================================================
// CONTROLE DE PRESENÇA DO PLANTÃO
// =====================================================

async function plantao(db, uid, dados) {
  const {
    acao,
    sessao,
  } = dados || {};

  if (
    ![
      "ativar",
      "renovar",
      "desativar",
    ].includes(acao) ||

    typeof sessao !== "string" ||

    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      sessao
    )
  ) {
    throw falha(
      400,
      "Operação de plantão inválida."
    );
  }

  const ref = db.doc(
    `plantoes/${uid}`
  );

  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);

    const anterior = snap.data();

    const agora = Date.now();

    const valido =
      anterior?.ativo === true &&
      anterior.expiraEm?.toMillis?.() >
        agora;

    // Impedir sessões duplicadas.

    if (
      acao === "ativar" &&
      valido &&
      anterior.sessao !== sessao
    ) {
      throw falha(
        409,
        "Plantão ativo em outra aba ou dispositivo."
      );
    }

    // Renovar somente a sessão responsável.

    if (
      acao === "renovar" &&
      (
        !valido ||
        anterior.sessao !== sessao
      )
    ) {
      throw falha(
        409,
        "Plantão expirado. Ative novamente."
      );
    }

    // Uma sessão antiga não pode
    // desativar a sessão atual.

    if (
      acao === "desativar" &&
      anterior?.sessao !== sessao
    ) {
      return {
        ativo: false,
      };
    }

    const ativo =
      acao !== "desativar";

    tx.set(ref, {
      psicologoUid: uid,

      sessao,

      ativo,

      atualizadoEm:
        FieldValue.serverTimestamp(),

      expiraEm:
        Timestamp.fromMillis(
          ativo
            ? agora + TTL
            : agora
        ),
    });

    return {
      ativo,

      expiraEm:
        ativo
          ? agora + TTL
          : null,
    };
  });
}

// =====================================================
// API PRINCIPAL
// =====================================================

export async function processarProfissional(
  req,
  res
) {
  function responder(status, dados) {
    res.writeHead(status, {
      "Content-Type":
        "application/json; charset=utf-8",

      "Cache-Control":
        "no-store",

      "X-Content-Type-Options":
        "nosniff",
    });

    res.end(JSON.stringify(dados));
  }

  try {
    const {
      auth,
      db,
    } = admin();

    const rota = req.url || "";

    // =================================================
    // ACOMPANHAMENTO PSICOLOGICO — BETA 0.3
    // =================================================

    if (
      rota.startsWith(
        "/api/profissional/acompanhamento/"
      )
    ) {
      return await processarAcompanhamento(
        req,
        res,
        { auth, db }
      );
    }

    // =================================================
    // 1. CATÁLOGO REAL DO PACIENTE
    //
    // IMPORTANTE:
    // Deve ser encaminhado ANTES da autenticação
    // exclusiva do psicólogo.
    // =================================================

    if (
      rota === "/api/profissional/catalogo"
    ) {
      return await processarPlantaoBeta(
        req,
        res,
        { auth, db }
      );
    }

    // =================================================
    // 2. SOLICITAÇÕES ESPONTÂNEAS
    //
    // Possui autenticação própria para pacientes
    // e psicólogos.
    // =================================================

    if (
      rota.startsWith(
        "/api/profissional/plantao/"
      )
    ) {
      return await processarPlantaoBeta(
        req,
        res,
        { auth, db }
      );
    }

    // =================================================
    // 3. AGENDAMENTOS DINÂMICOS
    //
    // Também possui autenticação própria.
    // =================================================

    if (
      rota.startsWith(
        "/api/profissional/agenda/"
      )
    ) {
      return await processarAgenda(
        req,
        res,
        { auth, db }
      );
    }

    // =================================================
    // 4. AVALIAÇÕES DO PROFISSIONAL
    //
    // Somente esta operação exige autenticação
    // exclusiva do psicólogo.
    // =================================================

    if (
      rota === "/api/profissional/avaliacoes" &&
      req.method === "GET"
    ) {
      const uid = await autenticar(
        req,
        auth,
        db
      );

      return responder(
        200,
        await avaliar(db, uid)
      );
    }

    // =================================================
    // 5. ATIVAR, RENOVAR E DESATIVAR PLANTÃO
    //
    // Exclusivo do psicólogo.
    // =================================================

    if (
      rota === "/api/profissional/plantao" &&
      req.method === "POST"
    ) {
      const uid = await autenticar(
        req,
        auth,
        db
      );

      return responder(
        200,

        await plantao(
          db,
          uid,
          await lerCorpo(req)
        )
      );
    }

    // =================================================
    // ROTA NÃO ENCONTRADA
    // =================================================

    return responder(404, {
      erro: "Rota não encontrada.",
    });

  } catch (erro) {
    console.error(
      "[ELORA] API profissional:",

      erro.code ||
      erro.status ||
      "erro interno"
    );

    return responder(
      erro.status || 500,

      {
        erro: erro.status

          ? erro.message

          : "Não foi possível concluir a operação.",
      }
    );
  }
}