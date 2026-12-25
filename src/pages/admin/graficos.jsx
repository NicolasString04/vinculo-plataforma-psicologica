// Gráficos em SVG, sem dependências.

export function GraficoBarras({ dados, altura = 220 }) {
  const largura = 560;
  const margem = { topo: 12, base: 28, esq: 34, dir: 8 };

  const max = Math.max(1, ...dados.map((d) => d.valor));

  const passo = max <= 5 ? 1 : Math.ceil(max / 4);
  const topo = Math.ceil(max / passo) * passo;

  const area = {
    w: largura - margem.esq - margem.dir,
    h: altura - margem.topo - margem.base,
  };

  const larguraBarra = Math.min(
    38,
    (area.w / dados.length) * 0.6
  );

  const linhas = [];
  for (let v = 0; v <= topo; v += passo) linhas.push(v);

  const cadaN = dados.length > 10 ? 5 : 1;

  return (
    <svg
      viewBox={`0 0 ${largura} ${altura}`}
      className="adm-grafico"
      role="img"
      aria-label="Gráfico de atendimentos"
    >
      {linhas.map((v) => {
        const y = margem.topo + area.h - (v / topo) * area.h;

        return (
          <g key={v}>
            <line
              x1={margem.esq}
              x2={largura - margem.dir}
              y1={y}
              y2={y}
              className="adm-grade-linha"
            />
            <text
              x={margem.esq - 6}
              y={y + 4}
              textAnchor="end"
              className="adm-eixo"
            >
              {v}
            </text>
          </g>
        );
      })}

      {dados.map((d, i) => {
        const x =
          margem.esq +
          (area.w / dados.length) * i +
          (area.w / dados.length - larguraBarra) / 2;

        const h = (d.valor / topo) * area.h;
        const y = margem.topo + area.h - h;

        return (
          <g key={`${d.rotulo}-${i}`}>
            <rect
              x={x}
              y={y}
              width={larguraBarra}
              height={Math.max(h, d.valor > 0 ? 2 : 0)}
              rx="5"
              className="adm-barra"
            >
              <title>{`${d.rotulo}: ${d.valor}`}</title>
            </rect>

            {i % cadaN === 0 && (
              <text
                x={x + larguraBarra / 2}
                y={altura - 8}
                textAnchor="middle"
                className="adm-eixo"
              >
                {d.rotulo}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function BarrasHorizontais({ itens }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));

  return (
    <ul className="adm-hbarras">
      {itens.map((i) => (
        <li key={i.rotulo}>
          <span className="adm-hbarras-rotulo">{i.rotulo}</span>
          <span className="adm-hbarras-trilho">
            <span
              className="adm-hbarras-preench"
              style={{ width: `${(i.valor / max) * 100}%` }}
            />
          </span>
          <strong>{i.valor}</strong>
        </li>
      ))}
    </ul>
  );
}
