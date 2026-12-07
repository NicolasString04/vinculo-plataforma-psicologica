import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  query,
  setDoc,
  where,
} from "firebase/firestore";

import {
  auth,
  db,
} from "../firebase";

// =====================================================
// ELORA — CONTROLE DE ACESSO A PACIENTES
// BETA 0.1
// =====================================================

const ESTADOS_PERMITIDOS = [
  "solicitado",
  "confirmado",
  "concluido",
];

const ESTADOS_VINCULADOS = [
  "confirmado",
  "concluido",
];

// =====================================================
// VALIDAR ACESSO AO ÍNDICE DO PACIENTE
// =====================================================

export async function autorizarIndicePaciente(
  agendamento
) {
  const usuario = auth.currentUser;

  const uid = usuario?.uid;

  if (
    !uid ||

    !usuario.emailVerified ||

    !agendamento?.id ||

    agendamento.psicologoUid !== uid ||

    !agendamento.pacienteUid ||

    !ESTADOS_PERMITIDOS.includes(
      agendamento.status
    )
  ) {
    throw new Error(
      "Atendimento não autoriza acesso ao paciente."
    );
  }

  const referencia = doc(
    db,

    "acessosPacientesBeta",

    uid,

    "pacientes",

    agendamento.pacienteUid
  );

  // O Firestore valida novamente o agendamento.
  // O frontend não consegue inventar um vínculo.

  await setDoc(referencia, {
    agendamentoId: agendamento.id,
  });
}

// =====================================================
// CONSULTAR PACIENTE DO ATENDIMENTO
// =====================================================

export async function lerPacienteDoAtendimento(
  agendamento
) {
  await autorizarIndicePaciente(
    agendamento
  );

  return getDocFromServer(
    doc(
      db,

      "pacientesBusca",

      agendamento.pacienteUid
    )
  );
}

// =====================================================
// NORMALIZAÇÃO DE NOMES
// =====================================================

function normalizar(valor = "") {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// =====================================================
// BUSCAR PACIENTES VINCULADOS AO PROFISSIONAL
// =====================================================

export async function buscarPacientesVinculados(
  termo = ""
) {
  const usuario = auth.currentUser;

  const uid = usuario?.uid;

  if (
    !uid ||
    !usuario.emailVerified
  ) {
    return [];
  }

  const resposta = await getDocsFromServer(
    query(
      collection(
        db,
        "agendamentos"
      ),

      where(
        "psicologoUid",
        "==",
        uid
      ),

      limit(100)
    )
  );

  const porPaciente = new Map();

  for (const documento of resposta.docs) {
    const atendimento = {
      ...documento.data(),

      id: documento.id,
    };

    if (
      atendimento.pacienteUid &&

      ESTADOS_VINCULADOS.includes(
        atendimento.status
      )
    ) {
      porPaciente.set(
        atendimento.pacienteUid,

        atendimento
      );
    }
  }

  const resultado = [];

  const lista = [
    ...porPaciente.values(),
  ];

  // Processamento em pequenos lotes.

  for (
    let i = 0;
    i < lista.length;
    i += 10
  ) {
    const lote =
      await Promise.allSettled(
        lista
          .slice(i, i + 10)

          .map(async atendimento => {
            const registro =
              await lerPacienteDoAtendimento(
                atendimento
              );

            if (!registro.exists()) {
              return null;
            }

            return {
              id: registro.id,

              uid: registro.id,

              nome:
                registro.data().nome ||
                "Paciente",

              fotoURL: "",

              atendimentoAceito: true,

              status: "recentes",
            };
          })
      );

    for (const item of lote) {
      if (
        item.status === "fulfilled" &&

        item.value
      ) {
        resultado.push(
          item.value
        );
      }
    }
  }

  return resultado

    .filter(
      paciente =>
        normalizar(paciente.nome)
          .includes(normalizar(termo))
    )

    .sort(
      (a, b) =>
        a.nome.localeCompare(
          b.nome,
          "pt-BR"
        )
    )

    .slice(0, 15);
}