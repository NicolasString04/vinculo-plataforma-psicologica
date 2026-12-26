import { readFileSync } from "node:fs";
import test, { after, before, beforeEach } from "node:test";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";

// =====================================================
// Regras: diarioEvolutivo, diarioObjetivos, bloqueiosAgenda
//
// Rodar:  cd tests-regras && npm install && npm test
// (precisa de Java 11+ para o emulador do Firestore)
// =====================================================

const PACIENTE = "paciente-0001";

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-elora",
    firestore: {
      rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"),
    },
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();

  await env.withSecurityRulesDisabled(async contexto => {
    const db = contexto.firestore();

    for (const uid of ["psi1", "psi2"]) {
      await setDoc(doc(db, "usuarios", uid), { tipo: "psicologo" });
      await setDoc(doc(db, "psicologos", uid), {
        contaTeste: true,
        ativo: true,
      });
    }

    await setDoc(doc(db, "usuarios", PACIENTE), { tipo: "paciente" });

    await setDoc(doc(db, "agendamentos", "ag1"), {
      psicologoUid: "psi1",
      pacienteUid: PACIENTE,
      data: "2027-01-10",
      status: "concluido",
    });
  });
});

const como = (uid, verificado = true) =>
  env
    .authenticatedContext(uid, { email_verified: verificado })
    .firestore();

const anonimo = () => env.unauthenticatedContext().firestore();

// ---------------------------------------------------------
// Diário evolutivo
// ---------------------------------------------------------

function sessao(extra = {}) {
  return {
    psicologoUid: "psi1",
    pacienteUid: PACIENTE,
    agendamentoId: "ag1",
    data: "2027-01-10",
    evolucao: "progresso",
    resumo: "Sessão produtiva.",
    proximosPassos: "Respiração.",
    observacoes: ["Menor ansiedade"],
    criadoEm: serverTimestamp(),
    atualizadoEm: serverTimestamp(),
    ...extra,
  };
}

test("diário: psicólogo registra a sessão do próprio atendimento", async () => {
  await assertSucceeds(setDoc(doc(como("psi1"), "diarioEvolutivo", "ag1"), sessao()));
});

test("diário: o ID do registro precisa ser o do agendamento", async () => {
  await assertFails(setDoc(doc(como("psi1"), "diarioEvolutivo", "outro"), sessao()));
});

test("diário: não registra sessão de outro psicólogo nem de outro paciente", async () => {
  // psi2 tentando registrar o atendimento de psi1
  await assertFails(
    setDoc(
      doc(como("psi2"), "diarioEvolutivo", "ag1"),
      sessao({ psicologoUid: "psi2" })
    )
  );

  // psi1 apontando um paciente diferente do agendamento
  await assertFails(
    setDoc(
      doc(como("psi1"), "diarioEvolutivo", "ag1"),
      sessao({ pacienteUid: "paciente-9999" })
    )
  );
});

test("diário: a data precisa ser a do agendamento", async () => {
  await assertFails(
    setDoc(doc(como("psi1"), "diarioEvolutivo", "ag1"), sessao({ data: "2027-01-11" }))
  );
});

test("diário: rejeita campos fora do contrato", async () => {
  const ref = () => doc(como("psi1"), "diarioEvolutivo", "ag1");

  await assertFails(setDoc(ref(), sessao({ evolucao: "otima" })));
  await assertFails(setDoc(ref(), sessao({ resumo: "x".repeat(3001) })));
  await assertFails(setDoc(ref(), sessao({ proximosPassos: "x".repeat(1501) })));
  await assertFails(setDoc(ref(), sessao({ observacoes: Array(9).fill("a") })));
  await assertFails(setDoc(ref(), sessao({ observacoes: "não é lista" })));
  await assertFails(setDoc(ref(), sessao({ extra: "campo novo" })));
  await assertFails(setDoc(ref(), sessao({ data: "10/01/2027" })));
});

test("diário: exige e-mail verificado e login", async () => {
  await assertFails(
    setDoc(doc(como("psi1", false), "diarioEvolutivo", "ag1"), sessao())
  );
  await assertFails(setDoc(doc(anonimo(), "diarioEvolutivo", "ag1"), sessao()));
});

test("diário: só o autor lê; paciente, outro psicólogo e anônimo não", async () => {
  await env.withSecurityRulesDisabled(async c => {
    await setDoc(doc(c.firestore(), "diarioEvolutivo", "ag1"), {
      ...sessao(),
      criadoEm: new Date(),
      atualizadoEm: new Date(),
    });
  });

  await assertSucceeds(getDoc(doc(como("psi1"), "diarioEvolutivo", "ag1")));
  await assertFails(getDoc(doc(como("psi2"), "diarioEvolutivo", "ag1")));
  await assertFails(getDoc(doc(como(PACIENTE), "diarioEvolutivo", "ag1")));
  await assertFails(getDoc(doc(anonimo(), "diarioEvolutivo", "ag1")));
});

test("diário: listagem só dos próprios registros e com limite", async () => {
  const ok = query(
    collection(como("psi1"), "diarioEvolutivo"),
    where("psicologoUid", "==", "psi1"),
    where("pacienteUid", "==", PACIENTE),
    limit(100)
  );

  await assertSucceeds(getDocs(ok));

  // sem limite
  await assertFails(
    getDocs(
      query(
        collection(como("psi1"), "diarioEvolutivo"),
        where("psicologoUid", "==", "psi1")
      )
    )
  );

  // tentando listar os de outro psicólogo
  await assertFails(
    getDocs(
      query(
        collection(como("psi1"), "diarioEvolutivo"),
        where("psicologoUid", "==", "psi2"),
        limit(100)
      )
    )
  );
});

test("diário: não recria uma sessão já registrada (um registro por sessão)", async () => {
  await assertSucceeds(setDoc(doc(como("psi1"), "diarioEvolutivo", "ag1"), sessao()));

  // Segundo setDoc no mesmo ID cai em "update", que exige criadoEm igual.
  await assertFails(setDoc(doc(como("psi1"), "diarioEvolutivo", "ag1"), sessao()));
});

test("diário: edição preserva paciente, sessão e data", async () => {
  await assertSucceeds(setDoc(doc(como("psi1"), "diarioEvolutivo", "ag1"), sessao()));

  const ref = () => doc(como("psi1"), "diarioEvolutivo", "ag1");

  await assertSucceeds(
    updateDoc(ref(), { resumo: "Atualizado.", atualizadoEm: serverTimestamp() })
  );

  await assertFails(
    updateDoc(ref(), { pacienteUid: "paciente-9999", atualizadoEm: serverTimestamp() })
  );
  await assertFails(
    updateDoc(ref(), { data: "2027-02-01", atualizadoEm: serverTimestamp() })
  );
  await assertFails(
    updateDoc(ref(), { agendamentoId: "ag2", atualizadoEm: serverTimestamp() })
  );
});

test("diário: só o autor edita e exclui", async () => {
  await assertSucceeds(setDoc(doc(como("psi1"), "diarioEvolutivo", "ag1"), sessao()));

  await assertFails(
    updateDoc(doc(como("psi2"), "diarioEvolutivo", "ag1"), {
      resumo: "invasão",
      atualizadoEm: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(como("psi2"), "diarioEvolutivo", "ag1")));
  await assertFails(deleteDoc(doc(como(PACIENTE), "diarioEvolutivo", "ag1")));

  await assertSucceeds(deleteDoc(doc(como("psi1"), "diarioEvolutivo", "ag1")));
});

// ---------------------------------------------------------
// Objetivos do diário
// ---------------------------------------------------------

function objetivo(extra = {}) {
  return {
    psicologoUid: "psi1",
    pacienteUid: PACIENTE,
    titulo: "Reduzir a ansiedade no trabalho",
    status: "andamento",
    criadoEm: serverTimestamp(),
    atualizadoEm: serverTimestamp(),
    ...extra,
  };
}

test("objetivos: cria, muda situação e exclui (autor)", async () => {
  const ref = doc(como("psi1"), "diarioObjetivos", "o1");

  await assertSucceeds(setDoc(ref, objetivo()));
  await assertSucceeds(
    updateDoc(ref, { status: "alcancado", atualizadoEm: serverTimestamp() })
  );
  await assertSucceeds(deleteDoc(ref));
});

test("objetivos: rejeita título vazio/longo, situação inválida e autoria alheia", async () => {
  const ref = () => doc(como("psi1"), "diarioObjetivos", "o1");

  await assertFails(setDoc(ref(), objetivo({ titulo: "" })));
  await assertFails(setDoc(ref(), objetivo({ titulo: "x".repeat(161) })));
  await assertFails(setDoc(ref(), objetivo({ status: "feito" })));
  await assertFails(setDoc(ref(), objetivo({ psicologoUid: "psi2" })));
});

test("objetivos: outro psicólogo e paciente não leem nem alteram", async () => {
  await assertSucceeds(setDoc(doc(como("psi1"), "diarioObjetivos", "o1"), objetivo()));

  await assertFails(getDoc(doc(como("psi2"), "diarioObjetivos", "o1")));
  await assertFails(getDoc(doc(como(PACIENTE), "diarioObjetivos", "o1")));
  await assertFails(deleteDoc(doc(como("psi2"), "diarioObjetivos", "o1")));
});

// ---------------------------------------------------------
// Dias bloqueados
// ---------------------------------------------------------

function bloqueio(dias = { "2027-01-10": { lembrete: "Viagem" } }, extra = {}) {
  return {
    psicologoUid: "psi1",
    dias,
    atualizadoEm: serverTimestamp(),
    ...extra,
  };
}

test("bloqueios: o psicólogo grava e lê o próprio documento", async () => {
  const ref = doc(como("psi1"), "bloqueiosAgenda", "psi1");

  await assertSucceeds(setDoc(ref, bloqueio()));
  await assertSucceeds(getDoc(ref));
});

test("bloqueios: ninguém mexe no documento de outro psicólogo", async () => {
  await assertFails(setDoc(doc(como("psi2"), "bloqueiosAgenda", "psi1"), bloqueio()));

  await assertSucceeds(setDoc(doc(como("psi1"), "bloqueiosAgenda", "psi1"), bloqueio()));

  await assertFails(getDoc(doc(como("psi2"), "bloqueiosAgenda", "psi1")));
  await assertFails(getDoc(doc(como(PACIENTE), "bloqueiosAgenda", "psi1")));
  await assertFails(getDoc(doc(anonimo(), "bloqueiosAgenda", "psi1")));
});

test("bloqueios: não aceita psicologoUid diferente nem campos extras", async () => {
  const ref = () => doc(como("psi1"), "bloqueiosAgenda", "psi1");

  await assertFails(setDoc(ref(), bloqueio(undefined, { psicologoUid: "psi2" })));
  await assertFails(setDoc(ref(), bloqueio(undefined, { extra: 1 })));
});

test("bloqueios: limite de 366 dias e documento não pode ser apagado", async () => {
  const muitos = {};

  for (let i = 0; i < 367; i++) {
    muitos[`d${i}`] = { lembrete: "" };
  }

  const ref = () => doc(como("psi1"), "bloqueiosAgenda", "psi1");

  await assertFails(setDoc(ref(), bloqueio(muitos)));

  await assertSucceeds(setDoc(ref(), bloqueio()));
  await assertFails(deleteDoc(ref()));
});

test("bloqueios: exige e-mail verificado", async () => {
  await assertFails(
    setDoc(doc(como("psi1", false), "bloqueiosAgenda", "psi1"), bloqueio())
  );
});
