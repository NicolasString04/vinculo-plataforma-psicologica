import { useMemo, useState } from "react";

import { listarAtendimentos } from "../../../services/adminApi";

import useCarga from "../useCarga";
import Estado from "./Estado";

import {
  ROTULO_STATUS_ATENDIMENTO,
  dataHora,
} from "../formatos";

export default function Atendimentos() {
  const { dados, erro, carregando, recarregar } =
    useCarga(listarAtendimentos);

  const [status, setStatus] = useState("todos");
  const [busca, setBusca] = useState("");

  const lista = useMemo(
    () => dados?.atendimentos ?? [],
    [dados]
  );

  const contagem = useMemo(() => {
    const c = {};
    for (const a of lista) c[a.status] = (c[a.status] ?? 0) + 1;
    return c;
  }, [lista]);

  const visiveis = lista.filter(
    (a) =>
      (status === "todos" || a.status === status) &&
      (!busca.trim() ||
        a.psicologo.toLowerCase().includes(busca.trim().toLowerCase()) ||
        a.paciente.toLowerCase().includes(busca.trim().toLowerCase()))
  );

  return (
    <section className="adm-painel">
      <header className="adm-painel-topo">
        <h3>Atendimentos</h3>
        <span className="adm-legenda">últimos {lista.length} registros</span>
      </header>

      <div className="adm-chips">
        <button
          type="button"
          className={status === "todos" ? "ativo" : ""}
          onClick={() => setStatus("todos")}
        >
          Todos <b>{lista.length}</b>
        </button>

        {Object.entries(contagem).map(([s, n]) => (
          <button
            key={s}
            type="button"
            className={status === s ? "ativo" : ""}
            onClick={() => setStatus(s)}
          >
            {ROTULO_STATUS_ATENDIMENTO[s] ?? s} <b>{n}</b>
          </button>
        ))}
      </div>

      <div className="adm-filtros">
        <input
          type="search"
          placeholder="Buscar por psicólogo ou paciente"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Buscar atendimento"
        />
      </div>

      <Estado carregando={carregando && !dados} erro={erro} onTentar={recarregar} />

      {dados && (
        <div className="adm-tabela-rolagem">
          <table className="adm-tabela">
            <thead>
              <tr>
                <th>Psicólogo</th>
                <th>Paciente</th>
                <th>Tipo</th>
                <th>Início</th>
                <th>Situação</th>
                <th>Criado em</th>
              </tr>
            </thead>

            <tbody>
              {visiveis.map((a) => (
                <tr key={a.id}>
                  <td data-label="Psicólogo">{a.psicologo}</td>
                  <td data-label="Paciente">{a.paciente}</td>
                  <td data-label="Tipo">{a.tipo === "espontaneo" ? "Plantão" : "Agendado"}</td>
                  <td data-label="Início">{dataHora(a.inicioEm)}</td>
                  <td data-label="Situação">
                    <span className="adm-tag">
                      {ROTULO_STATUS_ATENDIMENTO[a.status] ?? a.status}
                    </span>
                  </td>
                  <td data-label="Criado em">{dataHora(a.criadoEm)}</td>
                </tr>
              ))}

              {!visiveis.length && (
                <tr>
                  <td colSpan={6} className="adm-vazio">
                    Nenhum atendimento encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="adm-nota">
        Pacientes aparecem com nome abreviado. O conteúdo dos atendimentos
        (notas, relatórios e mensagens) nunca é exibido aqui.
      </p>
    </section>
  );
}
