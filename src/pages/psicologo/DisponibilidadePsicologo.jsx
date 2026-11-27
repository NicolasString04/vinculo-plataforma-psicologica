import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  DIAS_SEMANA,
  DURACOES,
  INTERVALOS,
  formatarMinutos,
  gerarHorariosDia,
  validarDisponibilidade,
} from "../../utils/disponibilidade";

import {
  carregarDisponibilidade,
  salvarDisponibilidade,
  mensagemErroDisponibilidade,
} from "../../services/disponibilidadeFirebase";

import "./DisponibilidadePsicologo.css";

// =====================================================
// SELETOR DE HORÁRIOS
// =====================================================

function SeletorHorario({
  valor,
  onChange,
  permitirMeiaNoite = false,
  desabilitado = false,
  titulo,
}) {
  const quantidade =
    permitirMeiaNoite ? 289 : 288;

  return (
    <select
      aria-label={titulo}
      value={valor}
      disabled={desabilitado}
      onChange={(evento) =>
        onChange(Number(evento.target.value))
      }
    >
      {Array.from(
        { length: quantidade },

        (_, indice) => {
          const minutos = indice * 5;

          return (
            <option
              key={minutos}
              value={minutos}
            >
              {formatarMinutos(minutos)}
            </option>
          );
        }
      )}
    </select>
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function DisponibilidadePsicologo({
  psicologoUid,
}) {
  if (!psicologoUid) return null;

  return (
    <DisponibilidadeConteudo
      key={psicologoUid}
      psicologoUid={psicologoUid}
    />
  );
}

function DisponibilidadeConteudo({
  psicologoUid,
}) {
  const [config, setConfig] =
    useState(null);

  const [revisao, setRevisao] =
    useState(0);

  const [carregando, setCarregando] =
    useState(true);

  const [salvando, setSalvando] =
    useState(false);

  const [alterado, setAlterado] =
    useState(false);

  const [existente, setExistente] =
    useState(false);

  const [erroCarga, setErroCarga] =
    useState("");

  const [erro, setErro] =
    useState("");

  const [sucesso, setSucesso] =
    useState("");

  const [conflito, setConflito] =
    useState(false);

  const [tentativa, setTentativa] =
    useState(0);

  const [diaPreview, setDiaPreview] =
    useState("seg");

  const salvandoRef = useRef(false);
  const montadoRef = useRef(true);

  // ===================================================
  // CONTROLE DE MONTAGEM
  // ===================================================

  useEffect(() => {
    montadoRef.current = true;

    return () => {
      montadoRef.current = false;
    };
  }, []);

  // ===================================================
  // CARREGAR FIREBASE
  // ===================================================

  useEffect(() => {
    let ativo = true;

    setCarregando(true);
    setErroCarga("");
    setErro("");
    setSucesso("");
    setConfig(null);

    async function carregar() {
      try {
        const resultado =
          await carregarDisponibilidade(
            psicologoUid
          );

        if (!ativo) return;

        setConfig(resultado.config);
        setRevisao(resultado.revisao);
        setExistente(resultado.existente);
        setAlterado(false);
        setConflito(false);

      } catch (falha) {
        if (!ativo) return;

        setErroCarga(
          mensagemErroDisponibilidade(falha)
        );

      } finally {
        if (ativo) {
          setCarregando(false);
        }
      }
    }

    void carregar();

    return () => {
      ativo = false;
    };
  }, [psicologoUid, tentativa]);

  // ===================================================
  // ALTERAÇÕES GERAIS
  // ===================================================

  function atualizarConfig(campo, valor) {
    if (salvandoRef.current) return;

    setConfig((atual) => ({
      ...atual,
      [campo]: valor,
    }));

    setAlterado(true);
    setSucesso("");
    setErro("");
  }

  // ===================================================
  // ALTERAR DIA DA SEMANA
  // ===================================================

  function atualizarDia(id, campo, valor) {
    if (salvandoRef.current) return;

    setConfig((atual) => ({
      ...atual,

      dias: {
        ...atual.dias,

        [id]: {
          ...atual.dias[id],
          [campo]: valor,
        },
      },
    }));

    setAlterado(true);
    setSucesso("");
    setErro("");
  }

  // ===================================================
  // REPLICAR HORÁRIOS
  // ===================================================

  function replicarHorarios() {
    if (
      !config ||
      !config.dias[diaPreview]?.ativo ||
      salvandoRef.current
    ) {
      return;
    }

    const origem =
      config.dias[diaPreview];

    setConfig((atual) => ({
      ...atual,

      dias: Object.fromEntries(
        DIAS_SEMANA.map(([id]) => [
          id,

          atual.dias[id].ativo
            ? {
                ...atual.dias[id],
                inicio: origem.inicio,
                fim: origem.fim,
              }
            : atual.dias[id],
        ])
      ),
    }));

    setAlterado(true);
    setErro("");
    setSucesso("");
  }

  // ===================================================
  // GERAR PRÉVIA
  // ===================================================

  let horarios = [];
  let erroValidacao = "";
  let totalSemanal = 0;

  if (config) {
    try {
      validarDisponibilidade(config);

      horarios = gerarHorariosDia(
        config,
        diaPreview
      );

      totalSemanal = DIAS_SEMANA.reduce(
        (total, [id]) =>
          total +
          gerarHorariosDia(config, id).length,

        0
      );

    } catch (falha) {
      erroValidacao = falha.message;
    }
  }

  // ===================================================
  // SALVAR DISPONIBILIDADE
  // ===================================================

  async function salvar(evento) {
    evento.preventDefault();

    if (
      !config ||
      salvandoRef.current ||
      carregando ||
      conflito ||
      erroValidacao
    ) {
      return;
    }

    salvandoRef.current = true;

    setSalvando(true);
    setErro("");
    setSucesso("");

    try {
      const resultado =
        await salvarDisponibilidade(
          psicologoUid,
          config,
          revisao
        );

      if (resultado?.sucesso !== true) {
        throw new Error(
          "O servidor não confirmou o salvamento."
        );
      }

      if (!montadoRef.current) return;

      setRevisao(resultado.revisao);
      setExistente(true);
      setAlterado(false);

      setSucesso(
        "Disponibilidade salva com sucesso!"
      );

    } catch (falha) {
      if (!montadoRef.current) return;

      if (
        falha.code ===
        "elora/disponibilidade-desatualizada"
      ) {
        setConflito(true);
      }

      setErro(
        mensagemErroDisponibilidade(falha)
      );

    } finally {
      salvandoRef.current = false;

      if (montadoRef.current) {
        setSalvando(false);
      }
    }
  }

  // ===================================================
  // RECARREGAR CONFIGURAÇÃO
  // ===================================================

  function recarregar() {
    if (salvandoRef.current) return;

    if (
      alterado &&
      !window.confirm(
        "Deseja descartar as alterações não salvas e recarregar a disponibilidade?"
      )
    ) {
      return;
    }

    setTentativa((valor) => valor + 1);
  }

  // ===================================================
  // CARREGAMENTO
  // ===================================================

  if (carregando) {
    return (
      <section
        className="dp-painel"
        role="status"
      >
        <h2>Minha disponibilidade</h2>

        <p>
          Carregando suas configurações...
        </p>
      </section>
    );
  }

  if (erroCarga || !config) {
    return (
      <section className="dp-painel">
        <h2>Minha disponibilidade</h2>

        <p
          className="dp-erro"
          role="alert"
        >
          {erroCarga ||
            "Configuração indisponível."}
        </p>

        <button
          type="button"
          className="dp-secundario"
          onClick={recarregar}
        >
          Tentar novamente
        </button>
      </section>
    );
  }

  // ===================================================
  // INTERFACE
  // ===================================================

  return (
    <section className="dp-painel">
      <header className="dp-topo">
        <div>
          <span className="dp-sobretitulo">
            ELORA · ORGANIZAÇÃO PROFISSIONAL
          </span>

          <h2>Minha disponibilidade</h2>

          <p>
            Configure seus dias, horários e
            duração dos atendimentos.
          </p>
        </div>

        <span
          className={`dp-status ${
            existente && !alterado
              ? "dp-status-salvo"
              : ""
          }`}
        >
          {alterado
            ? "Alterações não salvas"
            : existente
              ? "Configuração salva"
              : "Não configurado"}
        </span>
      </header>

      <form onSubmit={salvar}>

        {/* CONFIGURAÇÃO GERAL */}

        <div className="dp-configuracoes">
          <label className="dp-campo">
            <span>Duração padrão da sessão</span>

            <select
              value={config.duracao}
              disabled={salvando}
              onChange={(evento) =>
                atualizarConfig(
                  "duracao",
                  Number(evento.target.value)
                )
              }
            >
              {DURACOES.map((duracao) => (
                <option
                  value={duracao}
                  key={duracao}
                >
                  {duracao} minutos
                </option>
              ))}
            </select>
          </label>

          <label className="dp-campo">
            <span>Intervalo entre atendimentos</span>

            <select
              value={config.intervalo}
              disabled={salvando}
              onChange={(evento) =>
                atualizarConfig(
                  "intervalo",
                  Number(evento.target.value)
                )
              }
            >
              {INTERVALOS.map((intervalo) => (
                <option
                  value={intervalo}
                  key={intervalo}
                >
                  {intervalo === 0
                    ? "Sem intervalo"
                    : `${intervalo} minutos`}
                </option>
              ))}
            </select>
          </label>

          <label className="dp-campo">
            <span>Significado do horário final</span>

            <select
              value={config.limite}
              disabled={salvando}
              onChange={(evento) =>
                atualizarConfig(
                  "limite",
                  evento.target.value
                )
              }
            >
              <option value="ultimo_inicio">
                Início do último atendimento
              </option>

              <option value="fim_expediente">
                Fim do expediente
              </option>
            </select>
          </label>
        </div>

        {/* DIAS DA SEMANA */}

        <div className="dp-secao">
          <h3>Dias e horários de atendimento</h3>

          <p>
            Ative os dias em que deseja atender
            e configure seus horários.
          </p>

          <div className="dp-semana">
            {DIAS_SEMANA.map(([id, nome]) => {
              const dia = config.dias[id];

              return (
                <div
                  className={`dp-dia ${
                    dia.ativo ? "dp-dia-ativo" : ""
                  }`}
                  key={id}
                >
                  <label className="dp-dia-identidade">
                    <input
                      type="checkbox"
                      checked={dia.ativo}
                      disabled={salvando}
                      onChange={(evento) =>
                        atualizarDia(
                          id,
                          "ativo",
                          evento.target.checked
                        )
                      }
                    />

                    <strong>{nome}</strong>
                  </label>

                  <div className="dp-dia-horarios">
                    <SeletorHorario
                      titulo={`Primeiro horário de ${nome}`}
                      valor={dia.inicio}
                      desabilitado={
                        salvando || !dia.ativo
                      }
                      onChange={(valor) =>
                        atualizarDia(
                          id,
                          "inicio",
                          valor
                        )
                      }
                    />

                    <span>até</span>

                    <SeletorHorario
                      titulo={`Horário final de ${nome}`}
                      valor={dia.fim}
                      permitirMeiaNoite
                      desabilitado={
                        salvando || !dia.ativo
                      }
                      onChange={(valor) =>
                        atualizarDia(
                          id,
                          "fim",
                          valor
                        )
                      }
                    />
                  </div>

                  <button
                    type="button"
                    className="dp-ver-dia"
                    disabled={!dia.ativo}
                    onClick={() =>
                      setDiaPreview(id)
                    }
                  >
                    {diaPreview === id
                      ? "Visualizando"
                      : dia.ativo
                        ? "Ver horários"
                        : "Indisponível"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* PRÉVIA */}

        <div className="dp-preview">
          <header>
            <div>
              <h3>Prévia dos horários</h3>

              <p>
                Horários gerados pela sua
                configuração semanal.
              </p>
            </div>

            <select
              aria-label="Dia da prévia"
              value={diaPreview}
              onChange={(evento) =>
                setDiaPreview(
                  evento.target.value
                )
              }
            >
              {DIAS_SEMANA.map(([id, nome]) => (
                <option
                  value={id}
                  key={id}
                >
                  {nome}
                </option>
              ))}
            </select>
          </header>

          {erroValidacao ? (
            <p
              className="dp-erro"
              role="alert"
            >
              {erroValidacao}
            </p>

          ) : horarios.length > 0 ? (
            <>
              <div className="dp-horarios">
                {horarios.map((horario) => (
                  <div
                    className="dp-horario"
                    key={horario.hora}
                  >
                    <strong>
                      {horario.hora}
                    </strong>

                    <small>
                      Até {horario.termino}
                    </small>
                  </div>
                ))}
              </div>

              <div className="dp-resumo">
                <span>
                  {horarios.length} sessões
                  neste dia.
                </span>

                <span>
                  {totalSemanal} sessões
                  previstas por semana.
                </span>
              </div>

              <button
                type="button"
                className="dp-secundario"
                disabled={salvando}
                onClick={replicarHorarios}
              >
                Aplicar estes horários aos
                demais dias ativos
              </button>
            </>

          ) : (
            <p className="dp-vazio">
              Nenhum horário configurado
              para este dia.
            </p>
          )}
        </div>

        <p className="dp-aviso">
          Os horários acima são uma prévia
          semanal. Reservas existentes serão
          consideradas na integração com o
          agendamento do paciente.
        </p>

        {erro && (
          <p
            className="dp-erro"
            role="alert"
          >
            {erro}
          </p>
        )}

        {sucesso && (
          <p
            className="dp-sucesso"
            role="status"
          >
            {sucesso}
          </p>
        )}

        {/* RODAPÉ */}

        <footer className="dp-rodape">
          <button
            type="button"
            className="dp-secundario"
            disabled={salvando}
            onClick={recarregar}
          >
            Recarregar configuração
          </button>

          <button
            type="submit"
            className="dp-primario"
            disabled={
              salvando ||
              conflito ||
              Boolean(erroValidacao) ||
              (existente && !alterado)
            }
          >
            {salvando
              ? "Salvando..."
              : "Salvar disponibilidade"}
          </button>
        </footer>
      </form>
    </section>
  );
}