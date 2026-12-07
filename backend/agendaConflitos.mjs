import { createHash } from "node:crypto";

import {
  FieldValue,
} from "firebase-admin/firestore";

import {
  DURACOES,
  INTERVALOS,
  FUSO_DISPONIBILIDADE,
} from "../src/utils/disponibilidade.js";

// =====================================================
// ELORA — MOTOR COMPARTILHADO DE CONFLITOS ENTRE DATAS
// BETA 0.1
// =====================================================

export const MINUTO = 60_000;

const DIA = 86_400_000;

export const OCUPADOS = [
  "confirmado",
  "concluido",
];

// =====================================================
// DATAS ADJACENTES
// =====================================================

export function datasAdjacentes(data) {
  if (
    typeof data !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data)
  ) {
    throw new Error("Data inválida.");
  }

  const base = Date.parse(
    `${data}T12:00:00Z`
  );

  if (
    !Number.isFinite(base) ||
    new Date(base).toISOString().slice(0, 10) !== data
  ) {
    throw new Error("Data inválida.");
  }

  return [-1, 0, 1].map(n =>
    new Date(base + n * DIA)
      .toISOString()
      .slice(0, 10)
  );
}

// =====================================================
// DATA LOCAL
// =====================================================

export function dataLocal(ms) {
  const partes = new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: FUSO_DISPONIBILIDADE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  ).formatToParts(new Date(ms));

  const v = Object.fromEntries(
    partes.map(p => [p.type, p.value])
  );

  return `${v.year}-${v.month}-${v.day}`;
}

// =====================================================
// CONSULTAR AGENDA
//
// Três consultas de igualdade:
// preservam o padrão de índices existente.
// =====================================================

export async function consultarAgenda(
  db,
  campo,
  uid,
  data,
  leitor = null
) {
  const snapshots = await Promise.all(
    datasAdjacentes(data).map(dia => {
      const q = db
        .collection("agendamentos")
        .where(campo, "==", uid)
        .where("data", "==", dia);

      return leitor
        ? leitor.get(q)
        : q.get();
    })
  );

  return {
    docs: snapshots.flatMap(s => s.docs),
  };
}

// =====================================================
// TRAVAS DE CONCORRÊNCIA
//
// Mesmas chaves SHA-256 já utilizadas;
// agora nos três dias.
// =====================================================

export function referenciasTrava(
  db,
  p,
  c,
  data
) {
  return datasAdjacentes(data)
    .flatMap(dia =>
      [
        ["psicologo", p],
        ["paciente", c],
      ].map(([tipo, uid]) => {
        const chave = createHash("sha256")
          .update(`${tipo}:${uid}:${dia}`)
          .digest("hex");

        return db.doc(
          `agendaTravas/${chave}`
        );
      })
    )
    .sort((a, b) =>
      a.path.localeCompare(b.path)
    );
}

// =====================================================
// REGISTRAR TRAVAS
// =====================================================

export function registrarTravas(tx, refs) {
  for (const ref of refs) {
    tx.set(ref, {
      atualizadoEm:
        FieldValue.serverTimestamp(),
    });
  }
}

// =====================================================
// TRATAMENTO DE RESERVAS INVÁLIDAS
// =====================================================

function reservaInvalida() {
  return Object.assign(
    new Error(
      "Existe um agendamento inválido na agenda."
    ),
    {
      status: 409,
    }
  );
}

// =====================================================
// CALCULAR PERÍODO RESERVADO
//
// Intervalo absoluto [inicio, fim),
// sem truncar na meia-noite.
// =====================================================

export function periodoReserva(
  r,
  agora = Date.now(),
  dataPadrao
) {
  const data = r.data ?? dataPadrao;

  const legado = Boolean(
    r.bloqueio1 &&
    r.bloqueio2
  );

  const intervalo = legado
    ? 0
    : (r.intervalo ?? 0);

  if (
    !DURACOES.includes(r.duracao) ||
    !INTERVALOS.includes(intervalo)
  ) {
    throw reservaInvalida();
  }

  try {
    datasAdjacentes(data);

  } catch {
    throw reservaInvalida();
  }

  if (
    typeof r.hora !== "string" ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.hora)
  ) {
    throw reservaInvalida();
  }

  // Compatibilidade com registros antigos
  // sem timestamp.

  const inicio = r.inicioEm == null

    ? Date.parse(
        `${data}T${r.hora}:00-03:00`
      )

    : r.inicioEm?.toMillis?.();

  if (
    !Number.isFinite(inicio) ||
    dataLocal(inicio) !== data
  ) {
    throw reservaInvalida();
  }

  const duracaoReserva = legado
    ? Math.max(r.duracao, 60)
    : r.duracao + intervalo;

  let fim =
    inicio + duracaoReserva * MINUTO;

  let concluido = false;

  // ===================================================
  // ATENDIMENTO CONCLUÍDO
  // ===================================================

  if (r.status === "concluido") {
    const encerramento =
      r.concluidoEm?.toMillis?.();

    const descanso =
      INTERVALOS.includes(
        r.intervaloPosAtendimento
      )
        ? r.intervaloPosAtendimento
        : intervalo;

    if (
      Number.isFinite(encerramento) &&
      encerramento >= inicio &&
      encerramento <= agora
    ) {
      // Usar o horário real de finalização
      // registrado pelo Firebase.
      //
      // Preserva o intervalo de descanso mesmo
      // quando a sessão termina depois do horário
      // inicialmente previsto.

      fim =
        encerramento +
        descanso * MINUTO;

      concluido = true;
    }
  }

  return {
    inicio,
    fim,
    concluido,
  };
}

// =====================================================
// FAIXAS OCUPADAS
// =====================================================

export function faixasOcupadas(
  reservas,
  agora = Date.now(),
  dataPadrao
) {
  return reservas
    .filter(r =>
      OCUPADOS.includes(r.status)
    )
    .map(r =>
      periodoReserva(
        r,
        agora,
        dataPadrao
      )
    );
}

// =====================================================
// VERIFICAR SOBREPOSIÇÕES
// =====================================================

export function existeConflito(
  inicio,
  fim,
  reservas,
  agora = Date.now()
) {
  return reservas.some(r => {
    const inicioComparacao = r.concluido
      ? Math.max(inicio, agora)
      : inicio;

    return (
      r.fim > r.inicio &&
      inicioComparacao < r.fim &&
      fim > r.inicio
    );
  });
}