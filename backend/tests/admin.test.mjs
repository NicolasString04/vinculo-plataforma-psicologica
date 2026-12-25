import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";

import { processarAdmin } from "../admin.mjs";

// -----------------------------------------------------
// Dublês mínimos de Firebase Admin
// -----------------------------------------------------

const t = (milissegundos) => ({
  toDate: () => new Date(milissegundos),
  toMillis: () => milissegundos,
});

function criarBanco(dados) {
  const escritas = [];

  function consulta(nome, filtros = [], ordem = null, max = Infinity) {
    const linhas = () => {
      let r = (dados[nome] ?? []).filter((d) =>
        filtros.every(([c, op, v]) => {
          if (op === "in") return v.includes(d[c]);
          if (op === ">=") return d[c]?.toMillis() >= v.toMillis();
          return d[c] === v;
        })
      );

      if (ordem) {
        r = [...r].sort(
          (a, b) => b[ordem].toMillis() - a[ordem].toMillis()
        );
      }

      return r.slice(0, max);
    };

    const docs = () =>
      linhas().map((d) => ({ id: d.id, data: () => d }));

    return {
      where: (c, op, v) =>
        consulta(nome, [...filtros, [c, op, v]], ordem, max),
      select: () => consulta(nome, filtros, ordem, max),
      orderBy: (c) => consulta(nome, filtros, c, max),
      limit: (n) => consulta(nome, filtros, ordem, n),

      count: () => ({
        get: async () => ({
          data: () => ({ count: linhas().length }),
        }),
      }),

      get: async () => ({ docs: docs() }),

      doc: (id) => ({
        nome,
        id,
        get: async () => {
          const d = (dados[nome] ?? []).find((x) => x.id === id);
          return { exists: !!d, id, data: () => d };
        },
        set: async (v) => escritas.push(["set", nome, v]),
        update: async (v) => escritas.push(["update", nome, id, v]),
      }),
    };
  }

  return {
    escritas,
    collection: (n) => consulta(n),
    collectionGroup: (n) => consulta(n),

    getAll: async (...args) => {
      args.pop(); // opções (fieldMask)
      return args.map((ref) => {
        const d = (dados[ref.nome] ?? []).find((x) => x.id === ref.id);
        return { exists: !!d, id: ref.id, data: () => d ?? {} };
      });
    },

    runTransaction: async (fn) =>
      fn({
        get: async (ref) => {
          const d = (dados[ref.nome] ?? []).find((x) => x.id === ref.id);
          return { exists: !!d, data: () => d };
        },
        update: (ref, v) =>
          escritas.push(["update", ref.nome, ref.id, v]),
        set: (ref, v) =>
          escritas.push(["set", ref.nome, v]),
      }),
  };
}

function criarAuth() {
  const chamadas = [];

  return {
    chamadas,

    verifyIdToken: async (token) => {
      if (token === "admin")
        return { uid: "adm1", admin: true, email_verified: true };
      if (token === "comum")
        return { uid: "u1", email_verified: true };
      throw new Error("token inválido");
    },

    getUsers: async (ids) => ({
      users: ids
        .filter((i) => i.uid === "pac222")
        .map((i) => ({ uid: i.uid, disabled: true })),
    }),

    updateUser: async (uid, v) => chamadas.push(["updateUser", uid, v]),
    revokeRefreshTokens: async (uid) =>
      chamadas.push(["revoke", uid]),

    listUsers: async () => ({
      users: [
        { uid: "adm1", email: "a@x.com", customClaims: { admin: true }, emailVerified: true },
        { uid: "u1", email: "b@x.com", customClaims: {}, emailVerified: true },
      ],
    }),

    getUserByEmail: async (email) => {
      if (email === "b@x.com")
        return { uid: "u1", email, customClaims: { foo: 1 } };
      if (email === "a@x.com")
        return { uid: "adm1", email, customClaims: { admin: true } };
      throw new Error("not found");
    },

    setCustomUserClaims: async (uid, claims) =>
      chamadas.push(["claims", uid, claims]),
  };
}

async function chamar(db, auth, { metodo = "GET", url, token, corpo }) {
  const req = Readable.from(
    corpo ? [Buffer.from(JSON.stringify(corpo))] : []
  );
  req.method = metodo;
  req.url = url;
  req.headers = token
    ? { authorization: `Bearer ${token}` }
    : {};

  let status;
  let texto = "";
  const res = {
    writeHead: (s) => (status = s),
    end: (x) => (texto = x),
  };

  await processarAdmin(req, res, { auth, db });
  return { status, corpo: JSON.parse(texto) };
}

const agora = Date.now();

const base = () => ({
  usuarios: [
    { id: "pac111", tipo: "paciente", nome: "Maria Souza Lima", email: "m@x.com", criadoEm: t(agora - 1000) },
    { id: "pac222", tipo: "paciente", nome: "João Pereira", email: "j@x.com", criadoEm: t(agora - 5000) },
    { id: "psi123", tipo: "psicologo", nome: "Ana Paula Reis" },
  ],
  psicologos: [
    {
      id: "psi123",
      nomePublico: "Ana",
      crp: "06/1",
      statusVerificacao: "pendente",
      ativo: true,
      contaTeste: true,
      especialidades: ["Ansiedade"],
      criadoEm: t(agora - 2000),
    },
    {
      id: "psi456",
      nomePublico: "Beto",
      crp: "06/2",
      statusVerificacao: "aprovado",
      ativo: false,
      criadoEm: t(agora - 3000),
    },
  ],
  agendamentos: [
    { id: "ag1", status: "encerrado", psicologoUid: "psi123", pacienteUid: "pac111", criadoEm: t(agora - 1000) },
    { id: "ag2", status: "cancelado", psicologoUid: "psi123", pacienteUid: "pac222", criadoEm: t(agora - 2 * 86400000) },
  ],
  reportes: [
    { id: "rep0000001", tipo: "bug", titulo: "Erro na agenda", descricao: "Não abre", status: "novo", criadoEm: t(agora - 500) },
  ],
  relatorios: [{ sigiloso: "nunca lido" }],
});

const POST = { metodo: "POST", token: "admin" };

test("sem token: 401", async () => {
  const r = await chamar(criarBanco(base()), criarAuth(), { url: "/api/admin/resumo" });
  assert.equal(r.status, 401);
});

test("usuário comum: 403 em leitura e escrita", async () => {
  const db = criarBanco(base());
  const a = await chamar(db, criarAuth(), { url: "/api/admin/resumo", token: "comum" });
  const b = await chamar(db, criarAuth(), {
    metodo: "POST",
    url: "/api/admin/pacientes/status",
    token: "comum",
    corpo: { uid: "pac111", acao: "bloquear" },
  });
  assert.equal(a.status, 403);
  assert.equal(b.status, 403);
  assert.equal(db.escritas.length, 0);
});

test("resumo: contagens, série, atividade e sem conteúdo clínico", async () => {
  const r = await chamar(criarBanco(base()), criarAuth(), {
    url: "/api/admin/resumo",
    token: "admin",
  });

  assert.equal(r.status, 200);
  assert.equal(r.corpo.pacientes, 2);
  assert.equal(r.corpo.psicologos.total, 2);
  assert.equal(r.corpo.psicologos.pendentes, 1);
  assert.equal(r.corpo.psicologos.suspensos, 1);
  assert.equal(r.corpo.agendamentos.total, 2);
  assert.equal(r.corpo.agendamentos.realizados, 1);
  assert.equal(r.corpo.reportesNovos, 1);
  assert.equal(r.corpo.serieAtendimentos.length, 30);
  assert.equal(
    r.corpo.serieAtendimentos.reduce((s, d) => s + d.total, 0),
    2
  );
  assert.ok(r.corpo.atividade.length > 0);
  assert.ok(!JSON.stringify(r.corpo).includes("nunca lido"));
});

test("psicólogos: lista com perfil público e bloqueio", async () => {
  const r = await chamar(criarBanco(base()), criarAuth(), {
    url: "/api/admin/psicologos",
    token: "admin",
  });

  assert.equal(r.status, 200);
  assert.equal(r.corpo.psicologos.length, 2);
  assert.deepEqual(r.corpo.psicologos[0].especialidades, ["Ansiedade"]);
  assert.ok(!("cpf" in r.corpo.psicologos[0]));
});

test("psicólogos: aprovar grava alteração e auditoria", async () => {
  const db = criarBanco(base());
  const r = await chamar(db, criarAuth(), {
    ...POST,
    url: "/api/admin/psicologos/status",
    corpo: { uid: "psi123", acao: "aprovar" },
  });

  assert.equal(r.status, 200);
  const upd = db.escritas.find((e) => e[0] === "update");
  assert.equal(upd[3].statusVerificacao, "aprovado");
  assert.equal(upd[3].verificadoPor, "adm1");
  const aud = db.escritas.find((e) => e[0] === "set");
  assert.equal(aud[2].acao, "aprovar");
});

test("psicólogos: bloquear também desativa o login", async () => {
  const db = criarBanco(base());
  const auth = criarAuth();
  const r = await chamar(db, auth, {
    ...POST,
    url: "/api/admin/psicologos/status",
    corpo: { uid: "psi123", acao: "bloquear" },
  });

  assert.equal(r.status, 200);
  assert.deepEqual(auth.chamadas[0], ["updateUser", "psi123", { disabled: true }]);
  assert.deepEqual(auth.chamadas[1], ["revoke", "psi123"]);
  const upd = db.escritas.find((e) => e[0] === "update");
  assert.equal(upd[3].ativo, false);
  assert.ok(!("_bloqueio" in upd[3]));
});

test("psicólogos: ação inválida, inexistente e a si mesmo", async () => {
  const db = criarBanco(base());
  const corpo = (c) => ({ ...POST, url: "/api/admin/psicologos/status", corpo: c });

  assert.equal((await chamar(db, criarAuth(), corpo({ uid: "psi123", acao: "apagar" }))).status, 400);
  assert.equal((await chamar(db, criarAuth(), corpo({ uid: "naoexiste1", acao: "aprovar" }))).status, 404);
  assert.equal((await chamar(db, criarAuth(), corpo({ uid: "adm1xx", acao: "bloquear" }))).status, 404);
});

test("pacientes: lista ordenada com bloqueio e sem CPF", async () => {
  const r = await chamar(criarBanco(base()), criarAuth(), {
    url: "/api/admin/pacientes",
    token: "admin",
  });

  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo.pacientes.map((p) => p.uid), ["pac111", "pac222"]);
  assert.equal(r.corpo.pacientes[1].bloqueado, true);
  assert.equal(r.corpo.pacientes[0].bloqueado, false);
});

test("pacientes: bloquear usa o Authentication e audita", async () => {
  const db = criarBanco(base());
  const auth = criarAuth();
  const r = await chamar(db, auth, {
    ...POST,
    url: "/api/admin/pacientes/status",
    corpo: { uid: "pac111", acao: "bloquear" },
  });

  assert.equal(r.status, 200);
  assert.deepEqual(auth.chamadas[0], ["updateUser", "pac111", { disabled: true }]);
  assert.ok(db.escritas.some((e) => e[0] === "set" && e[2].alvo === "paciente"));
});

test("pacientes: não bloqueia psicólogo por essa rota", async () => {
  const r = await chamar(criarBanco(base()), criarAuth(), {
    ...POST,
    url: "/api/admin/pacientes/status",
    corpo: { uid: "psi123", acao: "bloquear" },
  });
  assert.equal(r.status, 404);
});

test("reportes: lista e muda situação", async () => {
  const db = criarBanco(base());
  const lista = await chamar(db, criarAuth(), { url: "/api/admin/reportes", token: "admin" });
  assert.equal(lista.corpo.reportes[0].titulo, "Erro na agenda");

  const r = await chamar(db, criarAuth(), {
    ...POST,
    url: "/api/admin/reportes/status",
    corpo: { id: "rep0000001", status: "resolvido" },
  });
  assert.equal(r.status, 200);
  assert.equal(db.escritas.find((e) => e[0] === "update")[3].status, "resolvido");

  const ruim = await chamar(db, criarAuth(), {
    ...POST,
    url: "/api/admin/reportes/status",
    corpo: { id: "rep0000001", status: "qualquer" },
  });
  assert.equal(ruim.status, 400);
});

test("atendimentos: nome do paciente abreviado", async () => {
  const r = await chamar(criarBanco(base()), criarAuth(), {
    url: "/api/admin/atendimentos",
    token: "admin",
  });

  assert.equal(r.status, 200);
  const a = r.corpo.atendimentos.find((x) => x.id === "ag1");
  assert.equal(a.paciente, "Maria L.");
  assert.equal(a.psicologo, "Ana Paula Reis");
});

test("admins: lista, concede, e impede remover a si mesmo", async () => {
  const db = criarBanco(base());

  const lista = await chamar(db, criarAuth(), { url: "/api/admin/admins", token: "admin" });
  assert.deepEqual(lista.corpo.admins.map((a) => a.email), ["a@x.com"]);

  const auth = criarAuth();
  const ok = await chamar(db, auth, {
    ...POST,
    url: "/api/admin/admins/alterar",
    corpo: { email: "B@x.com", acao: "conceder" },
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(auth.chamadas[0], ["claims", "u1", { foo: 1, admin: true }]);

  const si = await chamar(db, criarAuth(), {
    ...POST,
    url: "/api/admin/admins/alterar",
    corpo: { email: "a@x.com", acao: "remover" },
  });
  assert.equal(si.status, 400);

  const naoExiste = await chamar(db, criarAuth(), {
    ...POST,
    url: "/api/admin/admins/alterar",
    corpo: { email: "z@x.com", acao: "conceder" },
  });
  assert.equal(naoExiste.status, 404);
});

test("rota desconhecida: 404", async () => {
  const r = await chamar(criarBanco(base()), criarAuth(), {
    url: "/api/admin/outra",
    token: "admin",
  });
  assert.equal(r.status, 404);
});
