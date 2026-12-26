// Gera um documento limpo do relatório e abre a impressão do
// navegador (que também permite "Salvar como PDF").

function esc(valor) {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function nomeArquivoRelatorio({ pacienteNome, dataAtendimento }) {
  const base = String(pacienteNome || "paciente")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();

  return `relatorio-${base || "paciente"}-${dataAtendimento || ""}`
    .replace(/-$/, "");
}

export function imprimirRelatorio({
  titulo,
  tituloArquivo,
  paciente,
  data,
  hora,
  status,
  profissional,
  crp,
  anotacoes,
}) {
  const quadro = document.createElement("iframe");

  // O navegador usa o título como nome sugerido do arquivo PDF
  // (no Chrome, o do documento principal ao imprimir um iframe).
  const nomeArquivo = String(tituloArquivo || titulo)
    .replace(/[\\/:*?"<>|]+/g, "-");
  const tituloAnterior = document.title;

  document.title = nomeArquivo;

  quadro.setAttribute("aria-hidden", "true");
  quadro.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";

  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8">
<title>${esc(nomeArquivo)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  * { box-sizing: border-box; }
  body { font-family: Georgia, "Times New Roman", serif; color: #2a123b; margin: 0; }
  .marca { font: 700 11px/1 Arial, sans-serif; letter-spacing: .14em; color: #8a4aa3; }
  h1 { margin: 6px 0 4px; font-size: 26px; color: #3f1654; }
  .linha { height: 2px; background: #a34ec5; margin: 12px 0 18px; }
  dl { display: grid; grid-template-columns: 150px 1fr; gap: 6px 12px; margin: 0 0 20px; font: 14px/1.4 Arial, sans-serif; }
  dt { color: #7a5a8a; } dd { margin: 0; font-weight: 700; }
  h2 { font-size: 16px; margin: 0 0 8px; color: #3f1654; }
  .texto { white-space: pre-wrap; overflow-wrap: anywhere; font: 14px/1.7 Arial, sans-serif;
    border: 1px solid #ddc4e8; border-radius: 8px; padding: 14px 16px; }
  .rodape { margin-top: 24px; font: 11px/1.4 Arial, sans-serif; color: #7a5a8a; }
</style></head><body>
  <div class="marca">ELORA · REGISTRO PROFISSIONAL</div>
  <h1>${esc(titulo)}</h1>
  <div class="linha"></div>
  <dl>
    <dt>Paciente</dt><dd>${esc(paciente)}</dd>
    <dt>Data do atendimento</dt><dd>${esc(data)}${hora ? " · " + esc(hora) : ""}</dd>
    <dt>Profissional</dt><dd>${esc(profissional)}</dd>
    ${crp ? `<dt>CRP</dt><dd>${esc(crp)}</dd>` : ""}
    <dt>Situação</dt><dd>${esc(status)}</dd>
  </dl>
  <h2>Anotações</h2>
  <div class="texto">${esc(anotacoes || "Nenhuma anotação registrada.")}</div>
  <div class="rodape">Documento confidencial · gerado em ${esc(
    new Date().toLocaleString("pt-BR")
  )}</div>
</body></html>`;

  function limpar() {
    document.title = tituloAnterior;
    quadro.remove();
  }

  quadro.onload = () => {
    const janela = quadro.contentWindow;

    if (!janela) {
      limpar();
      return;
    }

    janela.onafterprint = limpar;
    janela.focus();
    janela.print();

    // Segurança caso onafterprint não dispare.
    setTimeout(limpar, 60000);
  };

  quadro.srcdoc = html;
  document.body.appendChild(quadro);
}
