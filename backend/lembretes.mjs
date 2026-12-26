import { timingSafeEqual } from "node:crypto";

import nodemailer from "nodemailer";

import {
  FieldValue,
} from "firebase-admin/firestore";

// =====================================================
// ELORA — LEMBRETES DE SESSÃO POR E-MAIL
//
// Rota chamada por um agendador (Cloud Scheduler) a cada
// ~15 minutos:
//
//   POST /api/tarefas/lembretes[?simular=1]
//   Cabeçalho: x-elora-tarefa: <LEMBRETES_SEGREDO>
//
// Para cada sessão CONFIRMADA envia, a paciente e a
// psicólogo(a):
//   • um lembrete quando faltam entre 3 h e 24 h;
//   • um lembrete quando falta até 1 h.
//
// Anti-duplicidade: antes de enviar, a tarefa "reserva" o
// envio gravando um carimbo no agendamento (dentro de uma
// transação). Se o envio falhar, o carimbo é removido e a
// próxima execução tenta de novo.
//
// O e-mail não contém dado clínico: só data, hora, nome
// do profissional e, para o profissional, o primeiro nome
// do paciente.
// =====================================================

const FUSO = "America/Sao_Paulo";
const HORA = 3_600_000;

export const JANELAS = [
  { id: "24h", rotulo: "24h", minimo: 3 * HORA, maximo: 24 * HORA },
  { id: "1h", rotulo: "1h", minimo: 0, maximo: HORA },
];

const PAPEIS = [
  { id: "paciente", campoUid: "pacienteUid", sufixo: "Paciente" },
  { id: "psicologo", campoUid: "psicologoUid", sufixo: "Psicologo" },
];

// ---------------------------------------------------------
// Datas no fuso de Brasília
// ---------------------------------------------------------

export function dataNoFuso(ms) {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

function horaNoFuso(ms) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

function diaPorExtenso(ms) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(new Date(ms));
}

export function quandoTexto(inicioMs, agoraMs) {
  const dia = dataNoFuso(inicioMs);

  if (dia === dataNoFuso(agoraMs)) return "hoje";

  if (dia === dataNoFuso(agoraMs + 24 * HORA)) return "amanhã";

  return diaPorExtenso(inicioMs);
}

// ---------------------------------------------------------
// Texto do e-mail
// ---------------------------------------------------------

function escapar(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const primeiroNome = nome =>
  String(nome || "").trim().split(/\s+/)[0] || "";

export function montarEmail({
  papel,
  destinatario,
  outraParte,
  inicioMs,
  agoraMs,
  urlApp,
}) {
  const quando = quandoTexto(inicioMs, agoraMs);
  const hora = horaNoFuso(inicioMs);
  const saudacao = primeiroNome(destinatario)
    ? `Olá, ${primeiroNome(destinatario)}.`
    : "Olá.";

  const sessao =
    papel === "paciente"
      ? `Você tem uma sessão com ${outraParte || "o(a) profissional"}`
      : `Você tem uma sessão com ${
          primeiroNome(outraParte) || "um paciente"
        }`;

  const acao =
    papel === "paciente"
      ? "Para entrar, acesse a Elora e abra “Meus Atendimentos”."
      : "Para entrar, acesse a Elora, vá em “Minha Agenda” e use o botão de entrada na hora da sessão.";

  const linhas = [
    saudacao,
    "",
    `${sessao} ${quando}, às ${hora} (horário de Brasília).`,
    "",
    acao,
    urlApp ? urlApp : "",
    "",
    "Se não puder comparecer, avise com antecedência cancelando pela plataforma.",
    "",
    "Você recebe este e-mail porque tem uma sessão agendada na Elora. Para deixar de receber lembretes, desative-os em Configurações.",
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "");

  const texto = linhas.join("\n");

  const html = `<div style="font-family:Arial,sans-serif;color:#2a123b;max-width:520px">
  <h2 style="color:#6f2c91;margin:0 0 12px">Elora · lembrete de sessão</h2>
  <p>${escapar(saudacao)}</p>
  <p><strong>${escapar(sessao)} ${escapar(quando)}, às ${escapar(hora)}</strong> (horário de Brasília).</p>
  <p>${escapar(acao)}</p>
  ${urlApp ? `<p><a href="${escapar(urlApp)}" style="color:#6f2c91">${escapar(urlApp)}</a></p>` : ""}
  <p>Se não puder comparecer, avise com antecedência cancelando pela plataforma.</p>
  <hr style="border:0;border-top:1px solid #e4d2ef">
  <p style="font-size:12px;color:#7a5a8a">Você recebe este e-mail porque tem uma sessão agendada na Elora. Para deixar de receber lembretes, desative-os em Configurações.</p>
</div>`;

  return {
    assunto: `Lembrete: sessão ${quando} às ${hora}`,
    texto,
    html,
  };
}

// ---------------------------------------------------------
// Envio (SMTP / Gmail — mesma conta usada pelo feedback)
// ---------------------------------------------------------

export function criarEnviadorSMTP(env = process.env) {
  const usuario =
    env.LEMBRETES_EMAIL_USER || env.FEEDBACK_EMAIL_USER;
  const senha =
    env.LEMBRETES_EMAIL_PASS || env.FEEDBACK_EMAIL_PASS;

  if (!usuario || !senha) return null;

  const transportador = nodemailer.createTransport({
    service: "gmail",
    auth: { user: usuario, pass: senha },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  const remetente =
    env.LEMBRETES_EMAIL_REMETENTE || `Elora <${usuario}>`;

  return ({ para, assunto, texto, html }) =>
    transportador.sendMail({
      from: remetente,
      to: para,
      subject: assunto,
      text: texto,
      html,
    });
}

// ---------------------------------------------------------
// Núcleo: roda uma varredura
// ---------------------------------------------------------

export async function executarLembretes(
  db,
  {
    agora = Date.now(),
    enviar,
    urlApp = "",
    simular = false,
  }
) {
  const resumo = {
    verificados: 0,
    enviados: 0,
    ignorados: 0,
    falhas: 0,
    simulados: 0,
  };

  // Hoje e amanhã (no fuso de Brasília) cobrem a janela de 24 h.
  const datas = [
    ...new Set([
      dataNoFuso(agora),
      dataNoFuso(agora + 24 * HORA),
    ]),
  ];

  const consulta = await db
    .collection("agendamentos")
    .where("status", "==", "confirmado")
    .where("data", "in", datas)
    .limit(500)
    .get();

  const cacheUsuarios = new Map();

  async function usuario(uid) {
    if (!uid) return null;

    if (!cacheUsuarios.has(uid)) {
      const snap = await db.doc(`usuarios/${uid}`).get();

      cacheUsuarios.set(uid, snap.exists ? snap.data() : null);
    }

    return cacheUsuarios.get(uid);
  }

  for (const documento of consulta.docs) {
    const a = documento.data();

    resumo.verificados += 1;

    const inicio = a.inicioEm?.toMillis?.();

    if (!Number.isFinite(inicio) || a.tipoAtendimento === "espontaneo") {
      resumo.ignorados += 1;
      continue;
    }

    const falta = inicio - agora;

    const janela = JANELAS.find(
      j => falta > j.minimo && falta <= j.maximo
    );

    if (!janela) {
      resumo.ignorados += 1;
      continue;
    }

    const ref = db.doc(`agendamentos/${documento.id}`);

    for (const papel of PAPEIS) {
      const campo = `lembrete${janela.rotulo}${papel.sufixo}Em`;

      if (a[campo]) continue;

      const dono = await usuario(a[papel.campoUid]);
      const outro = await usuario(
        a[papel.id === "paciente" ? "psicologoUid" : "pacienteUid"]
      );

      if (
        !dono?.email ||
        dono.preferencias?.lembretesEmail === false
      ) {
        resumo.ignorados += 1;
        continue;
      }

      if (simular) {
        resumo.simulados += 1;
        continue;
      }

      // Reserva o envio (evita duplicidade entre execuções).
      const reservado = await db.runTransaction(async tx => {
        const atual = await tx.get(ref);
        const d = atual.exists ? atual.data() : null;

        if (!d || d.status !== "confirmado" || d[campo]) {
          return false;
        }

        tx.update(ref, { [campo]: FieldValue.serverTimestamp() });

        return true;
      });

      if (!reservado) continue;

      const nomeOutro =
        papel.id === "paciente"
          ? outro?.nomePublico || outro?.nomeSocial || outro?.nome
          : outro?.nome;

      try {
        await enviar({
          para: dono.email,
          ...montarEmail({
            papel: papel.id,
            destinatario: dono.nomeSocial || dono.nome,
            outraParte: nomeOutro,
            inicioMs: inicio,
            agoraMs: agora,
            urlApp,
          }),
        });

        resumo.enviados += 1;
      } catch {
        resumo.falhas += 1;

        // Libera a reserva para a próxima execução tentar de novo.
        try {
          await ref.update({ [campo]: FieldValue.delete() });
        } catch {
          /* se falhar, o lembrete deste papel não será reenviado */
        }
      }
    }
  }

  return resumo;
}

// ---------------------------------------------------------
// Rota HTTP
// ---------------------------------------------------------

function igual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));

  return x.length === y.length && timingSafeEqual(x, y);
}

function responder(res, status, corpo) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });

  res.end(JSON.stringify(corpo));
}

export async function processarLembretes(
  req,
  res,
  { db, env = process.env, enviar, agora } = {}
) {
  const url = new URL(req.url, "http://localhost");

  if (req.method !== "POST") {
    return responder(res, 405, { erro: "Método não permitido." });
  }

  const segredo = env.LEMBRETES_SEGREDO;

  if (!segredo) {
    return responder(res, 503, {
      erro: "Lembretes não configurados (LEMBRETES_SEGREDO ausente).",
    });
  }

  const recebido = req.headers["x-elora-tarefa"];

  if (typeof recebido !== "string" || !igual(recebido, segredo)) {
    return responder(res, 403, { erro: "Não autorizado." });
  }

  const simular = url.searchParams.get("simular") === "1";
  const envio = enviar ?? criarEnviadorSMTP(env);

  if (!envio && !simular) {
    return responder(res, 503, {
      erro: "Serviço de e-mail não configurado.",
    });
  }

  try {
    const resumo = await executarLembretes(db, {
      agora: agora ?? Date.now(),
      enviar: envio,
      urlApp: env.ELORA_APP_URL || "",
      simular,
    });

    return responder(res, 200, { ok: true, simular, ...resumo });
  } catch {
    return responder(res, 500, {
      erro: "Falha ao processar os lembretes.",
    });
  }
}
