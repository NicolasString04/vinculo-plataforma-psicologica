import {
  doc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import { auth, db } from "../firebase";

const COLECAO = "bloqueiosAgenda";

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

export const LIMITE_LEMBRETE = 80;

function exigirProfissional(uid) {
  const usuario = auth.currentUser;

  if (!usuario || usuario.uid !== uid || !usuario.emailVerified) {
    throw new Error(
      "Entre em uma conta profissional com e-mail confirmado."
    );
  }
}

// Retorna { "AAAA-MM-DD": { lembrete: "..." } }
export async function carregarBloqueios(uid) {
  exigirProfissional(uid);

  const snap = await getDocFromServer(doc(db, COLECAO, uid));

  if (!snap.exists()) return {};

  const dias = snap.data().dias;
  const limpo = {};

  if (dias && typeof dias === "object") {
    for (const [data, valor] of Object.entries(dias)) {
      if (DATA_ISO.test(data) && valor) {
        limpo[data] = {
          lembrete:
            typeof valor.lembrete === "string"
              ? valor.lembrete
              : "",
        };
      }
    }
  }

  return limpo;
}

// Substitui o conjunto completo de bloqueios.
export async function salvarBloqueios(uid, dias) {
  exigirProfissional(uid);

  const documento = {};

  for (const [data, valor] of Object.entries(dias || {})) {
    if (!DATA_ISO.test(data)) continue;

    documento[data] = {
      lembrete: String(valor?.lembrete || "")
        .trim()
        .slice(0, LIMITE_LEMBRETE),
    };
  }

  await setDoc(doc(db, COLECAO, uid), {
    psicologoUid: uid,
    dias: documento,
    atualizadoEm: serverTimestamp(),
  });

  return documento;
}
