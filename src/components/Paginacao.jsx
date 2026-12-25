import { useEffect, useState } from "react";
import "./Paginacao.css";

export const ITENS_POR_PAGINA = 10;

// Controle de página: volta para a 1ª quando `chave` muda
// (filtro, busca, aba...) e nunca passa da última página.
export function usePaginacao(lista, chave = "") {
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    setPagina(1);
  }, [chave]);

  const total = lista.length;
  const totalPaginas = Math.max(
    1,
    Math.ceil(total / ITENS_POR_PAGINA)
  );
  const atual = Math.min(pagina, totalPaginas);
  const inicio = (atual - 1) * ITENS_POR_PAGINA;

  return {
    itens: lista.slice(inicio, inicio + ITENS_POR_PAGINA),
    pagina: atual,
    totalPaginas,
    total,
    inicio,
    irPara: (n) =>
      setPagina(Math.min(Math.max(1, n), totalPaginas)),
  };
}

function janela(atual, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const itens = new Set([1, total, atual - 1, atual, atual + 1]);
  const ordenados = [...itens]
    .filter((n) => n >= 1 && n <= total)
    .sort((a, b) => a - b);
  const saida = [];
  ordenados.forEach((n, i) => {
    if (i && n - ordenados[i - 1] > 1) saida.push("…");
    saida.push(n);
  });
  return saida;
}

export default function Paginacao({
  controle,
  rotulo = "itens",
  aoMudar,
}) {
  const { pagina, totalPaginas, total, inicio, itens, irPara } =
    controle;

  if (totalPaginas <= 1) return null;

  function mudar(n) {
    irPara(n);
    aoMudar?.();
  }

  return (
    <nav className="elp-paginacao" aria-label="Paginação">
      <p className="elp-resumo" role="status">
        Mostrando {inicio + 1}–{inicio + itens.length} de {total}{" "}
        {rotulo}
      </p>

      <div className="elp-botoes">
        <button
          type="button"
          className="elp-nav"
          disabled={pagina === 1}
          onClick={() => mudar(pagina - 1)}
        >
          ‹ Anterior
        </button>

        {janela(pagina, totalPaginas).map((n, i) =>
          n === "…" ? (
            <span key={`e${i}`} className="elp-reticencias">
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              className={`elp-num ${n === pagina ? "ativo" : ""}`}
              aria-current={n === pagina ? "page" : undefined}
              aria-label={`Página ${n}`}
              onClick={() => mudar(n)}
            >
              {n}
            </button>
          )
        )}

        <button
          type="button"
          className="elp-nav"
          disabled={pagina === totalPaginas}
          onClick={() => mudar(pagina + 1)}
        >
          Próxima ›
        </button>
      </div>
    </nav>
  );
}
