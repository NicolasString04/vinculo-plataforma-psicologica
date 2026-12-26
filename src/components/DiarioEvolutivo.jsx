import { useEffect, useMemo, useState } from "react";

import {
  LIMITES,
  NIVEIS_EVOLUCAO,
  STATUS_OBJETIVO,
  criarObjetivo,
  escutarObjetivos,
  escutarSessoes,
  excluirObjetivo,
  excluirSessao,
  mudarStatusObjetivo,
  salvarSessao,
} from "../services/diarioEvolutivoFirebase";

import { escutarAgendamentosPsicologo } from "../services/agendamentosFirebase";

import "./DiarioEvolutivo.css";

// =====================================================
// ELORA — DIÁRIO EVOLUTIVO (psicólogo)
// Registro por sessão + objetivos; o resumo é calculado
// a partir dos registros.
// =====================================================

const ABAS = [
  ["sessoes", "Sessões"],
  ["objetivos", "Objetivos"],
  ["resumo", "Resumo"],
];

const nivelPorId = id =>
  NIVEIS_EVOLUCAO.find(n => n.id === id) || NIVEIS_EVOLUCAO[1];

function dataBR(iso) {
  const [a, m, d] = String(iso || "").split("-");

  return a && m && d ? `${d}/${m}/${a}` : "—";
}

function iniciais(nome = "") {
  return (
    nome
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(p => p[0])
      .join("")
      .toUpperCase() || "?"
  );
}

const FORM_VAZIO = agendamentoId => ({
  agendamentoId,
  evolucao: "progresso",
  resumo: "",
  observacoes: [],
  proximosPassos: "",
});

// ---------- formulário de sessão ----------

function FormSessao({
  inicial,
  opcoes,
  travada,
  salvando,
  erro,
  onSalvar,
  onCancelar,
}) {
  const [f, setF] = useState(inicial);
  const [nova, setNova] = useState("");

  function adicionarObs() {
    const t = nova.trim();

    if (!t || f.observacoes.length >= LIMITES.observacoes) return;

    setF(a => ({ ...a, observacoes: [...a.observacoes, t] }));
    setNova("");
  }

  return (
    <form
      className="de-form"
      onSubmit={e => {
        e.preventDefault();

        const sessao = opcoes.find(o => o.id === f.agendamentoId);

        if (sessao) onSalvar({ ...f, data: sessao.data });
      }}
    >
      <div className="de-form-linha">
        <label>
          Sessão realizada
          <select
            required
            value={f.agendamentoId}
            disabled={travada}
            onChange={e =>
              setF({ ...f, agendamentoId: e.target.value })
            }
          >
            {opcoes.map(o => (
              <option key={o.id} value={o.id}>
                {dataBR(o.data)}
                {o.hora ? ` · ${o.hora}` : ""}
              </option>
            ))}
          </select>
        </label>

        <label>
          Evolução nesta sessão
          <select
            value={f.evolucao}
            onChange={e =>
              setF({ ...f, evolucao: e.target.value })
            }
          >
            {NIVEIS_EVOLUCAO.map(n => (
              <option key={n.id} value={n.id}>
                {n.rotulo}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label>
        Resumo da sessão
        <textarea
          rows={5}
          maxLength={LIMITES.resumo}
          value={f.resumo}
          placeholder="Como foi a sessão, temas abordados, intervenções e resposta do paciente..."
          onChange={e => setF({ ...f, resumo: e.target.value })}
        />
      </label>

      <div>
        <span className="de-rotulo">Principais observações</span>

        <div className="de-obs-lista">
          {f.observacoes.map((o, i) => (
            <span className="de-chip" key={`${o}-${i}`}>
              {o}
              <button
                type="button"
                aria-label={`Remover ${o}`}
                onClick={() =>
                  setF(a => ({
                    ...a,
                    observacoes: a.observacoes.filter(
                      (_, j) => j !== i
                    ),
                  }))
                }
              >
                ×
              </button>
            </span>
          ))}
        </div>

        <div className="de-obs-add">
          <input
            type="text"
            maxLength={LIMITES.observacao}
            value={nova}
            placeholder="Ex.: Menor ansiedade (Enter para adicionar)"
            disabled={f.observacoes.length >= LIMITES.observacoes}
            onChange={e => setNova(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                adicionarObs();
              }
            }}
          />

          <button type="button" onClick={adicionarObs}>
            Adicionar
          </button>
        </div>
      </div>

      <label>
        Próximos passos
        <textarea
          rows={3}
          maxLength={LIMITES.proximosPassos}
          value={f.proximosPassos}
          placeholder="O que trabalhar nas próximas sessões..."
          onChange={e =>
            setF({ ...f, proximosPassos: e.target.value })
          }
        />
      </label>

      {erro && (
        <p className="de-erro" role="alert">
          {erro}
        </p>
      )}

      <div className="de-form-acoes">
        <button
          type="button"
          className="de-sec"
          disabled={salvando}
          onClick={onCancelar}
        >
          Cancelar
        </button>

        <button
          type="submit"
          className="de-pri"
          disabled={salvando}
        >
          {salvando ? "Salvando..." : "Salvar sessão"}
        </button>
      </div>
    </form>
  );
}

// ---------- componente principal ----------

export default function DiarioEvolutivo({ paciente, onFechar }) {
  const [aba, setAba] = useState("sessoes");
  const [sessoes, setSessoes] = useState([]);
  const [objetivos, setObjetivos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const [editando, setEditando] = useState(null); // null | {id|null, dados}
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState("");
  const [novoObjetivo, setNovoObjetivo] = useState("");
  const [agendamentos, setAgendamentos] = useState([]);
  const [agoraMs] = useState(() => Date.now());

  const pacienteUid = paciente?.uid;

  useEffect(() => {
    if (!pacienteUid) return undefined;

    let pronto = 0;
    const falha = () =>
      setErro(
        "Não foi possível carregar o diário. Verifique sua conexão e se as regras do Firestore foram publicadas."
      );
    const ok = () => {
      pronto += 1;
      if (pronto >= 2) setCarregando(false);
    };

    const a = escutarSessoes(
      pacienteUid,
      lista => {
        setSessoes(lista);
        ok();
      },
      falha
    );

    const b = escutarObjetivos(
      pacienteUid,
      lista => {
        setObjetivos(lista);
        ok();
      },
      falha
    );

    return () => {
      a();
      b();
    };
  }, [pacienteUid]);

  // Sessões já realizadas com este paciente.
  useEffect(() => {
    if (!pacienteUid) return undefined;

    return escutarAgendamentosPsicologo(
      lista => setAgendamentos(lista),
      () => {}
    );
  }, [pacienteUid]);

  useEffect(() => {
    function tecla(e) {
      if (e.key === "Escape" && !editando) onFechar();
    }

    window.addEventListener("keydown", tecla);

    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar, editando]);

  // Realizada = concluída, ou confirmada com data/hora já passada.
  const sessoesRealizadas = useMemo(() => {
    const agora = new Date(agoraMs);

    return agendamentos.filter(a => {
      if (a.pacienteUid !== pacienteUid) return false;
      if (a.status === "concluido") return true;

      return (
        a.status === "confirmado" &&
        new Date(`${a.data}T${a.hora || "23:59"}:00`) < agora
      );
    });
  }, [agendamentos, pacienteUid, agoraMs]);

  // Sessões ainda sem registro (as já registradas não aparecem).
  const opcoesLivres = useMemo(() => {
    const usadas = new Set(sessoes.map(s => s.agendamentoId || s.id));

    return sessoesRealizadas
      .filter(a => !usadas.has(a.id))
      .sort((x, y) =>
        `${y.data}T${y.hora}`.localeCompare(`${x.data}T${x.hora}`)
      );
  }, [sessoesRealizadas, sessoes]);

  const ordenadas = useMemo(
    () =>
      [...sessoes].sort((x, y) =>
        String(y.data).localeCompare(String(x.data))
      ),
    [sessoes]
  );

  const numeroDaSessao = useMemo(() => {
    const asc = [...sessoes].sort((x, y) =>
      String(x.data).localeCompare(String(y.data))
    );

    return Object.fromEntries(asc.map((s, i) => [s.id, i + 1]));
  }, [sessoes]);

  const resumo = useMemo(() => {
    if (!ordenadas.length) return null;

    const ult = ordenadas.slice(0, 3);
    const ant = ordenadas.slice(3, 6);
    const media = l =>
      l.reduce((t, s) => t + nivelPorId(s.evolucao).valor, 0) /
      l.length;

    const atual = media(ult);
    const tendencia = ant.length ? atual - media(ant) : null;

    const geral =
      [...NIVEIS_EVOLUCAO]
        .reverse()
        .find(n => atual >= n.valor - 0.5) || NIVEIS_EVOLUCAO[0];

    const contagem = new Map();

    for (const s of ordenadas) {
      for (const o of s.observacoes || []) {
        const k = o.trim().toLowerCase();
        const atualC = contagem.get(k) || { texto: o, n: 0 };

        atualC.n += 1;
        contagem.set(k, atualC);
      }
    }

    const recorrentes = [...contagem.values()]
      .sort((a, b) => b.n - a.n)
      .slice(0, 6);

    return { geral, tendencia, recorrentes, ultima: ordenadas[0] };
  }, [ordenadas]);

  const alcancados = objetivos.filter(
    o => o.status === "alcancado"
  ).length;

  async function salvar(dados) {
    setSalvando(true);
    setErroForm("");

    try {
      await salvarSessao(pacienteUid, dados, Boolean(editando?.id));
      setEditando(null);
    } catch {
      setErroForm(
        "Não foi possível salvar. Verifique sua conexão e as regras do Firestore."
      );
    } finally {
      setSalvando(false);
    }
  }

  async function remover(s) {
    if (
      !window.confirm(
        `Excluir o registro da sessão de ${dataBR(s.data)}? Essa ação não pode ser desfeita.`
      )
    ) {
      return;
    }

    try {
      await excluirSessao(s.id);
    } catch {
      setErro("Não foi possível excluir o registro.");
    }
  }

  async function adicionarObjetivo(e) {
    e.preventDefault();

    const t = novoObjetivo.trim();

    if (!t) return;

    setNovoObjetivo("");

    try {
      await criarObjetivo(pacienteUid, t);
    } catch {
      setErro("Não foi possível salvar o objetivo.");
    }
  }

  return (
    <div
      className="de-overlay"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !editando) onFechar();
      }}
    >
      <section
        className="de-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="de-titulo"
      >
        <aside className="de-lateral">
          <span className="de-avatar" aria-hidden="true">
            {iniciais(paciente?.nome)}
          </span>

          <strong className="de-nome">{paciente?.nome}</strong>
          <span className="de-tag">Paciente</span>

          <div className="de-geral">
            <span>Evolução geral</span>

            <strong
              className={`de-nivel n-${resumo?.geral.id || "vazio"}`}
            >
              {resumo ? resumo.geral.rotulo : "Sem registros"}
            </strong>

            <small>
              {resumo
                ? "Média das últimas 3 sessões registradas."
                : "Registre a primeira sessão para acompanhar."}
            </small>
          </div>

          <dl className="de-numeros">
            <div>
              <dt>Sessões registradas</dt>
              <dd>{sessoes.length}</dd>
            </div>

            <div>
              <dt>Objetivos alcançados</dt>
              <dd>
                {alcancados}/{objetivos.length}
              </dd>
            </div>
          </dl>
        </aside>

        <div className="de-principal">
          <header className="de-topo">
            <div>
              <h2 id="de-titulo">Diário Evolutivo</h2>
              <p>Registros e observações sobre a evolução do paciente</p>
            </div>

            <button
              type="button"
              className="de-fechar"
              aria-label="Fechar diário"
              onClick={onFechar}
            >
              ×
            </button>
          </header>

          <nav className="de-abas" role="tablist">
            {ABAS.map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={aba === id}
                className={aba === id ? "ativa" : ""}
                onClick={() => setAba(id)}
              >
                {rotulo}
              </button>
            ))}
          </nav>

          <div className="de-corpo">
            {erro && (
              <p className="de-erro" role="alert">
                {erro}
              </p>
            )}

            {carregando && !erro && (
              <p className="de-vazio">Carregando...</p>
            )}

            {/* ---------- SESSÕES ---------- */}

            {aba === "sessoes" && !carregando && (
              <>
                {editando ? (
                  <FormSessao
                    inicial={editando.dados}
                    travada={Boolean(editando.id)}
                    opcoes={
                      editando.id
                        ? sessoesRealizadas.filter(
                            a => a.id === editando.id
                          ).length
                          ? sessoesRealizadas.filter(
                              a => a.id === editando.id
                            )
                          : [
                              {
                                id: editando.id,
                                data: editando.dados.data,
                              },
                            ]
                        : opcoesLivres
                    }
                    salvando={salvando}
                    erro={erroForm}
                    onSalvar={salvar}
                    onCancelar={() => setEditando(null)}
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      className="de-pri de-nova"
                      disabled={!opcoesLivres.length}
                      onClick={() => {
                        setErroForm("");
                        setEditando({
                          id: null,
                          dados: FORM_VAZIO(opcoesLivres[0].id),
                        });
                      }}
                    >
                      + Registrar sessão
                    </button>

                    {!opcoesLivres.length && (
                      <p className="de-dica">
                        {sessoesRealizadas.length
                          ? "Todas as sessões realizadas com este paciente já têm registro."
                          : "Ainda não há sessão realizada com este paciente para registrar."}
                      </p>
                    )}

                    {!ordenadas.length && (
                      <p className="de-vazio">
                        Nenhuma sessão registrada ainda. Registre a
                        primeira para começar a acompanhar a evolução.
                      </p>
                    )}

                    <ol className="de-linha-tempo">
                      {ordenadas.map(s => (
                        <li key={s.id}>
                          <article className="de-sessao">
                            <header>
                              <strong>
                                Sessão{" "}
                                {String(numeroDaSessao[s.id]).padStart(2, "0")}
                                {" · "}
                                {dataBR(s.data)}
                              </strong>

                              <span
                                className={`de-nivel n-${nivelPorId(s.evolucao).id}`}
                              >
                                {nivelPorId(s.evolucao).rotulo}
                              </span>
                            </header>

                            {s.resumo && (
                              <p className="de-resumo">{s.resumo}</p>
                            )}

                            {!!s.observacoes?.length && (
                              <ul className="de-obs">
                                {s.observacoes.map((o, i) => (
                                  <li key={`${o}-${i}`}>{o}</li>
                                ))}
                              </ul>
                            )}

                            {s.proximosPassos && (
                              <p className="de-passos">
                                <b>Próximos passos:</b> {s.proximosPassos}
                              </p>
                            )}

                            <footer>
                              <button
                                type="button"
                                onClick={() => {
                                  setErroForm("");
                                  setEditando({
                                    id: s.id,
                                    dados: {
                                      agendamentoId:
                                        s.agendamentoId || s.id,
                                      data: s.data,
                                      evolucao: s.evolucao,
                                      resumo: s.resumo || "",
                                      observacoes: s.observacoes || [],
                                      proximosPassos:
                                        s.proximosPassos || "",
                                    },
                                  });
                                }}
                              >
                                Editar
                              </button>

                              <button
                                type="button"
                                onClick={() => remover(s)}
                              >
                                Excluir
                              </button>
                            </footer>
                          </article>
                        </li>
                      ))}
                    </ol>
                  </>
                )}
              </>
            )}

            {/* ---------- OBJETIVOS ---------- */}

            {aba === "objetivos" && !carregando && (
              <>
                <form
                  className="de-obj-form"
                  onSubmit={adicionarObjetivo}
                >
                  <input
                    type="text"
                    maxLength={LIMITES.objetivo}
                    value={novoObjetivo}
                    placeholder="Novo objetivo terapêutico (ex.: Reduzir a ansiedade no trabalho)"
                    onChange={e => setNovoObjetivo(e.target.value)}
                  />

                  <button type="submit" className="de-pri">
                    Adicionar
                  </button>
                </form>

                {!objetivos.length && (
                  <p className="de-vazio">
                    Nenhum objetivo definido. Defina metas para o
                    acompanhamento deste paciente.
                  </p>
                )}

                <ul className="de-objetivos">
                  {objetivos.map(o => (
                    <li key={o.id} className={`st-${o.status}`}>
                      <span>{o.titulo}</span>

                      <select
                        value={o.status}
                        aria-label="Situação do objetivo"
                        onChange={e =>
                          mudarStatusObjetivo(o.id, e.target.value)
                        }
                      >
                        {STATUS_OBJETIVO.map(s => (
                          <option key={s.id} value={s.id}>
                            {s.rotulo}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        aria-label="Excluir objetivo"
                        onClick={() => excluirObjetivo(o.id)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {/* ---------- RESUMO ---------- */}

            {aba === "resumo" && !carregando && (
              <>
                {!resumo ? (
                  <p className="de-vazio">
                    O resumo é montado a partir das sessões
                    registradas. Registre ao menos uma sessão.
                  </p>
                ) : (
                  <div className="de-resumo-grade">
                    <section>
                      <h3>Evolução geral</h3>

                      <strong
                        className={`de-nivel grande n-${resumo.geral.id}`}
                      >
                        {resumo.geral.rotulo}
                      </strong>

                      {resumo.tendencia !== null && (
                        <p>
                          {resumo.tendencia > 0.2
                            ? "↑ Melhora em relação às 3 sessões anteriores."
                            : resumo.tendencia < -0.2
                              ? "↓ Queda em relação às 3 sessões anteriores."
                              : "→ Estável em relação às 3 sessões anteriores."}
                        </p>
                      )}
                    </section>

                    <section>
                      <h3>Evolução por sessão</h3>

                      <div className="de-barras">
                        {[...ordenadas]
                          .slice(0, 12)
                          .reverse()
                          .map(s => (
                            <span
                              key={s.id}
                              className={`n-${s.evolucao}`}
                              style={{
                                height: `${nivelPorId(s.evolucao).valor * 20}%`,
                              }}
                              title={`${dataBR(s.data)} — ${nivelPorId(s.evolucao).rotulo}`}
                            />
                          ))}
                      </div>
                    </section>

                    <section>
                      <h3>Observações recorrentes</h3>

                      {resumo.recorrentes.length ? (
                        <ul className="de-obs">
                          {resumo.recorrentes.map(r => (
                            <li key={r.texto}>
                              {r.texto}
                              {r.n > 1 && <em> ×{r.n}</em>}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p>Sem observações registradas.</p>
                      )}
                    </section>

                    <section>
                      <h3>Próximos passos</h3>

                      <p>
                        {resumo.ultima.proximosPassos ||
                          "Nenhum próximo passo registrado na última sessão."}
                      </p>
                    </section>
                  </div>
                )}
              </>
            )}
          </div>

          <footer className="de-rodape">
            <small>
              Registro clínico privado: visível somente para você.
            </small>

            <button type="button" className="de-pri" onClick={onFechar}>
              Fechar
            </button>
          </footer>
        </div>
      </section>
    </div>
  );
}
