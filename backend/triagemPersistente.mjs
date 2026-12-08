import { randomUUID } from "node:crypto";

import {
  MAX_RESPOSTAS,
  perguntasRespondidas,
  gerarPergunta,
  gerarResumo,
} from "./ia.mjs";

import {
  AVISO,
  AVISO_TESTE,
  sinalDeRisco,
  ORIENTACAO_CRITICA,
} from "./seguranca.mjs";

import {
  buscarConhecimento,
} from "./biblioteca/busca.mjs";

// =====================================================
// ELORA — TRIAGEM PERSISTENTE
// BETA 0.4
// =====================================================

const ABERTURA =
  "Olá! Sou a Elora, assistente virtual de triagem. " +
  "O que traz você até aqui hoje?";

const LIMITE_HISTORICO = 100;

function falha(status, mensagem) {
  return Object.assign(
    new Error(mensagem),
    { status }
  );
}

// =====================================================
// AUTENTICAR PACIENTE
// =====================================================

async function autenticarPaciente(
  req,
  auth,
  db
) {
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
      "Sessão inválida ou expirada."
    );
  }

  if (!conta.email_verified) {
    throw falha(
      403,
      "Confirme seu e-mail."
    );
  }

  const perfil = await db
    .collection("usuarios")
    .doc(conta.uid)
    .get();

  if (
    !perfil.exists ||
    perfil.data().tipo !== "paciente" ||
    perfil.data().ativo === false
  ) {
    throw falha(
      403,
      "Acesso restrito aos pacientes autorizados."
    );
  }

  return conta.uid;
}

// =====================================================
// REFERÊNCIAS DO FIRESTORE
// =====================================================

function colecaoTriagens(db, uid) {
  return db
    .collection("triagens")
    .doc(uid)
    .collection("registros");
}

// =====================================================
// VALIDAR IDENTIFICADOR
// =====================================================

function idValido(id) {
  return (
    typeof id === "string" &&

    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
      .test(id)
  );
}

// =====================================================
// CONSULTAR SESSÃO DO PRÓPRIO PACIENTE
// =====================================================

function obterSessao(
  sessoes,
  uid,
  sessaoId
) {
  if (!idValido(sessaoId)) {
    throw falha(
      404,
      "Sessão não encontrada."
    );
  }

  const sessao = sessoes.get(sessaoId);

  if (
    !sessao ||
    sessao.pacienteUid !== uid
  ) {
    throw falha(
      404,
      "Sessão encerrada ou indisponível."
    );
  }

  if (sessao.ocupado) {
    throw falha(
      409,
      "Existe uma operação em andamento."
    );
  }

  sessao.atualizadaEm = Date.now();

  return sessao;
}

// =====================================================
// DADOS VISÍVEIS AO PACIENTE
//
// Não retorna o documento integral.
// =====================================================

function registroPublico(dados) {
  const resumo = dados.resumo || {};

  return {
    id: dados.id,

    pacienteUid: dados.pacienteUid,

    criadoEm: dados.criadoEm,

    status: dados.status,

    totalRelatos: dados.totalRelatos,

    resumo: {
      sintese: resumo.sintese || "",

      contexto: resumo.contexto || "",

      manifestacoes:
        Array.isArray(resumo.manifestacoes)
          ? resumo.manifestacoes
          : [],

      lacunas:
        Array.isArray(resumo.lacunas)
          ? resumo.lacunas
          : [],

      aviso: AVISO,

      avisoTeste: AVISO_TESTE,
    },
  };
}

// =====================================================
// BUSCAR HISTÓRICO
// =====================================================

async function consultarHistorico(db, uid) {
  const documentos = await colecaoTriagens(
    db,
    uid
  )
    .orderBy("criadoEm", "desc")
    .limit(LIMITE_HISTORICO)
    .get();

  return {
    registros: documentos.docs
      .map(documento => documento.data())

      .filter(
        registro =>
          registro.pacienteUid === uid &&
          registro.status === "concluida"
      )

      .map(registroPublico),
  };
}

// =====================================================
// PROCESSAR API DE TRIAGEM
// =====================================================

export async function processarTriagem({
  req,
  dados,
  auth,
  db,
  sessoes,
  modo,
  modelo,
  ollamaUrl,
}) {
  const inicioRequisicao = Date.now();

  const uid = await autenticarPaciente(
    req,
    auth,
    db
  );

  const rota = req.url;

  // ===================================================
  // HISTÓRICO
  // ===================================================

  if (rota === "/api/triagem/historico") {
    return consultarHistorico(
      db,
      uid
    );
  }

  // ===================================================
  // INICIAR
  // ===================================================

  if (rota === "/api/triagem/iniciar") {
    if (dados.dadosFicticios !== true) {
      throw falha(
        400,
        "Confirme o uso exclusivo de relatos fictícios."
      );
    }

    // Evita acumular sessões do mesmo paciente.

    for (const [id, sessao] of sessoes) {
      if (sessao.pacienteUid !== uid) {
        continue;
      }

      if (sessao.ocupado) {
        throw falha(
          409,
          "Já existe uma triagem sendo processada."
        );
      }

      sessoes.delete(id);
    }

    const id = randomUUID();

    sessoes.set(id, {
      pacienteUid: uid,

      historico: [
        {
          papel: "elora",
          texto: ABERTURA,
        },
      ],

      criadoEm: new Date().toISOString(),

      atualizadaEm: Date.now(),

      ocupado: false,

      risco: false,

      origens: [],
    });

    return {
      sessaoId: id,

      mensagem: ABERTURA,

      numeroRespostas: 0,

      limite: MAX_RESPOSTAS,

      modo,

      aviso: AVISO_TESTE,
    };
  }

  // ===================================================
  // VALIDAR ROTAS
  // ===================================================

  if (
    ![
      "/api/triagem/mensagem",
      "/api/triagem/finalizar",
      "/api/triagem/encerrar",
    ].includes(rota)
  ) {
    throw falha(
      404,
      "Rota não encontrada."
    );
  }

  const sessaoId = dados.sessaoId;

  if (!idValido(sessaoId)) {
    throw falha(
      404,
      "Sessão não encontrada."
    );
  }

  // ===================================================
  // FINALIZAÇÃO JÁ REGISTRADA
  //
  // Permite recuperar um resultado salvo caso
  // a resposta anterior tenha falhado na rede.
  // ===================================================

  if (
    rota === "/api/triagem/finalizar" &&
    !sessoes.has(sessaoId)
  ) {
    const documento = await colecaoTriagens(
      db,
      uid
    )
      .doc(sessaoId)
      .get();

    if (
      documento.exists &&
      documento.data().pacienteUid === uid
    ) {
      const registro = registroPublico(
        documento.data()
      );

      return {
        ...registro.resumo,
        registro,
      };
    }
  }

  const sessao = obterSessao(
    sessoes,
    uid,
    sessaoId
  );

  // ===================================================
  // ENCERRAR SEM CONCLUIR
  // ===================================================

  if (
    rota === "/api/triagem/encerrar"
  ) {
    sessoes.delete(sessaoId);

    return {
      encerrada: true,
    };
  }

  // ===================================================
  // MENSAGEM
  // ===================================================

  if (
    rota === "/api/triagem/mensagem"
  ) {
    if (sessao.risco) {
      return {
        tipo: "risco",

        mensagem:
          ORIENTACAO_CRITICA,
      };
    }

    if (
      typeof dados.texto !== "string" ||

      dados.texto.trim().length < 2 ||

      dados.texto.length > 1800
    ) {
      throw falha(
        400,
        "Escreva uma mensagem entre 2 e 1800 caracteres."
      );
    }

    if (
      perguntasRespondidas(
        sessao.historico
      ) >= MAX_RESPOSTAS
    ) {
      throw falha(
        400,
        "Finalize a triagem para gerar o resumo."
      );
    }

    sessao.ocupado = true;

    try {
      const texto = dados.texto.trim();

      const historico = [
        ...sessao.historico,

        {
          papel: "paciente",
          texto,
        },
      ];

      // SEGURANÇA ANTES DO MODELO

      if (sinalDeRisco(texto)) {
        sessao.risco = true;

        return {
          tipo: "risco",

          mensagem:
            ORIENTACAO_CRITICA,
        };
      }

      const contexto = historico
        .filter(
          item =>
            item.papel === "paciente"
        )

        .slice(-3)

        .map(item => item.texto)

        .join(" ");

      const conhecimentos =
        buscarConhecimento(
          contexto,
          2
        ).filter(Boolean);

      // Reserva parte do tempo total para
      // autenticação e processamento.

      const tempoDisponivel = Math.max(
        0,

        Math.min(
          7500,

          9000 -
            (Date.now() - inicioRequisicao)
        )
      );

      const resultado =
        await gerarPergunta({
          historico,

          conhecimentos,

          model: modelo,

          ollamaUrl,

          demo: modo === "demo",

          tempoMaximo:
            tempoDisponivel,
        });

      if (
        resultado.risco === "possivel"
      ) {
        sessao.risco = true;

        return {
          tipo: "risco",

          mensagem:
            ORIENTACAO_CRITICA,
        };
      }

      sessao.historico = [
        ...historico,

        {
          papel: "elora",

          texto: resultado.mensagem,
        },
      ];

      sessao.origens.push(
        resultado.origem
      );

      return {
        tipo: "pergunta",

        mensagem:
          resultado.mensagem,

        numeroRespostas:
          perguntasRespondidas(
            sessao.historico
          ),

        limite: MAX_RESPOSTAS,

        origem: resultado.origem,

        tempoMs:
          Date.now() - inicioRequisicao,
      };

    } finally {
      sessao.ocupado = false;

      sessao.atualizadaEm =
        Date.now();
    }
  }

  // ===================================================
  // FINALIZAR E SALVAR NO FIRESTORE
  // ===================================================

  if (
    rota === "/api/triagem/finalizar"
  ) {
    if (sessao.risco) {
      throw falha(
        403,
        "O resumo automático está indisponível nesta situação."
      );
    }

    const total = perguntasRespondidas(
      sessao.historico
    );

    if (total < 1) {
      throw falha(
        400,
        "Compartilhe pelo menos um relato."
      );
    }

    sessao.ocupado = true;

    try {
      const referencia =
        colecaoTriagens(db, uid)
          .doc(sessaoId);

      // Verifica uma eventual gravação anterior.

      const existente =
        await referencia.get();

      if (existente.exists) {
        const registro =
          registroPublico(
            existente.data()
          );

        sessoes.delete(sessaoId);

        return {
          ...registro.resumo,
          registro,
        };
      }

      const conhecimentos =
        buscarConhecimento(
          sessao.historico
            .filter(
              item =>
                item.papel === "paciente"
            )
            .map(item => item.texto)
            .join(" ")
        ).filter(Boolean);

      const resumo = await gerarResumo({
        historico:
          sessao.historico,

        conhecimentos,

        model: modelo,

        ollamaUrl,

        demo: modo === "demo",
      });

      const registro = {
        id: sessaoId,

        pacienteUid: uid,

        criadoEm:
          sessao.criadoEm,

        finalizadoEm:
          new Date().toISOString(),

        status: "concluida",

        totalRelatos: total,

        dadosFicticios: true,

        historico:
          sessao.historico,

        resumo: {
          ...resumo,

          aviso: AVISO,

          avisoTeste: AVISO_TESTE,
        },

        metadados: {
          versao: "0.4-beta",

          modo,

          modelo:
            modo === "ollama"
              ? modelo
              : null,

          metodologia: [
            "Alfred Benjamin — A Entrevista de Ajuda",
            "Carl Rogers — Tornar-se Pessoa",
          ],

          conhecimentosRecuperados:
            conhecimentos.map(
              item => item.id
            ),

          origensRespostas:
            sessao.origens,

          validacaoClinica: false,
        },
      };

      // Cada sessão tem um identificador próprio.
      // create impede sobrescrever outra triagem.

      await referencia.create(registro);

      sessoes.delete(sessaoId);

      const resultado =
        registroPublico(registro);

      return {
        ...resultado.resumo,
        registro: resultado,
      };

    } finally {
      sessao.ocupado = false;

      sessao.atualizadaEm =
        Date.now();
    }
  }

  throw falha(
    404,
    "Rota não encontrada."
  );
}