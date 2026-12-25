import { useMemo, useState } from "react";

import {
  alterarReporte,
  listarReportes,
} from "../../../services/adminApi";

import useCarga from "../useCarga";
import Estado from "./Estado";
import { dataHora } from "../formatos";

const STATUS = {
  novo: "Novo",
  em_analise: "Em análise",
  resolvido: "Resolvido",
  arquivado: "Arquivado",
};

const AREAS = {
  inicio: "Página inicial",
  cliente: "Área do paciente",
  psicologo: "Área do psicólogo",
  "minha-conta": "Minha conta",
  "meus-atendimentos": "Meus atendimentos",
  atendimento: "Sala de atendimento",
  triagem: "Triagem",
  outra: "Outra área",
};

export default function Reportes() {
  const { dados, erro, carregando, recarregar } =
    useCarga(listarReportes);

  const [tipo, setTipo] = useState("todos");
  const [status, setStatus] = useState("abertos");
  const [aberto, setAberto] = useState("");
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState("");

  const lista = useMemo(
    () => dados?.reportes ?? [],
    [dados]
  );

  const visiveis = useMemo(
    () =>
      lista.filter((r) => {
        if (tipo !== "todos" && r.tipo !== tipo) return false;

        if (
          status === "abertos" &&
          !["novo", "em_analise"].includes(r.status)
        ) {
          return false;
        }

        if (
          status !== "abertos" &&
          status !== "todos" &&
          r.status !== status
        ) {
          return false;
        }

        return true;
      }),
    [lista, tipo, status]
  );

  async function mudar(id, novo) {
    setOcupado(id);
    setFalha("");

    try {
      await alterarReporte(id, novo);
      await recarregar();
    } catch (e) {
      setFalha(e.message);
    } finally {
      setOcupado("");
    }
  }

  return (
    <section className="adm-painel">
      <header className="adm-painel-topo">
        <h3>Reportes</h3>
        <span className="adm-legenda">{visiveis.length} de {lista.length}</span>
      </header>

      <div className="adm-filtros">
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
          <option value="todos">Bugs e feedbacks</option>
          <option value="bug">Somente bugs</option>
          <option value="feedback">Somente feedbacks</option>
        </select>

        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Situação">
          <option value="abertos">Em aberto</option>
          <option value="todos">Todos</option>
          <option value="resolvido">Resolvidos</option>
          <option value="arquivado">Arquivados</option>
        </select>
      </div>

      {falha && <p className="adm-erro" role="alert">{falha}</p>}

      <Estado carregando={carregando && !dados} erro={erro} onTentar={recarregar} />

      {dados && (
        <ul className="adm-reportes">
          {visiveis.map((r) => (
            <li key={r.id} className={aberto === r.id ? "aberto" : ""}>
              <button
                type="button"
                className="adm-reporte-topo"
                aria-expanded={aberto === r.id}
                onClick={() => setAberto(aberto === r.id ? "" : r.id)}
              >
                <span className={`adm-etq ${r.tipo === "bug" ? "adm-etq-rosa" : "adm-etq-azul"}`}>
                  {r.tipo === "bug" ? "Bug" : "Feedback"}
                </span>
                <strong>{r.titulo}</strong>
                <span className="adm-legenda">{dataHora(r.criadoEm)}</span>
                <span className={`adm-tag ${r.status === "novo" ? "adm-tag-aviso" : ""}`}>
                  {STATUS[r.status]}
                </span>
              </button>

              {aberto === r.id && (
                <div className="adm-reporte-corpo">
                  <p>{r.descricao}</p>

                  <p className="adm-legenda">
                    {AREAS[r.area] ?? "Outra área"} · enviado por{" "}
                    {r.tipoConta || "usuário"}
                    {r.anexos > 0 ? ` · ${r.anexos} anexo(s) no e-mail` : ""}
                  </p>

                  <label className="adm-campo-linha">
                    Situação
                    <select
                      value={r.status}
                      disabled={ocupado === r.id}
                      onChange={(e) => mudar(r.id, e.target.value)}
                    >
                      {Object.entries(STATUS).map(([v, rotulo]) => (
                        <option key={v} value={v}>{rotulo}</option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </li>
          ))}

          {!visiveis.length && (
            <li className="adm-vazio-bloco">
              Nenhum reporte por aqui. Os relatos enviados pelo botão de
              feedback aparecem nesta lista.
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
