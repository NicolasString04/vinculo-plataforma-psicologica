import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";

import { auth, db } from "../firebase";

// Diário evolutivo: registros clínicos PRIVADOS do psicólogo.
// O paciente não tem acesso (ver firestore.rules).

export const NIVEIS_EVOLUCAO = [
  { id: "atencao", rotulo: "Requer atenção", valor: 1 },
  { id: "estavel", rotulo: "Estável", valor: 2 },
  { id: "progresso", rotulo: "Em progresso", valor: 3 },
  { id: "moderada", rotulo: "Evolução moderada", valor: 4 },
  { id: "positiva", rotulo: "Evolução positiva", valor: 5 },
];

export const STATUS_OBJETIVO = [
  { id: "andamento", rotulo: "Em andamento" },
  { id: "alcancado", rotulo: "Alcançado" },
  { id: "pausado", rotulo: "Pausado" },
];

export const LIMITES = {
  resumo: 3000,
  proximosPassos: 1500,
  observacao: 120,
  observacoes: 8,
  objetivo: 160,
};

function uidAtual() {
  const uid = auth.currentUser?.uid;

  if (!uid) throw new Error("Sessão expirada. Entre novamente.");

  return uid;
}

function escutar(colecao, pacienteUid, aoMudar, aoErro) {
  const uid = uidAtual();

  return onSnapshot(
    query(
      collection(db, colecao),
      where("psicologoUid", "==", uid),
      where("pacienteUid", "==", pacienteUid),
      limit(100)
    ),
    snap =>
      aoMudar(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    aoErro
  );
}

export const escutarSessoes = (pacienteUid, aoMudar, aoErro) =>
  escutar("diarioEvolutivo", pacienteUid, aoMudar, aoErro);

export const escutarObjetivos = (pacienteUid, aoMudar, aoErro) =>
  escutar("diarioObjetivos", pacienteUid, aoMudar, aoErro);

function limparSessao(d) {
  return {
    data: d.data,
    evolucao: d.evolucao,
    resumo: String(d.resumo || "").trim().slice(0, LIMITES.resumo),
    proximosPassos: String(d.proximosPassos || "")
      .trim()
      .slice(0, LIMITES.proximosPassos),
    observacoes: (d.observacoes || [])
      .map(o => String(o).trim().slice(0, LIMITES.observacao))
      .filter(Boolean)
      .slice(0, LIMITES.observacoes),
  };
}

export async function salvarSessao(pacienteUid, dados, id = null) {
  const uid = uidAtual();
  const limpo = limparSessao(dados);

  if (id) {
    await updateDoc(doc(db, "diarioEvolutivo", id), {
      ...limpo,
      atualizadoEm: serverTimestamp(),
    });

    return id;
  }

  const ref = await addDoc(collection(db, "diarioEvolutivo"), {
    psicologoUid: uid,
    pacienteUid,
    ...limpo,
    criadoEm: serverTimestamp(),
    atualizadoEm: serverTimestamp(),
  });

  return ref.id;
}

export const excluirSessao = id =>
  deleteDoc(doc(db, "diarioEvolutivo", id));

export async function criarObjetivo(pacienteUid, titulo) {
  const uid = uidAtual();

  await addDoc(collection(db, "diarioObjetivos"), {
    psicologoUid: uid,
    pacienteUid,
    titulo: String(titulo).trim().slice(0, LIMITES.objetivo),
    status: "andamento",
    criadoEm: serverTimestamp(),
    atualizadoEm: serverTimestamp(),
  });
}

export const mudarStatusObjetivo = (id, status) =>
  updateDoc(doc(db, "diarioObjetivos", id), {
    status,
    atualizadoEm: serverTimestamp(),
  });

export const excluirObjetivo = id =>
  deleteDoc(doc(db, "diarioObjetivos", id));
