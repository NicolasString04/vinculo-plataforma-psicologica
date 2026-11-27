import { createHash } from "node:crypto";

import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import {
  gerarHorariosParaData,
  validarDisponibilidade,
  converterHora,
  FUSO_DISPONIBILIDADE,
} from "../src/utils/disponibilidade.js";

// =====================================================
// ELORA — AGENDAMENTOS DINÂMICOS
// BETA 0.1
// =====================================================

const MINUTO = 60_000;

const DURACOES = [
  30, 40, 45, 50, 60, 90,
];

const INTERVALOS = [
  0, 5, 10, 15, 30,
];

const OCUPADOS = [
  "confirmado",
  "concluido",
];

const PREFIXO =
  "/api/profissional/agenda/";

const falha = (status, mensagem) =>
  Object.assign(
    new Error(mensagem),
    { status }
  );

// =====================================================
// VALIDAÇÕES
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

function validarData(data, limitar = false) {
  if (
    typeof data !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data)
  ) {
    throw falha(400, "Data inválida.");
  }

  const dia = Date.parse(
    `${data}T12:00:00Z`
  );

  if (
    !Number.isFinite(dia) ||
    new Date(dia)
      .toISOString()
      .slice(0, 10) !== data
  ) {
    throw falha(400, "Data inválida.");
  }

  if (limitar) {
    const partes =
      new Intl.DateTimeFormat("en-US", {
        timeZone: FUSO_DISPONIBILIDADE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(new Date());

    const valores = Object.fromEntries(
      partes.map(p => [p.type, p.value])
    );

    const hoje =
      `${valores.year}-${valores.month}-${valores.day}`;

    const diferenca =
      (
        dia -
        Date.parse(`${hoje}T12:00:00Z`)
      ) / 86400000;

    if (
      !Number.isFinite(diferenca) ||
      diferenca < 0 ||
      diferenca > 124
    ) {
      throw falha(
        400,
        "Selecione uma data nos próximos 124 dias."
      );
    }
  }
}

// =====================================================
// PERÍODO RESERVADO
// Compatibilidade com agendamentos antigos.
// =====================================================

function periodo(reserva) {
  const inicio = converterHora(
    reserva.hora
  );

  const duracao = reserva.duracao;

  const antiga = Boolean(
    reserva.bloqueio1 &&
    reserva.bloqueio2
  );

  const intervalo = antiga
    ? 0
    : (reserva.intervalo ?? 0);

  if (
    !Number.isInteger(inicio) ||
    inicio < 0 ||
    inicio >= 1440 ||
    !DURACOES.includes(duracao) ||
    !INTERVALOS.includes(intervalo) ||
    inicio + duracao > 1440
  ) {
    throw falha(
      409,
      "Existe um agendamento inválido na agenda."
    );
  }

  return {
    inicio,

    fim: Math.min(
      1440,

      inicio + (
        antiga
          ? Math.max(duracao, 60)
          : duracao + intervalo
      )
    ),
  };
}

// =====================================================
// PREVENÇÃO DE SOBREPOSIÇÕES
// =====================================================

export function existeConflito(
  inicio,
  fim,
  reservas
) {
  return reservas.some(
    r => inicio < r.fim && fim > r.inicio
  );
}

// =====================================================
// GERAR HORÁRIOS LIVRES
// =====================================================

export function gerarHorariosLivres(
  config,
  data,
  reservas = [],
  agora = Date.now()
) {
  const dados =
    validarDisponibilidade(config);

  const ocupados = reservas
    .filter(r =>
      OCUPADOS.includes(r.status)
    )
    .map(periodo);

  return gerarHorariosParaData(
    dados,
    data
  )
    .filter(h => {
      const inicio = Date.parse(
        `${data}T${h.hora}:00-03:00`
      );

      return (
        inicio > agora &&

        !existeConflito(
          h.inicioMin,

          Math.min(
            1440,
            h.fimMin + dados.intervalo
          ),

          ocupados
        )
      );
    })
    .map(h => ({
      hora: h.hora,

      termino: h.termino,

      duracao: dados.duracao,

      intervalo: dados.intervalo,

      inicioEm: Date.parse(
        `${data}T${h.hora}:00-03:00`
      ),

      fimEm:
        Date.parse(
          `${data}T${h.hora}:00-03:00`
        ) +
        dados.duracao * MINUTO,
    }));
}

// =====================================================
// CONSULTAS E VALIDAÇÕES DO FIREBASE
// =====================================================

function consultaDia(
  db,
  campo,
  uid,
  data
) {
  return db
    .collection("agendamentos")
    .where(campo, "==", uid)
    .where("data", "==", data);
}

function configValida(snap, uid) {
  if (!snap.exists) return null;

  const dados = snap.data();

  if (
    dados.psicologoUid !== uid ||
    dados.fuso !== FUSO_DISPONIBILIDADE ||
    !Number.isSafeInteger(dados.revisao) ||
    dados.revisao < 1
  ) {
    throw falha(
      409,
      "Configuração de horários inválida."
    );
  }

  return {
    ...validarDisponibilidade(dados),

    revisao: dados.revisao,
  };
}

function profissionalValido(
  usuario,
  perfil
) {
  if (
    usuario.data()?.tipo !== "psicologo" ||
    perfil.data()?.contaTeste !== true ||
    perfil.data()?.ativo === false
  ) {
    throw falha(
      403,
      "Profissional indisponível na BETA."
    );
  }

  return perfil.data();
}

// =====================================================
// AUTENTICAÇÃO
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

  return {
    uid: conta.uid,
    tipo,
  };
}

function exigirPaciente(conta) {
  if (conta.tipo !== "paciente") {
    throw falha(
      403,
      "Operação exclusiva do paciente."
    );
  }
}

// =====================================================
// TRAVAS DE CONCORRÊNCIA
//
// Todas as mutações de um dia utilizam
// as mesmas travas do paciente e do psicólogo.
// =====================================================

function referenciasTrava(
  db,
  p,
  c,
  data
) {
  return [
    ["psicologo", p],
    ["paciente", c],
  ].map(([tipo, uid]) => {
    const chave = createHash("sha256")
      .update(`${tipo}:${uid}:${data}`)
      .digest("hex");

    return db.doc(
      `agendaTravas/${chave}`
    );
  });
}

function registrarTravas(tx, refs) {
  for (const ref of refs) {
    tx.set(ref, {
      atualizadoEm:
        FieldValue.serverTimestamp(),
    });
  }
}

function registros(snapshot, ignorarId) {
  return snapshot.docs
    .filter(d => d.id !== ignorarId)
    .map(d => d.data());
}

// =====================================================
// CONSULTAR HORÁRIOS DISPONÍVEIS
// =====================================================

export async function consultarHorariosLivres(
  db,
  psicologoUid,
  data,
  pacienteUid
) {
  idValido(psicologoUid);
  idValido(pacienteUid);
  validarData(data, true);

  const [
    usuario,
    perfil,
    disp,
    agenda,
    paciente,
  ] = await Promise.all([
    db.doc(
      `usuarios/${psicologoUid}`
    ).get(),

    db.doc(
      `psicologos/${psicologoUid}`
    ).get(),

    db.doc(
      `disponibilidades/${psicologoUid}`
    ).get(),

    consultaDia(
      db,
      "psicologoUid",
      psicologoUid,
      data
    ).get(),

    consultaDia(
      db,
      "pacienteUid",
      pacienteUid,
      data
    ).get(),
  ]);

  const profissional =
    profissionalValido(usuario, perfil);

  if (
    profissional.aceitaAgendamentos === false
  ) {
    throw falha(
      409,
      "Este profissional não aceita agendamentos."
    );
  }

  const config = configValida(
    disp,
    psicologoUid
  );

  if (!config) {
    return {
      configurado: false,
      data,
      horarios: [],
    };
  }

  return {
    configurado: true,

    data,

    duracao: config.duracao,

    intervalo: config.intervalo,

    revisao: config.revisao,

    horarios: gerarHorariosLivres(
      config,
      data,
      [
        ...registros(agenda),
        ...registros(paciente),
      ]
    ),
  };
}

// =====================================================
// CRIAR SOLICITAÇÃO
// =====================================================

async function criar(db, conta, dados) {
  exigirPaciente(conta);

  const p = idValido(
    dados.psicologoUid
  );

  const c = conta.uid;

  const {
    data,
    hora,
    modalidade,
    revisao,
  } = dados;

  validarData(data, true);

  if (
    p === c ||
    modalidade !== "online" ||
    typeof hora !== "string" ||
    !Number.isSafeInteger(revisao)
  ) {
    throw falha(
      400,
      "Solicitação inválida. A BETA utiliza atendimento online."
    );
  }

  const ref = db
    .collection("agendamentos")
    .doc();

  const travas = referenciasTrava(
    db, p, c, data
  );

  return db.runTransaction(
    async tx => {
      const [
        usuario,
        perfil,
        disp,
        cadastroPaciente,
        agenda,
        paciente,
      ] = await Promise.all([
        tx.get(
          db.doc(`usuarios/${p}`)
        ),

        tx.get(
          db.doc(`psicologos/${p}`)
        ),

        tx.get(
          db.doc(`disponibilidades/${p}`)
        ),

        tx.get(
          db.doc(`usuarios/${c}`)
        ),

        tx.get(
          consultaDia(
            db, "psicologoUid", p, data
          )
        ),

        tx.get(
          consultaDia(
            db, "pacienteUid", c, data
          )
        ),

        ...travas.map(r => tx.get(r)),
      ]);

      const profissional =
        profissionalValido(
          usuario,
          perfil
        );

      if (
        cadastroPaciente.data()?.tipo !== "paciente" ||
        profissional.aceitaAgendamentos === false
      ) {
        throw falha(
          403,
          "Agendamento indisponível."
        );
      }

      const config = configValida(disp, p);

      if (
        !config ||
        config.revisao !== revisao
      ) {
        throw falha(
          409,
          "Os horários foram alterados. Recarregue a disponibilidade."
        );
      }

      const slot = gerarHorariosLivres(
        config,

        data,

        [
          ...registros(agenda),
          ...registros(paciente),
        ]
      ).find(h => h.hora === hora);

      if (!slot) {
        throw falha(
          409,
          "Horário indisponível. Escolha outro."
        );
      }

      if (
        registros(paciente).some(
          a =>
            a.status === "solicitado" &&
            a.psicologoUid === p &&
            a.hora === hora
        )
      ) {
        throw falha(
          409,
          "Você já solicitou esse horário. Confira Meus Atendimentos."
        );
      }

      registrarTravas(tx, travas);

      tx.create(ref, {
        pacienteUid: c,

        psicologoUid: p,

        data,

        hora,

        inicioEm: Timestamp.fromMillis(
          slot.inicioEm
        ),

        duracao: slot.duracao,

        intervalo: slot.intervalo,

        revisaoDisponibilidade: revisao,

        fusoHorario: FUSO_DISPONIBILIDADE,

        modalidade,

        tipoAtendimento: "agendado",

        status: "solicitado",

        criadoEm:
          FieldValue.serverTimestamp(),

        atualizadoEm:
          FieldValue.serverTimestamp(),
      });

      return {
        id: ref.id,

        status: "solicitado",

        duracao: slot.duracao,

        hora: slot.hora,
      };
    }
  );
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
  const id = idValido(
    dados.agendamentoId
  );

  const ref = db.doc(
    `agendamentos/${id}`
  );

  return db.runTransaction(
    async tx => {
      const snap = await tx.get(ref);

      if (!snap.exists) {
        throw falha(
          404,
          "Agendamento não encontrado."
        );
      }

      const a = snap.data();

      const p = idValido(a.psicologoUid);

      const c = idValido(a.pacienteUid);

      const profissional =
        conta.uid === p &&
        conta.tipo === "psicologo";

      const paciente =
        conta.uid === c &&
        conta.tipo === "paciente";

      if (!profissional && !paciente) {
        throw falha(
          403,
          "Você não participa deste atendimento."
        );
      }

      if (
        acao !== "cancelar" &&
        !profissional
      ) {
        throw falha(
          403,
          "Somente o profissional pode decidir."
        );
      }

      if (
        acao === "cancelar"
          ? ![
              "solicitado",
              "confirmado",
            ].includes(a.status)

          : a.status !== "solicitado"
      ) {
        throw falha(
          409,
          "O status do agendamento mudou."
        );
      }

      if (
        acao !== "recusar" &&
        (
          !a.inicioEm?.toMillis ||
          a.inicioEm.toMillis() <= Date.now()
        )
      ) {
        throw falha(
          409,
          "O horário do atendimento já chegou ou passou."
        );
      }

      validarData(a.data);

      const travas = referenciasTrava(
        db, p, c, a.data
      );

      await Promise.all(
        travas.map(r => tx.get(r))
      );

      // Compatibilidade com os bloqueios antigos.

      const antiga = Boolean(
        a.bloqueio1 &&
        a.bloqueio2
      );

      const slots = antiga
        ? [
            a.bloqueio1,
            a.bloqueio2,
          ].map(s =>
            db.doc(
              `horariosReservados/${p}/slots/${idValido(s)}`
            )
          )

        : [];

      const snapshots = await Promise.all(
        slots.map(r => tx.get(r))
      );

      // ===============================================
      // ACEITAR ATENDIMENTO
      // ===============================================

      if (acao === "aceitar") {
        const [
          u,
          perfil,
          cadastro,
          disp,
          agendaP,
          agendaC,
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
            consultaDia(
              db,
              "psicologoUid",
              p,
              a.data
            )
          ),

          tx.get(
            consultaDia(
              db,
              "pacienteUid",
              c,
              a.data
            )
          ),
        ]);

        const prof = profissionalValido(
          u,
          perfil
        );

        if (
          cadastro.data()?.tipo !== "paciente" ||
          prof.aceitaAgendamentos === false
        ) {
          throw falha(
            403,
            "Agendamento indisponível."
          );
        }

        const ocupados = [
          ...registros(agendaP, id),
          ...registros(agendaC, id),
        ].filter(
          r => OCUPADOS.includes(r.status)
        );

        const faixa = periodo(a);

        if (
          existeConflito(
            faixa.inicio,
            faixa.fim,
            ocupados.map(periodo)
          ) ||

          snapshots.some(
            s =>
              s.exists &&
              s.data().agendamentoId !== id
          )
        ) {
          throw falha(
            409,
            "HORARIO_OCUPADO"
          );
        }

        // Conferir novamente a disponibilidade
        // antes de confirmar uma solicitação nova.

        if (!antiga) {
          const config = configValida(
            disp,
            p
          );

          const slot = config &&
            gerarHorariosLivres(
              config,
              a.data,
              ocupados
            ).find(
              h =>
                h.hora === a.hora &&
                h.duracao === a.duracao &&
                h.intervalo === a.intervalo &&
                h.inicioEm === a.inicioEm.toMillis()
            );

          if (!slot) {
            throw falha(
              409,
              "A disponibilidade foi alterada. Recuse e solicite um novo horário."
            );
          }
        }

        // Preservar o formato de bloqueio
        // dos agendamentos antigos.

        for (
          let i = 0;
          i < slots.length;
          i++
        ) {
          if (!snapshots[i].exists) {
            tx.create(slots[i], {
              agendamentoId: id,

              pacienteUid: c,

              psicologoUid: p,

              slotId: slots[i].id,

              criadoEm:
                FieldValue.serverTimestamp(),
            });
          }
        }

      // ===============================================
      // CANCELAR ATENDIMENTO
      // ===============================================

      } else if (
        acao === "cancelar" &&
        a.status === "confirmado"
      ) {
        for (
          let i = 0;
          i < slots.length;
          i++
        ) {
          if (
            snapshots[i].exists &&
            snapshots[i].data().agendamentoId === id
          ) {
            tx.delete(slots[i]);
          }
        }
      }

      const [status, campo] = {
        aceitar: [
          "confirmado",
          "confirmadoEm",
        ],

        recusar: [
          "recusado",
          "recusadoEm",
        ],

        cancelar: [
          "cancelado",
          "canceladoEm",
        ],
      }[acao];

      registrarTravas(tx, travas);

      tx.update(ref, {
        status,

        [campo]:
          FieldValue.serverTimestamp(),

        atualizadoEm:
          FieldValue.serverTimestamp(),
      });

      return {
        id,
        status,
      };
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

    if (texto.length > 4096) {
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
    throw falha(400, "JSON inválido.");
  }
}

// =====================================================
// API DE AGENDAMENTOS
// =====================================================

export async function processarAgenda(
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

    res.end(JSON.stringify(dados));
  }

  try {
    if (req.method !== "POST") {
      throw falha(
        405,
        "Método não permitido."
      );
    }

    const conta = await autenticar(
      req,
      auth,
      db
    );

    const dados = await lerCorpo(req);

    const acao = req.url.slice(
      PREFIXO.length
    );

    if (acao === "horarios") {
      exigirPaciente(conta);

      return responder(
        200,

        await consultarHorariosLivres(
          db,

          dados.psicologoUid,

          dados.data,

          conta.uid
        )
      );
    }

    if (acao === "solicitar") {
      return responder(
        200,

        await criar(
          db,
          conta,
          dados
        )
      );
    }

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

    return responder(404, {
      erro: "Rota não encontrada.",
    });

  } catch (erro) {
    console.error(
      "[ELORA] Agenda:",

      erro.code ||
      erro.status ||
      "erro interno"
    );

    return responder(
      erro.status || 500,

      {
        erro: erro.status
          ? erro.message
          : "Não foi possível concluir a operação de agenda.",
      }
    );
  }
}