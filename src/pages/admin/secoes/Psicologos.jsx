import { useMemo, useState } from "react";

import {
  alterarPsicologo,
  listarPsicologos,
} from "../../../services/adminApi";

import useCarga from "../useCarga";
import Estado from "./Estado";
import { dataCurta } from "../formatos";

const ROTULO_STATUS = {
  pendente: "Pendente",
  aprovado: "Aprovado",
  verificado: "Verificado",
  rejeitado: "Rejeitado",
};

const CONFIRMACAO = {
  aprovar: "Aprovar o cadastro deste psicólogo?",
  rejeitar: "Rejeitar o cadastro deste psicólogo?",
  bloquear:
    "Bloquear este psicólogo? Ele deixa de atender e não consegue entrar na conta.",
  desbloquear: "Desbloquear este psicólogo?",
};

export default function Psicologos() {
  const { dados, erro, carregando, recarregar } =
    useCarga(listarPsicologos);

  const [filtro, setFiltro] = useState("todos");
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [falha, setFalha] = useState("");
  const [detalhe, setDetalhe] = useState(null);

  const lista = useMemo(
    () => dados?.psicologos ?? [],
    [dados]
  );

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();

    return lista.filter((p) => {
      if (filtro === "pendente" && p.statusVerificacao !== "pendente") return false;
      if (filtro === "aprovado" && !["aprovado", "verificado"].includes(p.statusVerificacao)) return false;
      if (filtro === "bloqueado" && p.ativo && !p.bloqueado) return false;

      return (
        !termo ||
        p.nome.toLowerCase().includes(termo) ||
        p.crp.toLowerCase().includes(termo)
      );
    });
  }, [lista, filtro, busca]);

  async function agir(uid, acao) {
    if (!window.confirm(CONFIRMACAO[acao])) return;

    setOcupado(uid);
    setFalha("");

    try {
      await alterarPsicologo(uid, acao);
      setDetalhe(null);
      await recarregar();
    } catch (e) {
      setFalha(e.message);
    } finally {
      setOcupado("");
    }
  }

  const bloqueado = (p) => p.bloqueado || !p.ativo;

  return (
    <section className="adm-painel">
      <header className="adm-painel-topo">
        <h3>Psicólogos</h3>
        <span className="adm-legenda">{visiveis.length} de {lista.length}</span>
      </header>

      <div className="adm-filtros">
        <input
          type="search"
          placeholder="Buscar por nome ou CRP"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          aria-label="Buscar psicólogo"
        />

        <select
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          aria-label="Filtrar por situação"
        >
          <option value="todos">Todos</option>
          <option value="pendente">Pendentes</option>
          <option value="aprovado">Aprovados</option>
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
                <th>CRP</th>
                <th>Situação</th>
                <th>Cadastro</th>
                <th>Ações</th>
              </tr>
            </thead>

            <tbody>
              {visiveis.map((p) => (
                <tr key={p.uid}>
                  <td data-label="Nome">
                    <button
                      type="button"
                      className="adm-link"
                      onClick={() => setDetalhe(p)}
                    >
                      {p.nome || "—"}
                    </button>
                    {p.contaTeste && <span className="adm-tag">teste</span>}
                  </td>
                  <td data-label="CRP">{p.crp || "—"}</td>
                  <td data-label="Situação">
                    {ROTULO_STATUS[p.statusVerificacao] ?? p.statusVerificacao}
                    {bloqueado(p) && (
                      <span className="adm-tag adm-tag-aviso">bloqueado</span>
                    )}
                  </td>
                  <td data-label="Cadastro">{dataCurta(p.criadoEm)}</td>
                  <td data-label="Ações" className="adm-acoes">
                    <button type="button" onClick={() => setDetalhe(p)}>
                      Ver
                    </button>
                    <button
                      type="button"
                      disabled={ocupado === p.uid}
                      onClick={() => agir(p.uid, "aprovar")}
                    >
                      Aprovar
                    </button>
                    <button
                      type="button"
                      disabled={ocupado === p.uid}
                      onClick={() => agir(p.uid, "rejeitar")}
                    >
                      Rejeitar
                    </button>
                    <button
                      type="button"
                      className="adm-perigo"
                      disabled={ocupado === p.uid}
                      onClick={() =>
                        agir(p.uid, bloqueado(p) ? "desbloquear" : "bloquear")
                      }
                    >
                      {bloqueado(p) ? "Desbloquear" : "Bloquear"}
                    </button>
                  </td>
                </tr>
              ))}

              {!visiveis.length && (
                <tr>
                  <td colSpan={5} className="adm-vazio">
                    Nenhum psicólogo encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {detalhe && (
        <div
          className="adm-modal-fundo"
          role="presentation"
          onClick={() => setDetalhe(null)}
        >
          <div
            className="adm-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Cadastro do psicólogo"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{detalhe.nome || "Psicólogo"}</h3>

            <dl className="adm-dl">
              <dt>CRP</dt>
              <dd>{detalhe.crp || "—"}</dd>
              <dt>Área de atuação</dt>
              <dd>{detalhe.areaAtuacao || "—"}</dd>
              <dt>Situação</dt>
              <dd>
                {ROTULO_STATUS[detalhe.statusVerificacao] ?? detalhe.statusVerificacao}
                {bloqueado(detalhe) ? " · bloqueado" : ""}
              </dd>
              <dt>Cadastro</dt>
              <dd>{dataCurta(detalhe.criadoEm)}</dd>
              <dt>Modalidades</dt>
              <dd>{detalhe.modalidades.join(", ") || "—"}</dd>
              <dt>Especialidades</dt>
              <dd>{detalhe.especialidades.join(", ") || "—"}</dd>
              <dt>Abordagens</dt>
              <dd>{detalhe.abordagens.join(", ") || "—"}</dd>
              <dt>Agendamentos</dt>
              <dd>{detalhe.aceitaAgendamentos ? "Aceita" : "Não aceita"}</dd>
              <dt>Plantão</dt>
              <dd>{detalhe.atendimentoEspontaneo ? "Ativo" : "Desativado"}</dd>
              <dt>Biografia</dt>
              <dd>{detalhe.biografia || "—"}</dd>
            </dl>

            <div className="adm-modal-acoes">
              <button type="button" onClick={() => setDetalhe(null)}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
