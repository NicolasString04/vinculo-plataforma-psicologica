import { readFile } from "node:fs/promises";

// ================================================
// ELORA BETA 0.1 — TEMPLATE DE FEEDBACK
// ================================================

const CORES = {
  roxo: "#7952AE",
  roxoEscuro: "#543478",
  lilas: "#F1E9FA",
  fundo: "#F6F4F9",
  branco: "#FFFFFF",
  texto: "#34303C",
  secundario: "#81798C",
  borda: "#E7DFEF",
  bug: "#B94C56",
  bugFundo: "#FDF1F2",
  sucesso: "#438466",
};

const LOGO_CID = "logo-elora@feedback";

// ================================================
// SEGURANÇA DO CONTEÚDO HTML
// ================================================

function escaparHTML(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatarDescricao(valor) {
  return escaparHTML(valor)
    .replace(/\r\n|\r|\n/g, "<br>");
}

function formatarNumero(valor) {
  return String(valor).padStart(2, "0");
}

// ================================================
// CARREGAR LOGO ORIGINAL DO ELORA
// ================================================

export async function carregarLogoFeedback() {
  try {
    const caminho = new URL(
      "../public/images/logo-elora.png",
      import.meta.url
    );

    const imagem = await readFile(caminho);

    const assinaturaPNG = Buffer.from([
      137, 80, 78, 71, 13, 10, 26, 10,
    ]);

    if (
      imagem.length > 2 * 1024 * 1024 ||
      !imagem.subarray(0, 8).equals(assinaturaPNG)
    ) {
      return null;
    }

    return {
      filename: "logo-elora.png",
      content: imagem,
      contentType: "image/png",
      contentDisposition: "inline",
      cid: LOGO_CID,
    };

  } catch {
    console.warn(
      "[Elora Feedback] Logo indisponível."
    );

    // O e-mail continua funcionando
    // mesmo se a imagem não estiver disponível.
    return null;
  }
}

// ================================================
// CARD DE CONTADORES
// ================================================

function criarContador(
  quantidade,
  titulo,
  cor,
  fundo
) {
  return `
    <td
      width="33%"
      align="center"
      style="padding:4px;"
    >
      <table
        role="presentation"
        width="100%"
        cellspacing="0"
        cellpadding="0"
        style="
          background:${fundo};
          border-radius:12px;
        "
      >
        <tr>
          <td
            align="center"
            style="padding:18px 6px;"
          >
            <div style="
              font-size:28px;
              font-weight:700;
              color:${cor};
            ">
              ${formatarNumero(quantidade)}
            </div>

            <div style="
              font-size:12px;
              color:${CORES.secundario};
              margin-top:6px;
            ">
              ${escaparHTML(titulo)}
            </div>
          </td>
        </tr>
      </table>
    </td>
  `;
}

// ================================================
// CRIAR RELATOS INDIVIDUAIS
// ================================================

function criarRelato(relato, indice) {
  const bug = relato.tipo === "bug";

  const cor = bug
    ? CORES.bug
    : CORES.roxo;

  const fundo = bug
    ? CORES.bugFundo
    : CORES.lilas;

  const tipo = bug
    ? "RELATO DE BUG"
    : "FEEDBACK / SUGESTÃO";

  const anexos = relato.nomesArquivos.length
    ? relato.nomesArquivos
        .map((arquivo) => `
          <div style="
            background:${CORES.fundo};
            border-radius:6px;
            padding:10px;
            margin-top:6px;
            font-size:12px;
            color:${CORES.roxoEscuro};
            word-break:break-word;
          ">
            ${escaparHTML(arquivo)}
          </div>
        `)
        .join("")
    : `
      <div style="
        font-size:12px;
        color:${CORES.secundario};
      ">
        Nenhum arquivo anexado.
      </div>
    `;

  return `
    <table
      role="presentation"
      width="100%"
      cellspacing="0"
      cellpadding="0"
      style="
        border:1px solid ${CORES.borda};
        border-radius:12px;
        margin-bottom:16px;
      "
    >
      <tr>
        <td style="padding:20px;">

          <div style="
            display:inline-block;
            padding:7px 10px;
            background:${fundo};
            color:${cor};
            font-size:11px;
            font-weight:700;
            border-radius:6px;
          ">
            RELATO ${formatarNumero(indice + 1)}
            — ${tipo}
          </div>

          <h3 style="
            margin:16px 0 10px;
            font-size:18px;
            color:${CORES.texto};
            word-break:break-word;
          ">
            ${escaparHTML(relato.titulo)}
          </h3>

          <div style="
            font-size:14px;
            line-height:1.7;
            color:${CORES.texto};
            word-break:break-word;
          ">
            ${formatarDescricao(relato.descricao)}
          </div>

          <div style="
            border-top:1px solid ${CORES.borda};
            margin-top:18px;
            padding-top:14px;
          ">
            <div style="
              font-size:11px;
              font-weight:700;
              color:${CORES.secundario};
              margin-bottom:8px;
            ">
              ARQUIVOS ANEXADOS
            </div>

            ${anexos}
          </div>

        </td>
      </tr>
    </table>
  `;
}

// ================================================
// CRIAR TEMPLATE COMPLETO
// ================================================

export function montarEmailFeedback({
  dados,
  usuario,
  protocolo,
  data,
  area,
  logoDisponivel = false,
}) {
  const bugs = dados.relatos.filter(
    (relato) => relato.tipo === "bug"
  ).length;

  const feedbacks = dados.relatos.filter(
    (relato) => relato.tipo === "feedback"
  ).length;

  const totalAnexos = dados.anexos.length;

  // ================================================
  // LOGO DO ELORA
  // ================================================

  const logo = logoDisponivel
    ? `
      <img
        src="cid:${LOGO_CID}"
        alt="Elora"
        width="150"
        style="
          display:block;
          width:150px;
          max-width:100%;
          height:auto;
          margin:0 auto;
        "
      >
    `
    : `
      <div style="
        font-size:40px;
        font-weight:700;
        color:${CORES.roxo};
        letter-spacing:-2px;
      ">
        elora
      </div>
    `;

  // ================================================
  // ASSUNTO
  // ================================================

  const subject =
    `[Elora BETA] ${bugs} ` +
    `${bugs === 1 ? "bug" : "bugs"} e ` +
    `${feedbacks} ` +
    `${feedbacks === 1 ? "sugestão" : "sugestões"}`;

  // ================================================
  // VERSÃO EM TEXTO SIMPLES
  // ================================================

  const text = [
    "ELORA — CENTRAL DE FEEDBACK",
    "BETA 0.1",
    "",
    "Novo feedback recebido!",
    "",
    "IDENTIFICAÇÃO DO USUÁRIO",
    `Nome: ${usuario.nome}`,
    `E-mail: ${usuario.email}`,
    `Tipo de conta: ${usuario.tipo}`,
    "",
    "INFORMAÇÕES DO ENVIO",
    `Protocolo: ${protocolo}`,
    `Data e horário: ${data}`,
    `Área: ${area}`,
    "Versão: BETA 0.1",
    "",
    `Bugs: ${bugs}`,
    `Sugestões: ${feedbacks}`,
    `Anexos: ${totalAnexos}`,
    "",
    ...dados.relatos.flatMap(
      (relato, indice) => [
        "================================",
        `RELATO ${indice + 1}`,
        `Tipo: ${
          relato.tipo === "bug"
            ? "Bug"
            : "Feedback / Sugestão"
        }`,
        `Título: ${relato.titulo}`,
        "",
        relato.descricao,
        "",
        `Anexos: ${
          relato.nomesArquivos.join(", ") ||
          "Nenhum"
        }`,
        "",
      ]
    ),
    "================================",
    "",
    "Utilize a opção Responder para entrar",
    "em contato com o usuário.",
    "",
    "Elora — Seu espaço de cuidado e bem-estar.",
  ].join("\n");

  // ================================================
  // VERSÃO VISUAL EM HTML
  // ================================================

  const html = `
    <!DOCTYPE html>

    <html lang="pt-BR">

      <head>
        <meta charset="UTF-8">

        <meta
          name="viewport"
          content="width=device-width, initial-scale=1.0"
        >

        <title>Elora — Novo Feedback</title>
      </head>

      <body style="
        margin:0;
        padding:0;
        background:${CORES.fundo};
        font-family:Arial, Helvetica, sans-serif;
        color:${CORES.texto};
      ">

        <table
          role="presentation"
          width="100%"
          cellspacing="0"
          cellpadding="0"
          style="background:${CORES.fundo};"
        >
          <tr>
            <td
              align="center"
              style="padding:24px 12px;"
            >

              <table
                role="presentation"
                width="100%"
                cellspacing="0"
                cellpadding="0"
                style="
                  max-width:620px;
                  background:${CORES.branco};
                  border-radius:18px;
                  border:1px solid ${CORES.borda};
                "
              >

                <!-- CABEÇALHO -->

                <tr>
                  <td
                    align="center"
                    style="
                      background:${CORES.lilas};
                      padding:32px 24px;
                      border-radius:18px 18px 0 0;
                    "
                  >

                    ${logo}

                    <div style="
                      margin-top:18px;
                      color:${CORES.roxoEscuro};
                      font-size:12px;
                      font-weight:700;
                      letter-spacing:2px;
                    ">
                      CENTRAL DE FEEDBACK
                    </div>

                    <div style="
                      margin-top:12px;
                      display:inline-block;
                      padding:6px 14px;
                      background:${CORES.branco};
                      border-radius:20px;
                      color:${CORES.roxo};
                      font-size:11px;
                      font-weight:700;
                    ">
                      BETA 0.1
                    </div>

                  </td>
                </tr>

                <!-- CONTEÚDO PRINCIPAL -->

                <tr>
                  <td style="padding:28px 22px;">

                    <h1 style="
                      font-size:24px;
                      margin:0 0 12px;
                      color:${CORES.roxoEscuro};
                    ">
                      Novo feedback recebido!
                    </h1>

                    <p style="
                      color:${CORES.secundario};
                      font-size:14px;
                      line-height:1.7;
                      margin:0 0 24px;
                    ">
                      Um usuário compartilhou informações
                      para ajudar a melhorar a experiência
                      e o funcionamento do Elora.
                    </p>

                    <!-- CONTADORES -->

                    <table
                      role="presentation"
                      width="100%"
                      cellspacing="0"
                      cellpadding="0"
                    >
                      <tr>

                        ${criarContador(
                          bugs,
                          bugs === 1 ? "Bug" : "Bugs",
                          CORES.bug,
                          CORES.bugFundo
                        )}

                        ${criarContador(
                          feedbacks,
                          feedbacks === 1
                            ? "Sugestão"
                            : "Sugestões",
                          CORES.roxo,
                          CORES.lilas
                        )}

                        ${criarContador(
                          totalAnexos,
                          totalAnexos === 1
                            ? "Anexo"
                            : "Anexos",
                          CORES.roxo,
                          CORES.fundo
                        )}

                      </tr>
                    </table>

                    <!-- IDENTIFICAÇÃO -->

                    <table
                      role="presentation"
                      width="100%"
                      cellspacing="0"
                      cellpadding="0"
                      style="
                        border:1px solid ${CORES.borda};
                        border-radius:12px;
                        margin-top:24px;
                      "
                    >
                      <tr>
                        <td style="padding:20px;">

                          <div style="
                            font-size:11px;
                            font-weight:700;
                            color:${CORES.secundario};
                            letter-spacing:1px;
                          ">
                            IDENTIFICAÇÃO DO USUÁRIO
                          </div>

                          <div style="
                            margin-top:14px;
                            font-size:20px;
                            font-weight:700;
                            color:${CORES.texto};
                            word-break:break-word;
                          ">
                            ${escaparHTML(usuario.nome)}
                          </div>

                          <div style="
                            margin-top:6px;
                            font-size:14px;
                            color:${CORES.secundario};
                            word-break:break-word;
                          ">
                            ${escaparHTML(usuario.email)}
                          </div>

                          <div style="
                            display:inline-block;
                            margin-top:12px;
                            padding:7px 14px;
                            border-radius:20px;
                            background:${CORES.lilas};
                            color:${CORES.roxo};
                            font-size:12px;
                            font-weight:700;
                          ">
                            ${escaparHTML(usuario.tipo)}
                          </div>

                          <div style="
                            border-top:1px solid ${CORES.borda};
                            margin-top:18px;
                            padding-top:16px;
                            font-size:13px;
                            line-height:1.9;
                            color:${CORES.secundario};
                          ">

                            <strong>Área:</strong>
                            ${escaparHTML(area)}

                            <br>

                            <strong>Data e horário:</strong>
                            ${escaparHTML(data)}

                            <br>

                            <strong>Versão:</strong>
                            BETA 0.1

                          </div>

                        </td>
                      </tr>
                    </table>

                    <!-- RELATOS -->

                    <h2 style="
                      margin:28px 0 16px;
                      font-size:18px;
                      color:${CORES.roxoEscuro};
                    ">
                      Relatos encaminhados
                    </h2>

                    ${dados.relatos
                      .map(criarRelato)
                      .join("")}

                    <!-- RESPOSTA AO USUÁRIO -->

                    <table
                      role="presentation"
                      width="100%"
                      cellspacing="0"
                      cellpadding="0"
                      style="
                        background:${CORES.lilas};
                        border-radius:12px;
                        margin-top:24px;
                      "
                    >
                      <tr>
                        <td style="padding:20px;">

                          <div style="
                            color:${CORES.roxoEscuro};
                            font-weight:700;
                            font-size:14px;
                            margin-bottom:8px;
                          ">
                            Responder ao usuário
                          </div>

                          <div style="
                            color:${CORES.roxoEscuro};
                            font-size:13px;
                            line-height:1.7;
                          ">
                            Utilize a opção
                            <strong>Responder</strong>
                            do seu e-mail para entrar em
                            contato diretamente com quem
                            enviou este feedback.
                          </div>

                        </td>
                      </tr>
                    </table>

                    <!-- PROTOCOLO -->

                    <div style="
                      margin-top:24px;
                      text-align:center;
                      font-size:11px;
                      line-height:1.8;
                      color:${CORES.secundario};
                      word-break:break-all;
                    ">
                      Protocolo de envio

                      <br>

                      ${escaparHTML(protocolo)}
                    </div>

                  </td>
                </tr>

                <!-- RODAPÉ -->

                <tr>
                  <td
                    align="center"
                    style="
                      background:${CORES.lilas};
                      border-radius:0 0 18px 18px;
                      padding:28px 20px;
                    "
                  >

                    <div style="
                      font-size:25px;
                      font-weight:700;
                      color:${CORES.roxo};
                    ">
                      elora
                    </div>

                    <div style="
                      font-size:12px;
                      color:${CORES.roxoEscuro};
                      margin-top:8px;
                      line-height:1.6;
                    ">
                      Seu espaço de cuidado e bem-estar.
                    </div>

                    <div style="
                      color:${CORES.secundario};
                      font-size:10px;
                      margin-top:18px;
                      line-height:1.6;
                    ">
                      Mensagem gerada automaticamente
                      pela central de feedback.

                      <br>

                      Elora © ${new Date().getFullYear()}
                      — BETA 0.1
                    </div>

                  </td>
                </tr>

              </table>

            </td>
          </tr>
        </table>

      </body>

    </html>
  `;

  return {
    subject,
    text,
    html,
  };
}