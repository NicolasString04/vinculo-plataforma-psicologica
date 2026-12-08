import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import {
  validarDisponibilidade,
  FUSO_DISPONIBILIDADE,
} from "../src/utils/disponibilidade.js";

import {
  MINUTO,
  consultarAgenda,
  referenciasTrava,
  registrarTravas,
  faixasOcupadas,
  existeConflito as compararConflitos,
} from "./agendaConflitos.mjs";

// =====================================================
// ELORA — PLANTÃO PSICOLÓGICO
// BETA 0.1
//
// Atualizado:
// - Plantão disponível durante as 24 horas.
// - Atendimentos entre datas.
// - Motor compartilhado de conflitos.
// - Intervalo real de descanso.
// - Preservação das travas de concorrência.
// =====================================================

const TEMPO_SOLICITACAO = 120_000;

const FUSO = FUSO_DISPONIBILIDADE;

const DURACOES = [
  30, 40, 45, 50, 60, 90,
];

const INTERVALOS = [
  0, 5, 10, 15, 30,
];

const falha = (status, mensagem) =>
  Object.assign(
    new Error(mensagem),
    { status }
  );

// =====================================================
// FUNÇÕES AUXILIARES
// =====================================================

function idValido(id) {
  if (
    typeof id !== "string" ||
    !id ||
    id.length > 128 ||
    id.includes("/") ||
    id === "." ||
    id === ".."
  ) {
    throw falha(
      400,
      "Identificador inválido."
    );
  }

  return id;
}

function texto(valor, maximo = 150) {
  return typeof valor === "string"

    ? valor.trim().slice(0, maximo)

    : "";
}

function lista(valor) {
  return Array.isArray(valor)

    ? valor
        .filter(
          item => typeof item === "string"
        )
        .map(item => texto(item))
        .filter(Boolean)
        .slice(0, 20)

    : [];
}

function exigirTipo(conta, tipo) {
  if (conta.tipo !== tipo) {
    throw falha(
      403,
      "Operação não autorizada."
    );
  }
}

// =====================================================
// VALIDAR PERFIL PROFISSIONAL
// =====================================================

function perfilValido(
  usuario,
  perfil
) {
  const dados = perfil.data();

  if (
    usuario.data()?.tipo !== "psicologo" ||
    dados?.contaTeste !== true ||
    dados.ativo === false
  ) {
    return null;
  }

  return dados;
}

// =====================================================
// AUTENTICAÇÃO PELO FIREBASE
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

  if (tipo === "psicologo") {
    const perfil = await db
      .doc(`psicologos/${conta.uid}`)
      .get();

    if (!perfilValido(usuario, perfil)) {
      throw falha(
        403,
        "Profissional indisponível na BETA."
      );
    }
  }

  return {
    uid: conta.uid,
    tipo,
  };
}

// =====================================================
// DATA E HORÁRIO
// =====================================================

function dataHora(agora = Date.now()) {
  const partes =
    new Intl.DateTimeFormat("en-US", {
      timeZone: FUSO,

      year: "numeric",

      month: "2-digit",

      day: "2-digit",

      hour: "2-digit",

      minute: "2-digit",

      hourCycle: "h23",
    }).formatToParts(new Date(agora));

  const v = Object.fromEntries(
    partes.map(
      p => [p.type, p.value]
    )
  );

  return {
    data:
      `${v.year}-${v.month}-${v.day}`,

    hora:
      `${v.hour}:${v.minute}`,

    inicioEm:
      Math.floor(agora / MINUTO) *
      MINUTO,
  };
}

// =====================================================
// REFERÊNCIAS DO FIREBASE
// =====================================================

function referenciaPendencia(
  db,
  tipo,
  uid
) {
  return db.doc(
    `plantaoPendencias/${tipo}_${idValido(uid)}`
  );
}

function referenciaSolicitacao(
  db,
  id
) {
  return db.doc(
    `solicitacoesPlantao/${idValido(id)}`
  );
}

// =====================================================
// CONFIGURAÇÃO DA DISPONIBILIDADE
// =====================================================

function configuracaoValida(
  snapshot,
  uid
) {
  if (!snapshot.exists) {
    return null;
  }

  const dados = snapshot.data();

  if (
    dados.psicologoUid !== uid ||
    dados.fuso !== FUSO ||
    !Number.isSafeInteger(dados.revisao) ||
    dados.revisao < 1
  ) {
    return null;
  }

  try {
    const config =
      validarDisponibilidade(dados);

    if (
      !DURACOES.includes(config.duracao) ||
      !INTERVALOS.includes(config.intervalo)
    ) {
      return null;
    }

    return {
      ...config,
      revisao: dados.revisao,
    };

  } catch {
    return null;
  }
}

// =====================================================
// PRESENÇA DO PROFISSIONAL
// =====================================================

function plantaoAtivo(
  snapshot,
  uid,
  agora = Date.now()
) {
  const dados = snapshot.data();

  return (
    dados?.psicologoUid === uid &&
    dados.ativo === true &&
    typeof dados.sessao === "string" &&
    dados.expiraEm?.toMillis?.() > agora
  );
}

// =====================================================
// VERIFICAR CONFLITOS
//
// Utilizar o mesmo motor dos agendamentos.
// =====================================================

function existeConflito(
  snapshot,
  inicio,
  fim,
  agora = Date.now()
) {
  try {
    const faixas = faixasOcupadas(
      snapshot.docs.map(
        d => d.data()
      ),

      agora
    );

    return compararConflitos(
      inicio,
      fim,
      faixas,
      agora
    );

  } catch {
    // Registro inválido:
    // impedir a liberação indevida da agenda.

    return true;
  }
}

// =====================================================
// PERÍODO DO ATENDIMENTO IMEDIATO
//
// ATUALIZADO:
// Permitir que o atendimento comece em um dia
// e termine no dia seguinte.
// =====================================================

function periodoImediato(
  config,
  agora = Date.now()
) {
  const horario = dataHora(agora);

  // Margem de segurança para impedir conflitos
  // com a abertura antecipada de outra sala.

  const intervalo = Math.max(
    10,
    config.intervalo
  );

  const fimEm =
    horario.inicioEm +
    config.duracao * MINUTO;

  const fimReserva =
    fimEm +
    intervalo * MINUTO;

  // Não existe mais bloqueio por mudança de data.

  return {
    ...horario,

    duracao: config.duracao,

    intervalo,

    fimEm,

    fimReserva,
  };
}

// =====================================================
// STATUS E EXPIRAÇÃO
// =====================================================

function statusEfetivo(
  dados,
  agora = Date.now()
) {
  if (
    dados.status === "pendente" &&
    !(dados.expiraEm?.toMillis?.() > agora)
  ) {
    return "expirado";
  }

  return dados.status;
}

function respostaSolicitacao(
  id,
  dados
) {
  const status =
    statusEfetivo(dados);

  return {
    id,

    status,

    pacienteUid: dados.pacienteUid,

    psicologoUid: dados.psicologoUid,

    pacienteNome: dados.pacienteNome,

    psicologoNome: dados.psicologoNome,

    motivo: ["pendente", "aceito"].includes(status)

      ? dados.motivo || ""

      : "",

    duracao: dados.duracao,

    criadoEm:
      dados.criadoEm?.toMillis?.() ?? null,

    expiraEm:
      dados.expiraEm?.toMillis?.() ?? null,

    agendamentoId:
      dados.agendamentoId || null,

    mensagem: status === "expirado"

      ? "O prazo para resposta terminou."

      : dados.mensagem || "",
  };
}

// =====================================================
// SOLICITAÇÕES PENDENTES
// =====================================================

async function existePendencia(
  db,
  leitor,
  referencia
) {
  const ponteiro =
    await leitor.get(referencia);

  const id =
    ponteiro.data()?.solicitacaoId;

  if (!id) {
    return false;
  }

  const solicitacao = await leitor.get(
    referenciaSolicitacao(db, id)
  );

  return (
    solicitacao.exists &&

    statusEfetivo(
      solicitacao.data()
    ) === "pendente"
  );
}

// =====================================================
// BUSCAR PROFISSIONAIS REAIS
// =====================================================

async function buscarProfissionais(
  db,
  auth
) {
  const snapshot = await db
    .collection("psicologos")
    .where("contaTeste", "==", true)
    .get();

  const documentos =
    snapshot.docs.filter(
      documento =>
        documento.data().ativo !== false
    );

  const autorizados = new Set();

  // Consultar confirmação de e-mail em lotes.

  for (
    let i = 0;
    i < documentos.length;
    i += 100
  ) {
    const lote = documentos
      .slice(i, i + 100)
      .map(documento => ({
        uid: documento.id,
      }));

    const resultado =
      await auth.getUsers(lote);

    for (const usuario of resultado.users) {
      if (
        usuario.emailVerified &&
        !usuario.disabled
      ) {
        autorizados.add(usuario.uid);
      }
    }
  }

  return documentos.filter(
    documento =>
      autorizados.has(documento.id)
  );
}

// =====================================================
// CATÁLOGO REAL DO PACIENTE
// =====================================================

async function consultarCatalogo(
  db,
  auth,
  conta
) {
  exigirTipo(
    conta,
    "paciente"
  );

  const leitor = {
    get: ref => ref.get(),
  };

  const horario = dataHora();

  const [
    documentos,
    agendaPaciente,
    pacientePendente,
  ] = await Promise.all([
    buscarProfissionais(
      db,
      auth
    ),

    consultarAgenda(
      db,
      "pacienteUid",
      conta.uid,
      horario.data
    ),

    existePendencia(
      db,

      leitor,

      referenciaPendencia(
        db,
        "paciente",
        conta.uid
      )
    ),
  ]);

  const profissionais = [];

  // Processamento em lotes.

  for (
    let i = 0;
    i < documentos.length;
    i += 10
  ) {
    const lote =
      documentos.slice(i, i + 10);

    const resultados = await Promise.all(
      lote.map(async perfil => {
        const uid = perfil.id;

        const [
          usuario,
          disponibilidade,
          presenca,
          pendente,
        ] = await Promise.all([
          db.doc(
            `usuarios/${uid}`
          ).get(),

          db.doc(
            `disponibilidades/${uid}`
          ).get(),

          db.doc(
            `plantoes/${uid}`
          ).get(),

          existePendencia(
            db,

            leitor,

            referenciaPendencia(
              db,
              "psicologo",
              uid
            )
          ),
        ]);

        const p = perfilValido(
          usuario,
          perfil
        );

        if (!p) {
          return null;
        }

        const nome = texto(
          p.nomePublico ||
          p.nomeProfissional ||
          usuario.data()?.nome
        );

        if (!nome) {
          return null;
        }

        const config = configuracaoValida(
          disponibilidade,
          uid
        );

        let disponivelAgora = false;

        // =============================================
        // VERIFICAR DISPONIBILIDADE REAL
        // =============================================

        if (
          config &&
          !pendente &&
          !pacientePendente &&
          plantaoAtivo(presenca, uid)
        ) {
          const agendaProfissional =
            await consultarAgenda(
              db,
              "psicologoUid",
              uid,
              horario.data
            );

          const agora = Date.now();

          const periodo =
            periodoImediato(
              config,
              agora
            );

          if (
            periodo &&
            periodo.data === horario.data &&
            plantaoAtivo(presenca, uid)
          ) {
            disponivelAgora =
              !existeConflito(
                agendaPaciente,

                periodo.inicioEm,

                periodo.fimReserva,

                agora
              ) &&

              !existeConflito(
                agendaProfissional,

                periodo.inicioEm,

                periodo.fimReserva,

                agora
              );
          }
        }

        return {
          id: uid,

          nome,

          crp: texto(p.crp),

          statusVerificacao:
            p.statusVerificacao || "pendente",

          fotoURL: texto(
            p.fotoURL,
            2000
          ),

          biografia: texto(
            p.biografia,
            1000
          ),

          especialidades:
            lista(p.especialidades),

          abordagens:
            lista(p.abordagens),

          formatos: ["Online"],

          sexo:
  ["homem", "mulher"].includes(
    String(p.sexo || "").trim().toLowerCase()
  )
    ? String(p.sexo).trim().toLowerCase() === "homem"
      ? "Homem"
      : "Mulher"
    : "",

          contaTeste: true,

          aceitaAgendamentos:
            Boolean(config) &&
            p.aceitaAgendamentos !== false,

          atendeEspontaneo:
            disponivelAgora,

          disponivelAgora,

          duracaoPlantao:
            config?.duracao ?? null,

          proximosHorarios: [],
        };
      })
    );

    profissionais.push(
      ...resultados.filter(Boolean)
    );
  }

  return {
    profissionais,
  };
}

// =====================================================
// PACIENTE SOLICITA ATENDIMENTO
// =====================================================

async function solicitar(
  db,
  auth,
  conta,
  dados
) {
  exigirTipo(
    conta,
    "paciente"
  );

  const c = conta.uid;

  const p = idValido(
    dados.psicologoUid
  );

  if (p === c) {
    throw falha(
      400,
      "Solicitação inválida."
    );
  }

  // Conteúdo clínico fictício durante a BETA.

  if (dados.dadosFicticios !== true) {
    throw falha(
      400,
      "Confirme que o atendimento é um teste com relatos fictícios."
    );
  }

  if (
    dados.motivo != null &&
    (
      typeof dados.motivo !== "string" ||
      dados.motivo.length > 300
    )
  ) {
    throw falha(
      400,
      "O motivo deve conter até 300 caracteres."
    );
  }

  let contaProfissional;

  try {
    contaProfissional =
      await auth.getUser(p);

  } catch (erro) {
    if (
      erro.code === "auth/user-not-found"
    ) {
      throw falha(
        409,
        "Profissional indisponível."
      );
    }

    throw erro;
  }

  if (
    !contaProfissional.emailVerified ||
    contaProfissional.disabled
  ) {
    throw falha(
      409,
      "Profissional indisponível."
    );
  }

  const motivo = texto(
    dados.motivo,
    300
  );

  const horario = dataHora();

  const ref = db
    .collection("solicitacoesPlantao")
    .doc();

  const pendenciaP = referenciaPendencia(
    db,
    "psicologo",
    p
  );

  const pendenciaC = referenciaPendencia(
    db,
    "paciente",
    c
  );

  return db.runTransaction(
    async tx => {
      const [
        usuario,
        perfil,
        paciente,
        disponibilidade,
        presenca,
        agendaP,
        agendaC,
        psicologoPendente,
        pacientePendente,
      ] = await Promise.all([
        tx.get(
          db.doc(`usuarios/${p}`)
        ),

        tx.get(
          db.doc(`psicologos/${p}`)
        ),

        tx.get(
          db.doc(`usuarios/${c}`)
        ),

        tx.get(
          db.doc(`disponibilidades/${p}`)
        ),

        tx.get(
          db.doc(`plantoes/${p}`)
        ),

        consultarAgenda(
          db,
          "psicologoUid",
          p,
          horario.data,
          tx
        ),

        consultarAgenda(
          db,
          "pacienteUid",
          c,
          horario.data,
          tx
        ),

        existePendencia(
          db,
          tx,
          pendenciaP
        ),

        existePendencia(
          db,
          tx,
          pendenciaC
        ),
      ]);

      if (
        psicologoPendente ||
        pacientePendente
      ) {
        throw falha(
          409,
          "Já existe uma solicitação em andamento."
        );
      }

      const profissional = perfilValido(
        usuario,
        perfil
      );

      if (
        !profissional ||
        paciente.data()?.tipo !== "paciente" ||
        !plantaoAtivo(presenca, p)
      ) {
        throw falha(
          409,
          "O profissional não está disponível no momento."
        );
      }

      const config = configuracaoValida(
        disponibilidade,
        p
      );

      if (!config) {
        throw falha(
          409,
          "O profissional ainda não configurou seus atendimentos."
        );
      }

      const agora = Date.now();

      const periodo = periodoImediato(
        config,
        agora
      );

      if (
        !periodo ||

        periodo.data !== horario.data ||

        existeConflito(
          agendaP,
          periodo.inicioEm,
          periodo.fimReserva,
          agora
        ) ||

        existeConflito(
          agendaC,
          periodo.inicioEm,
          periodo.fimReserva,
          agora
        )
      ) {
        throw falha(
          409,
          "Não existe um período livre para atendimento imediato."
        );
      }

      const expiraEm = Timestamp.fromMillis(
        agora + TEMPO_SOLICITACAO
      );

      tx.create(ref, {
        pacienteUid: c,

        psicologoUid: p,

        pacienteNome: texto(
          paciente.data()?.nome
        ),

        psicologoNome: texto(
          profissional.nomePublico ||
          profissional.nomeProfissional
        ),

        motivo,

        dadosFicticios: true,

        status: "pendente",

        duracao: config.duracao,

        revisaoDisponibilidade:
          config.revisao,

        sessaoPlantao:
          presenca.data().sessao,

        agendamentoId: null,

        mensagem: "",

        criadoEm:
          FieldValue.serverTimestamp(),

        atualizadoEm:
          FieldValue.serverTimestamp(),

        expiraEm,
      });

      tx.set(pendenciaP, {
        solicitacaoId: ref.id,
      });

      tx.set(pendenciaC, {
        solicitacaoId: ref.id,
      });

      return {
        id: ref.id,

        status: "pendente",

        duracao: config.duracao,

        expiraEm: expiraEm.toMillis(),
      };
    }
  );
}

// =====================================================
// CONSULTAR SOLICITAÇÃO
// =====================================================

async function consultarEstado(
  db,
  conta,
  dados
) {
  let id = dados.solicitacaoId;

  if (!id) {
    const ponteiro =
      await referenciaPendencia(
        db,
        conta.tipo,
        conta.uid
      ).get();

    id =
      ponteiro.data()?.solicitacaoId;
  }

  if (!id) {
    return {
      solicitacao: null,
    };
  }

  const ref =
    referenciaSolicitacao(db, id);

  const snapshot = await ref.get();

  if (!snapshot.exists) {
    return {
      solicitacao: null,
    };
  }

  const s = snapshot.data();

  const participante =
    (
      conta.tipo === "paciente" &&
      s.pacienteUid === conta.uid
    ) ||

    (
      conta.tipo === "psicologo" &&
      s.psicologoUid === conta.uid
    );

  if (!participante) {
    throw falha(
      404,
      "Solicitação não encontrada."
    );
  }

  return {
    solicitacao: respostaSolicitacao(
      ref.id,
      s
    ),
  };
}

// =====================================================
// ACEITAR, RECUSAR OU CANCELAR
// =====================================================

async function decidir(
  db,
  conta,
  dados,
  acao
) {
  exigirTipo(
    conta,

    acao === "cancelar"
      ? "paciente"
      : "psicologo"
  );

  const ref = referenciaSolicitacao(
    db,
    dados.solicitacaoId
  );

  return db.runTransaction(
    async tx => {
      const snapshot = await tx.get(ref);

      if (!snapshot.exists) {
        throw falha(
          404,
          "Solicitação não encontrada."
        );
      }

      const s = snapshot.data();

      const p = idValido(
        s.psicologoUid
      );

      const c = idValido(
        s.pacienteUid
      );

      const autorizado =
        acao === "cancelar"

          ? conta.uid === c

          : conta.uid === p;

      if (!autorizado) {
        throw falha(
          403,
          "Operação não autorizada."
        );
      }

      // Operação já realizada.

      if (s.status !== "pendente") {
        return respostaSolicitacao(
          ref.id,
          s
        );
      }

      // ===============================================
      // EXPIRAÇÃO DA SOLICITAÇÃO
      // ===============================================

      if (
        statusEfetivo(s) === "expirado"
      ) {
        const mensagem =
          "O prazo para resposta terminou.";

        tx.update(ref, {
          status: "expirado",

          mensagem,

          atualizadoEm:
            FieldValue.serverTimestamp(),
        });

        return respostaSolicitacao(
          ref.id,

          {
            ...s,

            status: "expirado",

            mensagem,
          }
        );
      }

      // ===============================================
      // RECUSA OU CANCELAMENTO
      // ===============================================

      if (
        acao === "recusar" ||
        acao === "cancelar"
      ) {
        const status =
          acao === "recusar"

            ? "recusado"

            : "cancelado";

        const mensagem =
          acao === "recusar"

            ? "O profissional não pôde aceitar o atendimento neste momento."

            : "A solicitação foi cancelada.";

        tx.update(ref, {
          status,

          mensagem,

          atualizadoEm:
            FieldValue.serverTimestamp(),

          decididoEm:
            FieldValue.serverTimestamp(),
        });

        return respostaSolicitacao(
          ref.id,

          {
            ...s,

            status,

            mensagem,
          }
        );
      }

      // ===============================================
      // ACEITAR ATENDIMENTO
      // ===============================================

      const horario = dataHora();

      const travas = referenciasTrava(
        db,
        p,
        c,
        horario.data
      );

      const [
        usuario,
        perfil,
        paciente,
        disponibilidade,
        presenca,
        agendaP,
        agendaC,
        ponteiroP,
        ponteiroC,
      ] = await Promise.all([
        tx.get(
          db.doc(`usuarios/${p}`)
        ),

        tx.get(
          db.doc(`psicologos/${p}`)
        ),

        tx.get(
          db.doc(`usuarios/${c}`)
        ),

        tx.get(
          db.doc(`disponibilidades/${p}`)
        ),

        tx.get(
          db.doc(`plantoes/${p}`)
        ),

        consultarAgenda(
          db,
          "psicologoUid",
          p,
          horario.data,
          tx
        ),

        consultarAgenda(
          db,
          "pacienteUid",
          c,
          horario.data,
          tx
        ),

        tx.get(
          referenciaPendencia(
            db,
            "psicologo",
            p
          )
        ),

        tx.get(
          referenciaPendencia(
            db,
            "paciente",
            c
          )
        ),

        ...travas.map(
          ref => tx.get(ref)
        ),
      ]);

      const agora = Date.now();

      if (
        statusEfetivo(s, agora) !== "pendente"
      ) {
        throw falha(
          409,
          "O prazo da solicitação terminou."
        );
      }

      if (
        ponteiroP.data()?.solicitacaoId !== ref.id ||

        ponteiroC.data()?.solicitacaoId !== ref.id
      ) {
        throw falha(
          409,
          "A solicitação não está mais disponível."
        );
      }

      const profissional = perfilValido(
        usuario,
        perfil
      );

      if (
        !profissional ||

        paciente.data()?.tipo !== "paciente" ||

        !plantaoAtivo(
          presenca,
          p,
          agora
        ) ||

        presenca.data()?.sessao !== s.sessaoPlantao
      ) {
        throw falha(
          409,
          "O plantão não está mais disponível."
        );
      }

      const config = configuracaoValida(
        disponibilidade,
        p
      );

      if (
        !config ||

        config.revisao !== s.revisaoDisponibilidade ||

        config.duracao !== s.duracao
      ) {
        throw falha(
          409,
          "A configuração do atendimento foi alterada."
        );
      }

      const periodo = periodoImediato(
        config,
        agora
      );

      // ===============================================
      // VALIDAR CONFLITOS ANTES DO ACEITE
      // ===============================================

      if (
        !periodo ||

        periodo.data !== horario.data ||

        existeConflito(
          agendaP,

          periodo.inicioEm,

          periodo.fimReserva,

          agora
        ) ||

        existeConflito(
          agendaC,

          periodo.inicioEm,

          periodo.fimReserva,

          agora
        )
      ) {
        throw falha(
          409,
          "Existe um conflito com outro atendimento."
        );
      }

      // ===============================================
      // CRIAR ATENDIMENTO REAL NO FIRESTORE
      // ===============================================

      const atendimento = db
        .collection("agendamentos")
        .doc();

      registrarTravas(
        tx,
        travas
      );

      tx.create(atendimento, {
        pacienteUid: c,

        psicologoUid: p,

        data: periodo.data,

        hora: periodo.hora,

        inicioEm: Timestamp.fromMillis(
          periodo.inicioEm
        ),

        duracao: periodo.duracao,

        intervalo: periodo.intervalo,

        intervaloPosAtendimento:
          config.intervalo,

        revisaoDisponibilidade:
          config.revisao,

        fusoHorario: FUSO,

        modalidade: "online",

        tipoAtendimento: "espontaneo",

        solicitacaoPlantaoId: ref.id,

        status: "confirmado",

        criadoEm:
          FieldValue.serverTimestamp(),

        confirmadoEm:
          FieldValue.serverTimestamp(),

        atualizadoEm:
          FieldValue.serverTimestamp(),
      });

      // ===============================================
      // ATUALIZAR SOLICITAÇÃO
      // ===============================================

      const mensagem =
        "Atendimento aceito! A sala está disponível.";

      tx.update(ref, {
        status: "aceito",

        agendamentoId: atendimento.id,

        mensagem,

        decididoEm:
          FieldValue.serverTimestamp(),

        atualizadoEm:
          FieldValue.serverTimestamp(),
      });

      return respostaSolicitacao(
        ref.id,

        {
          ...s,

          status: "aceito",

          agendamentoId: atendimento.id,

          mensagem,
        }
      );
    }
  );
}

// =====================================================
// LEITURA DO CORPO
// =====================================================

async function lerCorpo(req) {
  let texto = "";

  for await (const parte of req) {
    texto += parte.toString("utf8");

    if (
      Buffer.byteLength(texto, "utf8") > 4096
    ) {
      throw falha(
        413,
        "Requisição muito grande."
      );
    }
  }

  try {
    const dados = JSON.parse(
      texto || "{}"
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

export async function processarPlantaoBeta(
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
    const conta = await autenticar(
      req,
      auth,
      db
    );

    // ===============================================
    // CATÁLOGO REAL
    // ===============================================

    if (
      req.url === "/api/profissional/catalogo"
    ) {
      if (req.method !== "GET") {
        throw falha(
          405,
          "Método não permitido."
        );
      }

      return responder(
        200,

        await consultarCatalogo(
          db,
          auth,
          conta
        )
      );
    }

    // ===============================================
    // OPERAÇÕES DO PLANTÃO
    // ===============================================

    if (req.method !== "POST") {
      throw falha(
        405,
        "Método não permitido."
      );
    }

    const dados = await lerCorpo(req);

    const prefixo =
      "/api/profissional/plantao/";

    const acao = req.url.slice(
      prefixo.length
    );

    // ===============================================
    // SOLICITAR
    // ===============================================

    if (acao === "solicitar") {
      return responder(
        200,

        await solicitar(
          db,
          auth,
          conta,
          dados
        )
      );
    }

    // ===============================================
    // CONSULTAR ESTADO
    // ===============================================

    if (acao === "estado") {
      return responder(
        200,

        await consultarEstado(
          db,
          conta,
          dados
        )
      );
    }

    // ===============================================
    // ACEITAR, RECUSAR OU CANCELAR
    // ===============================================

    if (
      [
        "aceitar",
        "recusar",
        "cancelar",
      ].includes(acao)
    ) {
      return responder(
        200,

        await decidir(
          db,
          conta,
          dados,
          acao
        )
      );
    }

    // ===============================================
    // ROTA NÃO ENCONTRADA
    // ===============================================

    return responder(404, {
      erro: "Rota não encontrada.",
    });

  } catch (erro) {
    console.error(
      "[ELORA] Plantão BETA:",

      erro.code ||
      erro.status ||
      "erro interno"
    );

    return responder(
      erro.status || 500,

      {
        erro: erro.status

          ? erro.message

          : "Não foi possível concluir a operação do plantão.",
      }
    );
  }
}