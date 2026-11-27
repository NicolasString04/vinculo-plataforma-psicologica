import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../firebase";

// ELORA — SINCRONIZAÇÃO DAS AVALIAÇÕES
// A ausência só é confirmada por uma resposta do servidor.
// Não usar o cache para declarar uma avaliação pendente.

export default function useAvaliacoesAtendimentos(
  uid,
  perfil,
  atendimentos = []
) {
  const campo =
    perfil === "psicologo"
      ? "psicologoUid"
      : "pacienteUid";

  const colecao =
    perfil === "psicologo"
      ? "avaliacoesPsicologo"
      : "avaliacoesPaciente";

  const autorizado = Boolean(
    uid &&
    auth.currentUser?.uid === uid &&
    auth.currentUser.emailVerified &&
    ["paciente", "psicologo"].includes(perfil)
  );

  const ids = autorizado
    ? [
        ...new Set(
          atendimentos
            .filter(
              (item) =>
                item.status === "concluido" &&
                item[campo] === uid &&
                typeof item.id === "string" &&
                item.id &&
                !item.id.includes("/") &&
                item.id.length <= 128 &&
                item.id !== "demo" &&
                !item.id.startsWith("demo-")
            )
            .map((item) => item.id)
        ),
      ].sort()
    : [];

  const chave = JSON.stringify([uid, perfil, ids]);

  const [consulta, setConsulta] = useState({
    chave: "",
    porId: {},
  });

  useEffect(() => {
    const [
      uidConsulta,
      perfilConsulta,
      idsConsulta,
    ] = JSON.parse(chave);

    let ativo = true;

    setConsulta({
      chave,
      porId: {},
    });

    if (
      !autorizado ||
      auth.currentUser?.uid !== uidConsulta
    ) {
      return;
    }

    const atualizar = (id, registro) => {
      if (
        !ativo ||
        auth.currentUser?.uid !== uidConsulta
      ) {
        return;
      }

      setConsulta((anterior) =>
        anterior.chave === chave
          ? {
              chave,
              porId: {
                ...anterior.porId,
                [id]: registro,
              },
            }
          : anterior
      );
    };

    const parar = idsConsulta.map((id) => {
      try {
        return onSnapshot(
          doc(db, colecao, id),

          {
            includeMetadataChanges: true,
          },

          (snapshot) => {
            if (
              snapshot.metadata.hasPendingWrites ||
              snapshot.metadata.fromCache
            ) {
              atualizar(id, {
                estado: "verificar",
              });

              return;
            }

            if (!snapshot.exists()) {
              atualizar(id, {
                estado: "pendente",
              });

              return;
            }

            const dados = snapshot.data();

            if (
              dados[campo] !== uidConsulta ||
              dados.agendamentoId !== id
            ) {
              atualizar(id, {
                estado: "erro",
              });

              return;
            }

            atualizar(
              id,

              perfilConsulta === "psicologo"
                ? {
                    estado: "enviado",
                    comparecimento: dados.comparecimento,
                    resultadoSessao: dados.resultadoSessao,
                    continuidade: dados.continuidade,
                    retorno: dados.retorno,
                  }
                : {
                    estado: "enviado",
                  }
            );
          },

          () =>
            atualizar(id, {
              estado: "erro",
            })
        );
      } catch {
        atualizar(id, {
          estado: "erro",
        });

        return () => {};
      }
    });

    return () => {
      ativo = false;

      parar.forEach((cancelar) => cancelar());
    };
  }, [chave, autorizado, colecao, campo]);

  const porId =
    autorizado && consulta.chave === chave
      ? consulta.porId
      : {};

  return {
    porId,

    total: ids.length,

    pendentes: ids.filter(
      (id) => porId[id]?.estado === "pendente"
    ).length,

    enviados: ids.filter(
      (id) => porId[id]?.estado === "enviado"
    ).length,

    naoVerificados: ids.filter(
      (id) =>
        !["pendente", "enviado"].includes(
          porId[id]?.estado
        )
    ).length,
  };
}