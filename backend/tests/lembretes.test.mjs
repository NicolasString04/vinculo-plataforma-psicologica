import test from "node:test";
import assert from "node:assert/strict";

import {
  dataNoFuso,
  executarLembretes,
  montarEmail,
  processarLembretes,
  quandoTexto,
} from "../lembretes.mjs";

const HORA = 3_600_000;

// Instante fixo: 2026-12-26 15:00 em Brasília (18:00 UTC).
const AGORA = Date.UTC(2026, 11, 26, 18, 0, 0);

const ts = ms => ({ toMillis: () => ms, toDate: () => new Date(ms) });

// ---------------------------------------------------------
// Dublê mínimo do Firestore Admin
// ---------------------------------------------------------

function criarBanco({ agendamentos = [], usuarios = {} }) {
  const docs = new Map();

  for (const a of agendamentos) docs.set(`agendamentos/${a.id}`, { ...a });
  for (const [uid, u] of Object.entries(usuarios)) {
    docs.set(`usuarios/${uid}`, { ...u });
  }

  function aplicar(caminho, valores) {
    const atual = docs.get(caminho);

    for (const [k, v] of Object.entries(valores)) {
      if (v?.methodName === "FieldValue.delete") delete atual[k];
      else if (v?.methodName === "FieldValue.serverTimestamp") {
        atual[k] = ts(AGORA);
      } else atual[k] = v;
    }
  }

  const ref = caminho => ({
    path: caminho,
    get: async () => ({
      exists: docs.has(caminho),
      data: () => docs.get(caminho),
    }),
    update: async v => aplicar(caminho, v),
  });

  return {
    docs,
    enviosDeLeitura: 0,

    collection(nome) {
      const filtros = [];
      const consulta = {
        where(campo, op, valor) {
          filtros.push([campo, op, valor]);
          return consulta;
        },
        limit: () => consulta,
        async get() {
          const linhas = [...docs.entries()]
            .filter(([c]) => c.startsWith(`${nome}/`))
            .map(([c, d]) => ({ id: c.split("/")[1], d }))
            .filter(({ d }) =>
              filtros.every(([campo, op, valor]) =>
                op === "in" ? valor.includes(d[campo]) : d[campo] === valor
              )
            );

          return {
            docs: linhas.map(({ id, d }) => ({ id, data: () => d })),
          };
        },
      };

      return consulta;
    },

    doc: ref,

    async runTransaction(fn) {
      return fn({
        get: r => r.get(),
        update: (r, v) => r.update(v),
      });
    },
  };
}

const usuariosBase = {
  p1: { nome: "Nicolino Stringari", email: "paciente@exemplo.com" },
  s1: {
    nome: "Psicólogo Teste Elora",
    email: "psico@exemplo.com",
  },
};

function sessao(extra = {}) {
  return {
    id: "a1",
    status: "confirmado",
    pacienteUid: "p1",
    psicologoUid: "s1",
    tipoAtendimento: "agendado",
    data: dataNoFuso(AGORA + 20 * HORA),
    inicioEm: ts(AGORA + 20 * HORA),
    ...extra,
  };
}

function enviadorFalso() {
  const enviados = [];

  return {
    enviados,
    enviar: async m => {
      enviados.push(m);
    },
  };
}

// ---------------------------------------------------------
// Testes
// ---------------------------------------------------------

test("data no fuso de Brasília não confunde o dia em UTC", () => {
  // 02:00 UTC de 27/12 ainda é 23:00 de 26/12 em Brasília.
  assert.equal(
    dataNoFuso(Date.UTC(2026, 11, 27, 2, 0, 0)),
    "2026-12-26"
  );
});

test("texto de 'quando': hoje, amanhã ou dia por extenso", () => {
  assert.equal(quandoTexto(AGORA + 2 * HORA, AGORA), "hoje");
  assert.equal(quandoTexto(AGORA + 20 * HORA, AGORA), "amanhã");
  assert.match(quandoTexto(AGORA + 72 * HORA, AGORA), /dezembro|janeiro/);
});

test("sessão em 20 h: envia lembrete de 24 h a paciente e psicólogo", async () => {
  const db = criarBanco({
    agendamentos: [sessao()],
    usuarios: usuariosBase,
  });
  const { enviados, enviar } = enviadorFalso();

  const r = await executarLembretes(db, { agora: AGORA, enviar });

  assert.equal(r.enviados, 2);
  assert.deepEqual(
    enviados.map(e => e.para).sort(),
    ["paciente@exemplo.com", "psico@exemplo.com"]
  );

  const grav = db.docs.get("agendamentos/a1");

  assert.ok(grav.lembrete24hPacienteEm);
  assert.ok(grav.lembrete24hPsicologoEm);
});

test("não reenvia: segunda execução não duplica", async () => {
  const db = criarBanco({
    agendamentos: [sessao()],
    usuarios: usuariosBase,
  });
  const { enviados, enviar } = enviadorFalso();

  await executarLembretes(db, { agora: AGORA, enviar });
  const r2 = await executarLembretes(db, { agora: AGORA + 15 * 60_000, enviar });

  assert.equal(r2.enviados, 0);
  assert.equal(enviados.length, 2);
});

test("sessão em 40 min: envia o lembrete de 1 h (e não o de 24 h)", async () => {
  const db = criarBanco({
    agendamentos: [
      sessao({
        data: dataNoFuso(AGORA + 40 * 60_000),
        inicioEm: ts(AGORA + 40 * 60_000),
      }),
    ],
    usuarios: usuariosBase,
  });
  const { enviados, enviar } = enviadorFalso();

  await executarLembretes(db, { agora: AGORA, enviar });

  const grav = db.docs.get("agendamentos/a1");

  assert.equal(enviados.length, 2);
  assert.ok(grav.lembrete1hPacienteEm);
  assert.equal(grav.lembrete24hPacienteEm, undefined);
});

test("sessão em 2 h fica entre as janelas: não envia nada", async () => {
  const db = criarBanco({
    agendamentos: [
      sessao({
        data: dataNoFuso(AGORA + 2 * HORA),
        inicioEm: ts(AGORA + 2 * HORA),
      }),
    ],
    usuarios: usuariosBase,
  });
  const { enviados, enviar } = enviadorFalso();

  await executarLembretes(db, { agora: AGORA, enviar });

  assert.equal(enviados.length, 0);
});

test("ignora sessão já iniciada, não confirmada, de plantão ou sem horário", async () => {
  const db = criarBanco({
    agendamentos: [
      sessao({ id: "passada", inicioEm: ts(AGORA - HORA) }),
      sessao({ id: "cancelada", status: "cancelado" }),
      sessao({ id: "plantao", tipoAtendimento: "espontaneo" }),
      sessao({ id: "semhora", inicioEm: undefined }),
    ],
    usuarios: usuariosBase,
  });
  const { enviados, enviar } = enviadorFalso();

  await executarLembretes(db, { agora: AGORA, enviar });

  assert.equal(enviados.length, 0);
});

test("respeita quem desativou os lembretes por e-mail", async () => {
  const db = criarBanco({
    agendamentos: [sessao()],
    usuarios: {
      ...usuariosBase,
      p1: { ...usuariosBase.p1, preferencias: { lembretesEmail: false } },
    },
  });
  const { enviados, enviar } = enviadorFalso();

  await executarLembretes(db, { agora: AGORA, enviar });

  assert.deepEqual(enviados.map(e => e.para), ["psico@exemplo.com"]);
});

test("falha no envio libera a reserva para nova tentativa", async () => {
  const db = criarBanco({
    agendamentos: [sessao()],
    usuarios: usuariosBase,
  });

  const r1 = await executarLembretes(db, {
    agora: AGORA,
    enviar: async () => {
      throw new Error("SMTP fora do ar");
    },
  });

  assert.equal(r1.falhas, 2);
  assert.equal(db.docs.get("agendamentos/a1").lembrete24hPacienteEm, undefined);

  const { enviados, enviar } = enviadorFalso();
  const r2 = await executarLembretes(db, { agora: AGORA + 60_000, enviar });

  assert.equal(r2.enviados, 2);
  assert.equal(enviados.length, 2);
});

test("modo simular não envia nem grava", async () => {
  const db = criarBanco({
    agendamentos: [sessao()],
    usuarios: usuariosBase,
  });
  const { enviados, enviar } = enviadorFalso();

  const r = await executarLembretes(db, { agora: AGORA, enviar, simular: true });

  assert.equal(r.simulados, 2);
  assert.equal(enviados.length, 0);
  assert.equal(db.docs.get("agendamentos/a1").lembrete24hPacienteEm, undefined);
});

test("e-mail não traz dado clínico e usa só o primeiro nome do paciente para o profissional", () => {
  const m = montarEmail({
    papel: "psicologo",
    destinatario: "Psicólogo Teste Elora",
    outraParte: "Nicolino Stringari",
    inicioMs: AGORA + 20 * HORA,
    agoraMs: AGORA,
    urlApp: "https://elora-tcc.web.app/",
  });

  assert.match(m.texto, /sessão com Nicolino /);
  assert.doesNotMatch(m.texto, /Stringari/);
  assert.match(m.assunto, /amanhã às 11:00/);
});

test("e-mail escapa HTML do nome", () => {
  const m = montarEmail({
    papel: "paciente",
    destinatario: "<img src=x onerror=alert(1)>",
    outraParte: "Dra. <b>X</b>",
    inicioMs: AGORA + 20 * HORA,
    agoraMs: AGORA,
    urlApp: "",
  });

  assert.doesNotMatch(m.html, /<img src=x/);
  assert.doesNotMatch(m.html, /<b>X<\/b>/);
});

// ---------------------------------------------------------
// Rota HTTP
// ---------------------------------------------------------

function chamar(req, env, extra = {}) {
  let status;
  let corpo;
  const res = {
    writeHead: s => {
      status = s;
    },
    end: c => {
      corpo = JSON.parse(c);
    },
  };

  return processarLembretes(req, res, { env, ...extra }).then(() => ({
    status,
    corpo,
  }));
}

test("rota: sem segredo configurado responde 503", async () => {
  const r = await chamar(
    { method: "POST", url: "/api/tarefas/lembretes", headers: {} },
    {}
  );

  assert.equal(r.status, 503);
});

test("rota: segredo errado ou ausente responde 403", async () => {
  const env = { LEMBRETES_SEGREDO: "certo" };

  const a = await chamar(
    { method: "POST", url: "/api/tarefas/lembretes", headers: {} },
    env
  );
  const b = await chamar(
    {
      method: "POST",
      url: "/api/tarefas/lembretes",
      headers: { "x-elora-tarefa": "errado" },
    },
    env
  );

  assert.equal(a.status, 403);
  assert.equal(b.status, 403);
});

test("rota: só aceita POST", async () => {
  const r = await chamar(
    { method: "GET", url: "/api/tarefas/lembretes", headers: {} },
    { LEMBRETES_SEGREDO: "certo" }
  );

  assert.equal(r.status, 405);
});

test("rota: com segredo certo executa e devolve o resumo", async () => {
  const db = criarBanco({
    agendamentos: [sessao()],
    usuarios: usuariosBase,
  });
  const { enviados, enviar } = enviadorFalso();

  const r = await chamar(
    {
      method: "POST",
      url: "/api/tarefas/lembretes",
      headers: { "x-elora-tarefa": "certo" },
    },
    { LEMBRETES_SEGREDO: "certo" },
    { db, enviar, agora: AGORA }
  );

  assert.equal(r.status, 200);
  assert.equal(r.corpo.enviados, 2);
  assert.equal(enviados.length, 2);
});
