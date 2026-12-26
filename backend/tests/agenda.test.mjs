import test from "node:test";
import assert from "node:assert/strict";

import {
  consultarHorariosLivres,
  diaBloqueado,
  existeConflito,
  gerarHorariosLivres,
} from "../agendaDisponibilidade.mjs";

const MIN = 60_000;

// Configuração: seg–sex, 18h–22h, sessões de 60 min, sem intervalo.
function configPadrao(extra = {}) {
  const dias = {};

  for (const [i, id] of ["dom", "seg", "ter", "qua", "qui", "sex", "sab"].entries()) {
    dias[id] = { ativo: i >= 1 && i <= 5, inicio: 18 * 60, fim: 22 * 60 };
  }

  return { duracao: 60, intervalo: 0, limite: "ultimo_inicio", dias, ...extra };
}

// Próxima data futura que caia no dia da semana pedido (0=dom … 6=sáb).
function proxima(diaSemana, aPartirDeDias = 3) {
  const d = new Date(Date.now() + aPartirDeDias * 86_400_000);

  while (d.getUTCDay() !== diaSemana) d.setUTCDate(d.getUTCDate() + 1);

  return d.toISOString().slice(0, 10);
}

const NO_PASSADO = Date.UTC(2020, 0, 1);

// ---------------------------------------------------------
// Geração de horários
// ---------------------------------------------------------

test("dia útil ativo gera os horários da configuração", () => {
  const horas = gerarHorariosLivres(configPadrao(), proxima(1), [], NO_PASSADO)
    .map(h => h.hora);

  assert.deepEqual(horas, ["18:00", "19:00", "20:00", "21:00", "22:00"]);
});

test("dia inativo (sábado) não gera horários", () => {
  assert.deepEqual(
    gerarHorariosLivres(configPadrao(), proxima(6), [], NO_PASSADO),
    []
  );
});

test("horário já ocupado por sessão confirmada sai da lista", () => {
  const data = proxima(2);

  const reservas = [
    {
      status: "confirmado",
      data,
      hora: "19:00",
      duracao: 60,
      intervalo: 0,
    },
  ];

  const horas = gerarHorariosLivres(configPadrao(), data, reservas, NO_PASSADO)
    .map(h => h.hora);

  assert.ok(!horas.includes("19:00"));
  assert.ok(horas.includes("18:00") && horas.includes("20:00"));
});

test("sessão cancelada ou recusada não ocupa o horário", () => {
  const data = proxima(2);

  const reservas = ["cancelado", "recusado"].map(status => ({
    status,
    data,
    hora: "19:00",
    duracao: 60,
    intervalo: 0,
  }));

  const horas = gerarHorariosLivres(configPadrao(), data, reservas, NO_PASSADO)
    .map(h => h.hora);

  assert.ok(horas.includes("19:00"));
});

test("o intervalo entre sessões também bloqueia o horário seguinte", () => {
  const data = proxima(3);

  // Sessão 18:00 de 60 min + 30 min de intervalo ocupa até 19:30.
  const reservas = [
    {
      status: "confirmado",
      data,
      hora: "18:00",
      duracao: 60,
      intervalo: 30,
    },
  ];

  const horas = gerarHorariosLivres(
    configPadrao({ intervalo: 30 }),
    data,
    reservas,
    NO_PASSADO
  ).map(h => h.hora);

  assert.ok(!horas.includes("18:00"));
  assert.ok(!horas.includes("19:00"));
  assert.ok(horas.includes("19:30"));
});

test("horários que já passaram não são oferecidos", () => {
  const data = proxima(4);
  const agora = Date.parse(`${data}T19:30:00-03:00`);

  const horas = gerarHorariosLivres(configPadrao(), data, [], agora)
    .map(h => h.hora);

  assert.deepEqual(horas, ["20:00", "21:00", "22:00"]);
});

test("existeConflito detecta sobreposição e aceita faixas encostadas", () => {
  const faixa = [{ inicio: 100 * MIN, fim: 160 * MIN }];

  assert.equal(existeConflito(150 * MIN, 210 * MIN, faixa), true);
  assert.equal(existeConflito(160 * MIN, 220 * MIN, faixa), false);
  assert.equal(existeConflito(40 * MIN, 100 * MIN, faixa), false);
});

// ---------------------------------------------------------
// Dias bloqueados
// ---------------------------------------------------------

const snap = dados => ({
  exists: dados !== undefined,
  data: () => dados,
});

test("diaBloqueado: reconhece só as datas bloqueadas", () => {
  const s = snap({ dias: { "2027-01-10": { lembrete: "Viagem" } } });

  assert.equal(diaBloqueado(s, "2027-01-10"), true);
  assert.equal(diaBloqueado(s, "2027-01-11"), false);
});

test("diaBloqueado: documento inexistente ou malformado não bloqueia", () => {
  assert.equal(diaBloqueado(snap(undefined), "2027-01-10"), false);
  assert.equal(diaBloqueado(snap({}), "2027-01-10"), false);
  assert.equal(diaBloqueado(snap({ dias: "x" }), "2027-01-10"), false);
  assert.equal(diaBloqueado(null, "2027-01-10"), false);
});

test("diaBloqueado: não se deixa enganar por chaves do protótipo", () => {
  const s = snap({ dias: {} });

  assert.equal(diaBloqueado(s, "constructor"), false);
  assert.equal(diaBloqueado(s, "__proto__"), false);
});

// ---------------------------------------------------------
// consultarHorariosLivres (com banco simulado)
// ---------------------------------------------------------

function criarBanco({ bloqueios, agendamentos = [] } = {}) {
  const docs = {
    "usuarios/psi1": { tipo: "psicologo" },
    "psicologos/psi1": { contaTeste: true, ativo: true },
    "disponibilidades/psi1": {
      ...configPadrao(),
      psicologoUid: "psi1",
      fuso: "America/Sao_Paulo",
      revisao: 3,
    },
  };

  if (bloqueios) docs["bloqueiosAgenda/psi1"] = bloqueios;

  const doc = caminho => ({
    get: async () => ({
      exists: caminho in docs,
      data: () => docs[caminho],
    }),
  });

  const collection = nome => {
    const filtros = [];
    const q = {
      where(c, op, v) {
        filtros.push([c, v]);
        return q;
      },
      async get() {
        const linhas = agendamentos.filter(
          a => nome === "agendamentos" && filtros.every(([c, v]) => a[c] === v)
        );

        return { docs: linhas.map(a => ({ id: a.id, data: () => a })) };
      },
    };

    return q;
  };

  return { doc, collection };
}

test("consulta devolve horários do dia quando não há bloqueio", async () => {
  const data = proxima(2);
  const r = await consultarHorariosLivres(criarBanco(), "psi1", data, "pac1");

  assert.equal(r.configurado, true);
  assert.notEqual(r.bloqueado, true);
  assert.ok(r.horarios.length > 0);
  assert.equal(r.revisao, 3);
});

test("consulta de dia bloqueado devolve lista vazia e a marca 'bloqueado'", async () => {
  const data = proxima(2);

  const r = await consultarHorariosLivres(
    criarBanco({ bloqueios: { dias: { [data]: { lembrete: "Viagem" } } } }),
    "psi1",
    data,
    "pac1"
  );

  assert.equal(r.bloqueado, true);
  assert.deepEqual(r.horarios, []);
  assert.equal(r.configurado, true);
});

test("bloquear um dia não afeta o dia seguinte", async () => {
  const data = proxima(2);
  const outro = new Date(Date.parse(`${data}T12:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);

  const r = await consultarHorariosLivres(
    criarBanco({ bloqueios: { dias: { [data]: { lembrete: "" } } } }),
    "psi1",
    outro,
    "pac1"
  );

  assert.notEqual(r.bloqueado, true);
});

test("consulta rejeita profissional que não é conta de teste ativa", async () => {
  const banco = criarBanco();
  const original = banco.doc;

  banco.doc = c =>
    c === "psicologos/psi1"
      ? { get: async () => ({ exists: true, data: () => ({ contaTeste: false }) }) }
      : original(c);

  await assert.rejects(
    consultarHorariosLivres(banco, "psi1", proxima(2), "pac1"),
    e => e.status === 403
  );
});

test("consulta rejeita datas inválidas, no passado e além de 124 dias", async () => {
  for (const data of ["2027-02-30", "ontem", "2020-01-01", proxima(2, 200)]) {
    await assert.rejects(
      consultarHorariosLivres(criarBanco(), "psi1", data, "pac1"),
      e => e.status === 400
    );
  }
});

test("consulta rejeita identificadores com caracteres perigosos", async () => {
  await assert.rejects(
    consultarHorariosLivres(criarBanco(), "../x", proxima(2), "pac1"),
    e => e.status === 400
  );
});
