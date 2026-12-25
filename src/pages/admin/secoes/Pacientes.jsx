import { useMemo, useState } from "react";

import {
  alterarPaciente,
  listarPacientes,
} from "../../../services/adminApi";

import useCarga from "../useCarga";
import Estado from "./Estado";
import { dataCurta } from "../formatos";

export default function Pacientes() {
  const { dados, erro, carregando, recarregar } =
    useCarga(listarPacientes);

  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [ocupado, setOcupado] = useState("");
  const [falha, setFalha] = useState("");

  const lista = useMemo(
    () => dados?.pacientes ?? [],
    [dados]
  );

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();

    return lista.filter((p) => {
      if (filtro === "bloqueado" && !p.bloqueado) return false;
      if (filtro === "ativo" && p.bloqueado) return false;

      return (
        !termo ||
        p.nome.toLowerCase().includes(termo) ||
        p.email.toLowerCase().includes(termo)
      );
    });
  }, [lista, busca, filtro]);

  async function agir(p) {
    const acao = p.bloqueado ? "desbloquear" : "bloquear";

    const texto = p.bloqueado
      ? "Desbloquear esta conta de paciente?"
      : "Bloquear esta conta? O paciente não conseguirá entrar até ser desbloqueado.";

    if (!window.confirm(texto)) return;

    setOcupado(p.uid);
    setFalha("");

    try {
      await alterarPaciente(p.uid, acao);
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
        <h3>Pacientes</h3>
        <span className="adm-legenda">
          {visiveis.length} de {lista.length}
        </span>
      </header>

      <div className="adm-filtros">
        <input
          type="search"
          placeholder="Buscar por nome ou e-mail"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Buscar paciente"
        />

        <select
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          aria-label="Filtrar por situação"
        >
          <option value="todos">Todos</option>
          <option value="ativo">Ativos</option>
          <option value="bloqueado">Bloqueados</option>
        </select>
      </div>

      {falha && <p className="adm-erro" role="alert">{falha}</p>}

      <Estado carregando={carregando && !dados} erro={erro} onTentar={recarregar} />

      {dados && (
        <div className="adm-tabela-rolagem">
          <table className="adm-tabela">
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Cadastro</th>
                <th>Situação</th>
                <th>Ações</th>
              </tr>
            </thead>

            <tbody>
              {visiveis.map((p) => (
                <tr key={p.uid}>
                  <td data-label="Nome">{p.nome || "—"}</td>
                  <td data-label="E-mail">{p.email || "—"}</td>
                  <td data-label="Cadastro">{dataCurta(p.criadoEm)}</td>
                  <td data-label="Situação">
                    {p.bloqueado ? (
                      <span className="adm-tag adm-tag-aviso">bloqueado</span>
                    ) : (
                      <span className="adm-tag adm-tag-ok">ativo</span>
                    )}
                  </td>
                  <td data-label="Ações" className="adm-acoes">
                    <button
                      type="button"
                      className="adm-perigo"
                      disabled={ocupado === p.uid}
                      onClick={() => agir(p)}
                    >
                      {p.bloqueado ? "Desbloquear" : "Bloquear"}
                    </button>
                  </td>
                </tr>
              ))}

              {!visiveis.length && (
                <tr>
                  <td colSpan={5} className="adm-vazio">
                    Nenhum paciente encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="adm-nota">
        Contas não são excluídas pelo painel: prontuários e registros de
        atendimento têm prazo legal de guarda. O controle é feito por bloqueio.
      </p>
    </section>
  );
}
