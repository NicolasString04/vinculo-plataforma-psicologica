import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../firebase";

// Foto do perfil em tempo real (usuarios/{uid}.fotoURL),
// para aparecer em qualquer cabeçalho assim que for trocada.
export default function useFotoPerfil(uid) {
  const [foto, setFoto] = useState("");

  useEffect(() => {
    if (!uid) return undefined;

    setFoto(auth.currentUser?.photoURL || "");

    return onSnapshot(
      doc(db, "usuarios", uid),
      (snap) => {
        const url = snap.data()?.fotoURL;
        if (typeof url === "string") setFoto(url);
      },
      () => {}
    );
  }, [uid]);

  return foto;
}
