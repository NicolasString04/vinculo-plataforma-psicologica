import { FieldValue } from "firebase-admin/firestore";

// =====================================================
// ELORA — ACOMPANHAMENTO PSICOLÓGICO
// BETA 0.3
// =====================================================

const PREFIXO = "/api/profissional/acompanhamento/";

const ACOES = new Set([
  "solicitar",
  "aceitar",
  "recusar",
  "cancelar",
  "encerrar",
]);

// =====================================================
// UTILITÁRIOS
// =====================================================

function falha(status, mensagem) {
  return Object.assign(
    new Error(mensagem),
    { status }
  );
}

function idValido(id) {
  if (
    typeof id !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(id) ||
    /^__.*__$/.test(id)
  ) {
    throw falha(
      400,
      "Identificador inválido."
    );
  }

  return id;
}

function agora() {
  return FieldValue.serverTimestamp();
}

function referenciaAtual(db, pacienteUid) {
  return db.doc(
    `acompanhamentosAtuais/${idValido(pacienteUid)}`
  );
}

function referenciaAcompanhamento(db, id) {
  return db.doc(
    `acompanhamentos/${idValido(id)}`
  );
}

// =====================================================
// AUTENTICAÇÃO
// =====================================================

async function autenticar(req, auth, db) {
  const cabecalho = req.headers.authorization;

  const token =
    typeof cabecalho === "string" &&
    cabecalho.length <= 8192
      ? /^Bearer (\S+)$/.exec(cabecalho)?.[1]
      : null;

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

  if (conta.email_verified !== true) {
    throw falha(
      403,
      "Confirme seu e-mail."
    );
  }

  const usuario = await db
    .doc(`usuarios/${conta.uid}`)
    .get();

  const tipo = usuario.data()?.tipo;

  if (
    !["paciente", "psicologo"].includes(tipo)
  ) {
    throw falha(
      403,
      "Conta não autorizada."
    );
  }

  return {
    uid: idValido(conta.uid),
    tipo,
  };
}

// =====================================================
// VALIDAR PARTICIPANTES
// =====================================================

async function validarParticipantes(
  db,
  tx,
  pacienteUid,
  psicologoUid
) {
  const [
    paciente,
    psicologo,
    perfil,
  ] = await Promise.all([
    tx.get(
      db.doc(`usuarios/${pacienteUid}`)
    ),

    tx.get(
      db.doc(`usuarios/${psicologoUid}`)
    ),

    tx.get(
      db.doc(`psicologos/${psicologoUid}`)
    ),
  ]);

  if (
    !paciente.exists ||
    paciente.data()?.tipo !== "paciente"
  ) {
    throw falha(
      404,
      "Paciente indisponível."
    );
  }

  if (
    !psicologo.exists ||
    psicologo.data()?.tipo !== "psicologo" ||
    !perfil.exists ||
    perfil.data()?.contaTeste !== true ||
    perfil.data()?.ativo === false
  ) {
    throw falha(
      403,
      "Profissional indisponível na BETA."
    );
  }
}

// =====================================================
// VALIDAR RELAÇÃO PROFISSIONAL ANTERIOR
//
// O psicólogo somente pode convidar um paciente
// com quem possui atendimento autorizado.
// =====================================================

async function validarAtendimentoAnterior(
  db,
  tx,
  agendamentoId,
  pacienteUid,
  psicologoUid
) {
  const id = idValido(agendamentoId);

  const snapshot = await tx.get(
    db.doc(`agendamentos/${id}`)
  );

  const atendimento = snapshot.data();

  if (
    !snapshot.exists ||
    atendimento.pacienteUid !== pacienteUid ||
    atendimento.psicologoUid !== psicologoUid ||
    !["confirmado", "concluido"].includes(
      atendimento.status
    )
  ) {
    throw falha(
      403,
      "Atendimento anterior não autoriza esta solicitação."
    );
  }
}

// =====================================================
// VALIDAR AGENDAMENTOS EXCLUSIVOS
//
// Utilizado pelo módulo de agendamentos.
//
// Paciente acompanhado:
// somente agenda com o psicólogo de referência.
//
// Psicólogo:
// somente agenda para paciente acompanhado.
//
// Não utilizado pelo pronto-socorro psicológico.
// =====================================================

export async function validarAgendaAcompanhamento(
  db,
  pacienteUid,
  psicologoUid,
  {
    tx = null,
    exigirAtivo = false,
    acompanhamentoId = null,
  } = {}
) {
  const ref = referenciaAtual(
    db,
    pacienteUid
  );

  const snapshot = tx
    ? await tx.get(ref)
    : await ref.get();

  const registro = snapshot.data();

  const ativo =
    snapshot.exists &&
    registro?.status === "ativo";

  if (!ativo) {
    if (
      exigirAtivo ||
      acompanhamentoId
    ) {
      throw falha(
        403,
        "Não existe acompanhamento ativo entre os participantes."
      );
    }

    return null;
  }

  if (
    registro.psicologoUid !== psicologoUid
  ) {
    throw falha(
      409,
      "O paciente possui acompanhamento ativo com outro profissional."
    );
  }

  const id = idValido(
    registro.acompanhamentoId
  );

  if (
    acompanhamentoId &&
    acompanhamentoId !== id
  ) {
    throw falha(
      409,
      "O acompanhamento foi alterado."
    );
  }

  return id;
}

// =====================================================
// CONFERIR AGENDAMENTOS ANTERIORES
//
// Não estabelecer um vínculo incompatível com
// atendimentos futuros já solicitados ou confirmados.
// =====================================================

async function validarAgendaAnterior(
  db,
  tx,
  pacienteUid,
  psicologoUid
) {
  const consulta = db
    .collection("agendamentos")
    .where(
      "pacienteUid",
      "==",
      pacienteUid
    );

  const snapshot = await tx.get(
    consulta
  );

  const momento = Date.now();

  const conflito = snapshot.docs.some(
    documento => {
      const atendimento = documento.data();

      if (
        atendimento.psicologoUid ===
          psicologoUid ||

        atendimento.tipoAtendimento ===
          "espontaneo" ||

        !["solicitado", "confirmado"].includes(
          atendimento.status
        )
      ) {
        return false;
      }

      const inicio =
        atendimento.inicioEm?.toMillis?.();

      if (!Number.isFinite(inicio)) {
        // Falha segura para registros antigos
        // sem horário confiável.
        return true;
      }

      const duracao =
        Number.isFinite(atendimento.duracao)
          ? atendimento.duracao
          : 60;

      const fim =
        inicio + duracao * 60_000;

      return fim > momento;
    }
  );

  if (conflito) {
    throw falha(
      409,
      "Existem atendimentos pendentes ou confirmados com outro profissional. Resolva esses agendamentos antes de iniciar o acompanhamento."
    );
  }
}

// =====================================================
// SOLICITAR ACOMPANHAMENTO
// =====================================================

async function solicitar(
  db,
  conta,
  dados
) {
  const pacienteUid =
    conta.tipo === "paciente"
      ? conta.uid
      : idValido(dados.pacienteUid);

  const psicologoUid =
    conta.tipo === "psicologo"
      ? conta.uid
      : idValido(dados.psicologoUid);

  if (pacienteUid === psicologoUid) {
    throw falha(
      400,
      "Participantes inválidos."
    );
  }

  const ref = db
    .collection("acompanhamentos")
    .doc();

  const atualRef = referenciaAtual(
    db,
    pacienteUid
  );

  return db.runTransaction(
    async tx => {
      const atual = await tx.get(
        atualRef
      );

      // Um único registro atual por paciente.
      // Impede solicitações e vínculos duplicados.

      if (atual.exists) {
        const status = atual.data()?.status;

        if (status === "ativo") {
          throw falha(
            409,
            "O paciente já possui acompanhamento ativo."
          );
        }

        if (status === "pendente") {
          throw falha(
            409,
            "O paciente já possui uma solicitação de acompanhamento pendente."
          );
        }

        throw falha(
          409,
          "O estado do acompanhamento precisa ser revisado."
        );
      }

      await validarParticipantes(
        db,
        tx,
        pacienteUid,
        psicologoUid
      );

      if (conta.tipo === "psicologo") {
        await validarAtendimentoAnterior(
          db,
          tx,
          dados.agendamentoId,
          pacienteUid,
          psicologoUid
        );
      }

      const destinatarioUid =
        conta.tipo === "paciente"
          ? psicologoUid
          : pacienteUid;

      const destinatarioTipo =
        conta.tipo === "paciente"
          ? "psicologo"
          : "paciente";

      tx.create(ref, {
        pacienteUid,

        psicologoUid,

        solicitadoPor: conta.tipo,

        solicitadoPorUid: conta.uid,

        destinatarioUid,

        destinatarioTipo,

        status: "pendente",

        agendamentoOrigemId:
          conta.tipo === "psicologo"
            ? dados.agendamentoId
            : null,

        criadoEm: agora(),

        atualizadoEm: agora(),

        aceitoEm: null,

        recusadoEm: null,

        canceladoEm: null,

        encerradoEm: null,

        encerradoPor: null,

        encerradoPorUid: null,
      });

      tx.create(atualRef, {
        acompanhamentoId: ref.id,

        pacienteUid,

        psicologoUid,

        status: "pendente",

        atualizadoEm: agora(),
      });

      return {
        id: ref.id,

        status: "pendente",
      };
    }
  );
}

// =====================================================
// ACEITAR, RECUSAR, CANCELAR E ENCERRAR
// =====================================================

async function decidir(
  db,
  conta,
  dados,
  acao
) {
  const id = idValido(
    dados.acompanhamentoId
  );

  const ref = referenciaAcompanhamento(
    db,
    id
  );

  return db.runTransaction(
    async tx => {
      const snapshot = await tx.get(ref);

      if (!snapshot.exists) {
        throw falha(
          404,
          "Acompanhamento não encontrado."
        );
      }

      const registro = snapshot.data();

      const pacienteUid = idValido(
        registro.pacienteUid
      );

      const psicologoUid = idValido(
        registro.psicologoUid
      );

      const paciente =
        conta.tipo === "paciente" &&
        conta.uid === pacienteUid;

      const psicologo =
        conta.tipo === "psicologo" &&
        conta.uid === psicologoUid;

      if (!paciente && !psicologo) {
        throw falha(
          403,
          "Você não participa deste acompanhamento."
        );
      }

      const atualRef = referenciaAtual(
        db,
        pacienteUid
      );

      const atual = await tx.get(
        atualRef
      );

      if (
        !atual.exists ||
        atual.data()?.acompanhamentoId !== id ||
        atual.data()?.status !== registro.status
      ) {
        throw falha(
          409,
          "O acompanhamento já foi alterado."
        );
      }

      // ===============================================
      // ACEITAR
      // ===============================================

      if (acao === "aceitar") {
        if (
          registro.status !== "pendente"
        ) {
          throw falha(
            409,
            "A solicitação não está mais pendente."
          );
        }

        if (
          registro.destinatarioUid !== conta.uid ||
          registro.destinatarioTipo !== conta.tipo ||
          registro.solicitadoPorUid === conta.uid
        ) {
          throw falha(
            403,
            "Somente o destinatário pode aceitar."
          );
        }

        await validarParticipantes(
          db,
          tx,
          pacienteUid,
          psicologoUid
        );

        await validarAgendaAnterior(
          db,
          tx,
          pacienteUid,
          psicologoUid
        );

        tx.update(ref, {
          status: "ativo",

          aceitoEm: agora(),

          atualizadoEm: agora(),
        });

        tx.update(atualRef, {
          status: "ativo",

          atualizadoEm: agora(),
        });

        return {
          id,

          status: "ativo",
        };
      }

      // ===============================================
      // RECUSAR
      // ===============================================

      if (acao === "recusar") {
        if (
          registro.status !== "pendente"
        ) {
          throw falha(
            409,
            "A solicitação não está mais pendente."
          );
        }

        if (
          registro.destinatarioUid !== conta.uid ||
          registro.destinatarioTipo !== conta.tipo
        ) {
          throw falha(
            403,
            "Somente o destinatário pode recusar."
          );
        }

        tx.update(ref, {
          status: "recusado",

          recusadoEm: agora(),

          atualizadoEm: agora(),
        });

        tx.delete(atualRef);

        return {
          id,

          status: "recusado",
        };
      }

      // ===============================================
      // CANCELAR SOLICITAÇÃO
      // ===============================================

      if (acao === "cancelar") {
        if (
          registro.status !== "pendente"
        ) {
          throw falha(
            409,
            "A solicitação não está mais pendente."
          );
        }

        if (
          registro.solicitadoPorUid !== conta.uid
        ) {
          throw falha(
            403,
            "Somente quem solicitou pode cancelar."
          );
        }

        tx.update(ref, {
          status: "cancelado",

          canceladoEm: agora(),

          atualizadoEm: agora(),
        });

        tx.delete(atualRef);

        return {
          id,

          status: "cancelado",
        };
      }

      // ===============================================
      // ENCERRAR ACOMPANHAMENTO
      // ===============================================

      if (acao === "encerrar") {
        if (
          registro.status !== "ativo"
        ) {
          throw falha(
            409,
            "O acompanhamento não está ativo."
          );
        }

        tx.update(ref, {
          status: "encerrado",

          encerradoEm: agora(),

          encerradoPor: conta.tipo,

          encerradoPorUid: conta.uid,

          atualizadoEm: agora(),
        });

        // Remove apenas o vínculo atual.
        // O histórico permanece armazenado.

        tx.delete(atualRef);

        return {
          id,

          status: "encerrado",
        };
      }

      throw falha(
        400,
        "Operação inválida."
      );
    }
  );
}

// =====================================================
// LEITURA SEGURA DA REQUISIÇÃO
// =====================================================

async function lerCorpo(req) {
  const partes = [];

  let tamanho = 0;

  for await (const parte of req) {
    const buffer = Buffer.isBuffer(parte)
      ? parte
      : Buffer.from(parte);

    tamanho += buffer.length;

    if (tamanho > 4096) {
      throw falha(
        413,
        "Requisição muito grande."
      );
    }

    partes.push(buffer);
  }

  try {
    const dados = JSON.parse(
      Buffer.concat(partes).toString("utf8")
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
    throw falha(
      400,
      "JSON inválido."
    );
  }
}

// =====================================================
// API PRINCIPAL
// =====================================================

export async function processarAcompanhamento(
  req,
  res,
  { auth, db }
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

    res.end(
      JSON.stringify(dados)
    );
  }

  try {
    if (req.method !== "POST") {
      throw falha(
        405,
        "Método não permitido."
      );
    }

    const rota = req.url || "";

    if (!rota.startsWith(PREFIXO)) {
      throw falha(
        404,
        "Rota não encontrada."
      );
    }

    const acao = rota.slice(
      PREFIXO.length
    );

    if (!ACOES.has(acao)) {
      throw falha(
        404,
        "Operação não encontrada."
      );
    }

    const conta = await autenticar(
      req,
      auth,
      db
    );

    const dados = await lerCorpo(req);

    if (acao === "solicitar") {
      return responder(
        200,
        await solicitar(
          db,
          conta,
          dados
        )
      );
    }

    return responder(
      200,
      await decidir(
        db,
        conta,
        dados,
        acao
      )
    );

  } catch (erro) {
    console.error(
      "[ELORA] Acompanhamento:",
      erro.status ||
      erro.code ||
      "erro interno"
    );

    return responder(
      erro.status || 500,
      {
        erro: erro.status
          ? erro.message
          : "Não foi possível concluir a operação de acompanhamento.",
      }
    );
  }
}