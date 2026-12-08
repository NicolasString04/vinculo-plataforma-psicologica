import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  onSnapshot,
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
// BETA 0.3 — ACOMPANHAMENTO PSICOLÓGICO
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

const ESTADOS_ACOMPANHAMENTO = [
  "ativo",
  "pendente",
];

// =====================================================
// UTILITÁRIOS
// =====================================================

function normalizar(valor = "") {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function validarSessao(uid) {
  const usuario = auth.currentUser;

  if (
    !usuario ||
    !usuario.emailVerified ||
    usuario.uid !== uid
  ) {
    throw new Error(
      "Entre na sua conta com e-mail confirmado."
    );
  }

  return usuario;
}

function timestamp(valor) {
  const numero = valor?.toMillis?.();

  return Number.isFinite(numero)
    ? numero
    : 0;
}

function formatarSessao(atendimento) {
  if (!atendimento) {
    return "";
  }

  const inicio = timestamp(
    atendimento.inicioEm
  );

  if (!inicio) {
    return "";
  }

  return new Intl.DateTimeFormat(
    "pt-BR",
    {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "America/Sao_Paulo",
    }
  ).format(
    new Date(inicio)
  );
}

function documentos(snapshot) {
  return snapshot.docs.map(registro => ({
    ...registro.data(),

    id: registro.id,
  }));
}

// =====================================================
// AUTORIZAR ÍNDICE DO PACIENTE
//
// Preserva a autorização já utilizada na BETA 0.2.1.
// O acompanhamento não substitui a comprovação
// de um atendimento autorizado.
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
  const uid = auth.currentUser?.uid;

  validarSessao(uid);

  await autorizarIndicePaciente(
    agendamento
  );

  validarSessao(uid);

  const registro = await getDocFromServer(
    doc(
      db,
      "pacientesBusca",
      agendamento.pacienteUid
    )
  );

  validarSessao(uid);

  return registro;
}

// =====================================================
// CONSULTAS DO PROFISSIONAL
// =====================================================

function consultaAtendimentos(uid) {
  return query(
    collection(
      db,
      "agendamentos"
    ),

    where(
      "psicologoUid",
      "==",
      uid
    ),

    where(
      "status",
      "in",
      ESTADOS_PERMITIDOS
    ),

    limit(100)
  );
}

function consultaAcompanhamentos(
  uid,
  status
) {
  return query(
    collection(
      db,
      "acompanhamentos"
    ),

    where(
      "psicologoUid",
      "==",
      uid
    ),

    where(
      "status",
      "==",
      status
    ),

    limit(100)
  );
}

// =====================================================
// CONSULTAR IDENTIDADE DO PACIENTE
//
// Somente nome e informações públicas do índice.
//
// Nenhuma informação clínica é consultada aqui.
// =====================================================

async function consultarIdentidade(
  uid,
  pacienteUid,
  atendimento,
  acompanhamento
) {
  validarSessao(uid);

  let registro;

  try {
    if (atendimento) {
      registro =
        await lerPacienteDoAtendimento(
          atendimento
        );

    } else if (
      acompanhamento &&
      acompanhamento.psicologoUid === uid &&
      acompanhamento.pacienteUid === pacienteUid &&
      ESTADOS_ACOMPANHAMENTO.includes(
        acompanhamento.status
      )
    ) {
      registro = await getDocFromServer(
        doc(
          db,
          "pacientesBusca",
          pacienteUid
        )
      );
    }

    validarSessao(uid);

    if (registro?.exists()) {
      const dados = registro.data();

      return {
        nome:
          dados.nome ||
          "Paciente da Elora",

        // Preservar a política anterior:
        // não carregar fotos privadas pelo índice.

        fotoURL: "",

        identidadeDisponivel: true,
      };
    }

  } catch {
    validarSessao(uid);

    // Quando existe vínculo, tentar somente
    // a leitura autorizada do índice básico.

    if (
      atendimento &&
      acompanhamento &&
      acompanhamento.psicologoUid === uid
    ) {
      try {
        const alternativa =
          await getDocFromServer(
            doc(
              db,
              "pacientesBusca",
              pacienteUid
            )
          );

        validarSessao(uid);

        if (alternativa.exists()) {
          return {
            nome:
              alternativa.data().nome ||
              "Paciente da Elora",

            fotoURL: "",

            identidadeDisponivel: true,
          };
        }

      } catch {
        validarSessao(uid);
      }
    }
  }

  return {
    nome: "Paciente da Elora",

    fotoURL: "",

    identidadeDisponivel: false,
  };
}

// =====================================================
// AGRUPAR ATENDIMENTOS E ACOMPANHAMENTOS
// =====================================================

async function montarPacientes(
  uid,
  atendimentos = [],
  acompanhamentos = []
) {
  validarSessao(uid);

  const porPaciente = new Map();

  function obter(pacienteUid) {
    if (!porPaciente.has(pacienteUid)) {
      porPaciente.set(pacienteUid, {
        pacienteUid,

        atendimentos: [],

        acompanhamento: null,
      });
    }

    return porPaciente.get(
      pacienteUid
    );
  }

  // ===================================================
  // ATENDIMENTOS AUTORIZADOS
  // ===================================================

  for (const atendimento of atendimentos) {
    if (
      atendimento.psicologoUid !== uid ||
      !atendimento.pacienteUid ||
      !ESTADOS_PERMITIDOS.includes(
        atendimento.status
      )
    ) {
      continue;
    }

    obter(
      atendimento.pacienteUid
    ).atendimentos.push(
      atendimento
    );
  }

  // ===================================================
  // VÍNCULOS REAIS
  // ===================================================

  for (const acompanhamento of acompanhamentos) {
    if (
      acompanhamento.psicologoUid !== uid ||
      !acompanhamento.pacienteUid ||
      !ESTADOS_ACOMPANHAMENTO.includes(
        acompanhamento.status
      )
    ) {
      continue;
    }

    const paciente = obter(
      acompanhamento.pacienteUid
    );

    const anterior =
      paciente.acompanhamento;

    if (
      !anterior ||
      (
        acompanhamento.status === "ativo" &&
        anterior.status !== "ativo"
      ) ||
      (
        acompanhamento.status === anterior.status &&
        timestamp(acompanhamento.atualizadoEm) >
          timestamp(anterior.atualizadoEm)
      )
    ) {
      paciente.acompanhamento =
        acompanhamento;
    }
  }

  const grupos = [
    ...porPaciente.values(),
  ];

  const resultado = [];

  const agora = Date.now();

  // ===================================================
  // PROCESSAR EM PEQUENOS LOTES
  // ===================================================

  for (
    let i = 0;
    i < grupos.length;
    i += 10
  ) {
    validarSessao(uid);

    const lote = await Promise.all(
      grupos
        .slice(i, i + 10)
        .map(async grupo => {
          const {
            pacienteUid,
            acompanhamento,
          } = grupo;

          const atendimentosOrdenados =
            [...grupo.atendimentos].sort(
              (a, b) =>
                timestamp(b.inicioEm) -
                timestamp(a.inicioEm)
            );

          // Prioriza comprovantes confirmados
          // ou concluídos, evitando substituir
          // um acesso autorizado por uma prova
          // de atendimento apenas solicitado.

          const atendimentoAutorizado =
            atendimentosOrdenados.find(
              atendimento =>
                ESTADOS_VINCULADOS.includes(
                  atendimento.status
                )
            ) || null;

          const atendimentoSolicitado =
            atendimentosOrdenados.find(
              atendimento =>
                atendimento.status === "solicitado"
            ) || null;

          const prova =
            atendimentoAutorizado ||
            atendimentoSolicitado;

          const identidade =
            await consultarIdentidade(
              uid,
              pacienteUid,
              prova,
              acompanhamento
            );

          const vinculoAtivo =
            acompanhamento?.status === "ativo";

          const vinculoPendente =
            acompanhamento?.status === "pendente";

          const ultimaSessao =
            atendimentosOrdenados.find(
              atendimento =>
                atendimento.status === "concluido"
            ) || null;

          const proximaSessao =
            atendimentosOrdenados

              .filter(
                atendimento =>
                  atendimento.status === "confirmado" &&
                  timestamp(atendimento.inicioEm) > agora
              )

              .sort(
                (a, b) =>
                  timestamp(a.inicioEm) -
                  timestamp(b.inicioEm)
              )[0] || null;

          const status =
            vinculoAtivo

              ? "acompanhamento"

              : vinculoPendente

                ? "solicitacoes"

                : atendimentoAutorizado

                  ? "recentes"

                  : "solicitacoes";

          return {
            id: pacienteUid,

            uid: pacienteUid,

            ...identidade,

            status,

            // =======================================
            // VÍNCULO PSICOLÓGICO
            // =======================================

            vinculoAtivo,

            vinculoPendente,

            acompanhamento,

            acompanhamentoId:
              acompanhamento?.id || null,

            // =======================================
            // AUTORIZAÇÃO POR ATENDIMENTO
            // =======================================

            atendimentoAceito:
              Boolean(atendimentoAutorizado),

            agendamentoOrigemId:
              atendimentoAutorizado?.id || null,

            // O vínculo por si só não libera
            // informações clínicas.

            triagemCompartilhada: false,

            // =======================================
            // INFORMAÇÕES DE SESSÕES
            // =======================================

            ultimaSessao:
              formatarSessao(ultimaSessao),

            proximaSessao:
              formatarSessao(proximaSessao),

            atendimentoPendente:
              atendimentoSolicitado,

            totalAtendimentos:
              atendimentosOrdenados.filter(
                atendimento =>
                  atendimento.status === "concluido"
              ).length,
          };
        })
    );

    resultado.push(
      ...lote
    );
  }

  validarSessao(uid);

  return resultado.sort(
    (a, b) =>
      a.nome.localeCompare(
        b.nome,
        "pt-BR"
      )
  );
}

// =====================================================
// CARREGAR PACIENTES RELACIONADOS
// =====================================================

export async function carregarPacientesRelacionados(
  uid = auth.currentUser?.uid
) {
  validarSessao(uid);

  const [
    atendimentos,
    ativos,
    pendentes,
  ] = await Promise.all([
    getDocsFromServer(
      consultaAtendimentos(uid)
    ),

    getDocsFromServer(
      consultaAcompanhamentos(
        uid,
        "ativo"
      )
    ),

    getDocsFromServer(
      consultaAcompanhamentos(
        uid,
        "pendente"
      )
    ),
  ]);

  validarSessao(uid);

  return montarPacientes(
    uid,

    documentos(atendimentos),

    [
      ...documentos(ativos),

      ...documentos(pendentes),
    ]
  );
}

// =====================================================
// BUSCAR PACIENTES VINCULADOS
//
// Mantém a assinatura da função anterior.
//
// A pesquisa permanece restrita aos pacientes
// relacionados ao profissional autenticado.
// =====================================================

export async function buscarPacientesVinculados(
  termo = ""
) {
  const uid = auth.currentUser?.uid;

  if (
    !uid ||
    !auth.currentUser?.emailVerified
  ) {
    return [];
  }

  const pacientes =
    await carregarPacientesRelacionados(
      uid
    );

  return pacientes

    .filter(
      paciente =>
        (
          paciente.atendimentoAceito ||
          paciente.vinculoAtivo ||
          paciente.vinculoPendente
        ) &&
        normalizar(paciente.nome)
          .includes(
            normalizar(termo)
          )
    )

    .slice(0, 15);
}

// =====================================================
// OBSERVAR PACIENTES EM TEMPO REAL
//
// Escuta:
// - Atendimentos.
// - Acompanhamentos ativos.
// - Solicitações de acompanhamento.
//
// Não utiliza resultados de cache como confirmação
// definitiva de autorização.
// =====================================================

export function observarPacientesRelacionados(
  uid,
  onDados,
  onErro,
  onVerificando
) {
  validarSessao(uid);

  let vivo = true;

  let versao = 0;

  let falhou = false;

  const estados = {
    atendimentos: null,

    ativos: null,

    pendentes: null,
  };

  const canceladores = [];

  function sessaoValida() {
    return (
      vivo &&
      !falhou &&
      auth.currentUser?.uid === uid &&
      auth.currentUser?.emailVerified === true
    );
  }

  function falhar(erro) {
    if (!sessaoValida()) {
      return;
    }

    falhou = true;

    versao++;

    canceladores.forEach(
      cancelar => cancelar()
    );

    onErro?.(erro);
  }

  async function atualizar() {
    const atual = ++versao;

    if (!sessaoValida()) {
      return;
    }

    onVerificando?.();

    if (
      estados.atendimentos === null ||
      estados.ativos === null ||
      estados.pendentes === null
    ) {
      return;
    }

    try {
      const pacientes =
        await montarPacientes(
          uid,

          estados.atendimentos,

          [
            ...estados.ativos,

            ...estados.pendentes,
          ]
        );

      if (
        !sessaoValida() ||
        atual !== versao
      ) {
        return;
      }

      onDados(pacientes);

    } catch (erro) {
      if (
        sessaoValida() &&
        atual === versao
      ) {
        onErro?.(erro);
      }
    }
  }

  function receber(chave, snapshot) {
    if (!sessaoValida()) {
      return;
    }

    if (
      snapshot.metadata.fromCache
    ) {
      estados[chave] = null;

    } else {
      estados[chave] =
        documentos(snapshot);
    }

    void atualizar();
  }

  const consultas = {
    atendimentos:
      consultaAtendimentos(uid),

    ativos:
      consultaAcompanhamentos(
        uid,
        "ativo"
      ),

    pendentes:
      consultaAcompanhamentos(
        uid,
        "pendente"
      ),
  };

  for (
    const [chave, consulta]
    of Object.entries(consultas)
  ) {
    const cancelar = onSnapshot(
      consulta,

      {
        includeMetadataChanges: true,
      },

      snapshot =>
        receber(
          chave,
          snapshot
        ),

      falhar
    );

    canceladores.push(
      cancelar
    );
  }

  return () => {
    vivo = false;

    versao++;

    canceladores.forEach(
      cancelar => cancelar()
    );
  };
}