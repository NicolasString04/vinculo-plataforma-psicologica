import nodemailer from "nodemailer";

import { randomUUID } from "node:crypto";

import {
  carregarLogoFeedback,
  montarEmailFeedback,
} from "./feedbackTemplate.mjs";

// ================================================
// ELORA BETA 0.1 — TESTE DO TEMPLATE PROFISSIONAL
// ================================================

async function testarFeedback() {
  let transportador;

  try {
    console.log("\n========================================");
    console.log("ELORA — TESTE DO TEMPLATE DE FEEDBACK");
    console.log("========================================\n");

    // ================================================
    // CONFIGURAÇÕES DO E-MAIL
    // ================================================

    const remetente = process.env.FEEDBACK_EMAIL_USER;

    const senha = process.env.FEEDBACK_EMAIL_PASS
      ?.replace(/\s/g, "");

    const destino = process.env.FEEDBACK_EMAIL_DESTINO;

    if (!remetente || !senha || !destino) {
      throw new Error(
        "Configurações de e-mail incompletas."
      );
    }

    console.log("[OK] Variáveis de ambiente carregadas.");

    // ================================================
    // CONFIGURAR NODEMAILER
    // ================================================

    transportador = nodemailer.createTransport({
      service: "gmail",

      auth: {
        user: remetente,
        pass: senha,
      },

      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 30000,

      disableFileAccess: true,
      disableUrlAccess: true,
    });

    await transportador.verify();

    console.log("[OK] Gmail autenticado.");

    // ================================================
    // USUÁRIO FICTÍCIO PARA TESTE
    // ================================================

    const usuario = {
      nome: "João da Silva — Conta de Teste",
      email: "joao@example.com",
      tipo: "Psicólogo",
    };

    // ================================================
    // ARQUIVO DE TESTE
    // ================================================

    const nomeArquivo = "relato-1-1-teste.txt";

    const arquivo = {
      filename: nomeArquivo,

      content: Buffer.from(
        "Elora BETA 0.1\n" +
        "Arquivo fictício para teste de anexos.\n" +
        "Nenhum dado real de paciente.",
        "utf8"
      ),

      contentType: "text/plain",
    };

    // ================================================
    // SIMULAR BUG E SUGESTÃO
    // ================================================

    const dados = {
      area: "psicologo",

      relatos: [
        {
          tipo: "bug",

          titulo: "Erro ao realizar agendamento",

          descricao:
            "Durante os testes da plataforma, " +
            "identifiquei que não foi possível " +
            "selecionar um horário disponível " +
            "na agenda.\n\n" +
            "O problema ocorreu ao tentar " +
            "confirmar um novo atendimento.",

          nomesArquivos: [
            nomeArquivo,
          ],
        },

        {
          tipo: "feedback",

          titulo: "Melhoria na interface da agenda",

          descricao:
            "Seria interessante disponibilizar " +
            "uma visualização semanal e mensal " +
            "dos atendimentos.\n\n" +
            "Acredito que essa funcionalidade " +
            "facilitaria a organização dos " +
            "profissionais dentro do Elora.",

          nomesArquivos: [],
        },
      ],

      anexos: [arquivo],
    };

    console.log("[OK] Relatos fictícios preparados.");

    // ================================================
    // CARREGAR LOGO ORIGINAL
    // ================================================

    const logo = await carregarLogoFeedback();

    if (logo) {
      console.log("[OK] Logo original carregada.");
    } else {
      console.warn(
        "[AVISO] Logo indisponível. " +
        "Utilizando versão textual."
      );
    }

    // ================================================
    // GERAR TEMPLATE
    // ================================================

    const protocolo = randomUUID();

    const data = new Date().toLocaleString(
      "pt-BR",
      {
        timeZone: "America/Sao_Paulo",
      }
    );

    const mensagem = montarEmailFeedback({
      dados,

      usuario,

      protocolo,

      data,

      area: "Área do psicólogo",

      logoDisponivel: Boolean(logo),
    });

    console.log("[OK] Template HTML gerado.");

    // ================================================
    // ORGANIZAR ANEXOS
    // ================================================

    const anexos = [...dados.anexos];

    if (logo) {
      anexos.push(logo);
    }

    // ================================================
    // ENVIAR E-MAIL
    // ================================================

    const resultado =
      await transportador.sendMail({

        from: {
          name: "Elora BETA",
          address: remetente,
        },

        to: destino,

        replyTo: {
          name: usuario.nome,
          address: usuario.email,
        },

        subject: `[TESTE] ${mensagem.subject}`,

        text: mensagem.text,

        html: mensagem.html,

        attachments: anexos,
      });

    if (!resultado.accepted?.length) {
      throw new Error(
        "O servidor SMTP não aceitou o envio."
      );
    }

    console.log("[OK] E-mail encaminhado.");

    console.log("\n========================================");
    console.log("TESTE CONCLUÍDO COM SUCESSO");
    console.log("========================================");

    console.log("\nProtocolo:", protocolo);

    console.log(
      "\nConfira sua caixa de entrada.\n"
    );

  } catch (erro) {

    console.error(
      "\n[ERRO] Falha no teste:",
      erro.code || erro.message
    );

    process.exitCode = 1;

  } finally {

    transportador?.close();
  }
}

testarFeedback();