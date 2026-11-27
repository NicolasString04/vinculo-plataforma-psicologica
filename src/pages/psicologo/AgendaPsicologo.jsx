
import { useMemo, useState } from "react";

import {
  cancelarAgendamento,
  mensagemErroAgendamento,
} from "../../services/agendamentosFirebase";

import "./AgendaPsicologo.css";

import BotaoEntrarSessao
  from "../atendimento/BotaoEntrarSessao";


// ======================================================
// ELORA — AGENDA DO PSICÓLOGO
// Agendamentos recebidos do Firestore.
// ======================================================

const FUSO = "America/Sao_Paulo";

const STATUS = {
  solicitado: "Aguardando resposta",
  confirmado: "Confirmado",
  recusado: "Recusado",
  cancelado: "Cancelado",
  concluido: "Concluído",
};

function dataHoje() {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const resultado = Object.fromEntries(
    partes.map((item) => [item.type, item.value])
  );

  return (
    `${resultado.year}-` +
    `${resultado.month}-` +
    `${resultado.day}`
  );
}

function lerData(iso) {
  const [ano, mes, dia] = iso
    .split("-")
    .map(Number);

  return new Date(ano, mes - 1, dia, 12);
}

function dataISO(data) {
  return [
    data.getFullYear(),
    String(data.getMonth() + 1).padStart(2, "0"),
    String(data.getDate()).padStart(2, "0"),
  ].join("-");
}

function moverDias(iso, quantidade) {
  const data = lerData(iso);

  data.setDate(
    data.getDate() + quantidade
  );

  return dataISO(data);
}

function inicioSemana(iso) {
  const data = lerData(iso);

  data.setDate(
    data.getDate() -
    ((data.getDay() + 6) % 7)
  );

  return dataISO(data);
}

function dataPorExtenso(
  iso,
  opcoes = { dateStyle: "full" }
) {
  return new Intl.DateTimeFormat(
    "pt-BR",
    opcoes
  ).format(lerData(iso));
}

// ======================================================
// ÍCONES
// ======================================================

function Icone({ nome, tamanho = 20 }) {
  const desenhos = {
    calendar: (
      <>
        <rect
          x="3"
          y="5"
          width="18"
          height="16"
          rx="2"
        />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),

    left: (
      <path d="m15 18-6-6 6-6" />
    ),

    right: (
      <path d="m9 18 6-6-6-6" />
    ),

    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),

    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),

    video: (
      <>
        <rect
          x="2"
          y="6"
          width="15"
          height="12"
          rx="2"
        />
        <path d="m17 10 5-3v10l-5-3" />
      </>
    ),

    pin: (
      <>
        <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),

    check: (
      <path d="m5 12 5 5L20 7" />
    ),

    x: (
      <path d="m5 5 14 14M19 5 5 19" />
    ),

    history: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7M3 3v6h6" />
        <path d="M12 7v5l4 2" />
      </>
    ),
  };

  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {desenhos[nome]}
    </svg>
  );
}

// ======================================================
// COMPONENTE PRINCIPAL
// ======================================================

export default function AgendaPsicologo({
  atendimentos = [],
  nomesPacientes = {},
  aoAceitar,
  aoRecusar,
  emAcao = null,
  carregando = false,
}) {
  const hoje = dataHoje();

  const [
    diaSelecionado,
    setDiaSelecionado,
  ] = useState(hoje);

  const [
    atendimentoId,
    setAtendimentoId,
  ] = useState(null);

  const [
    calendarioAberto,
    setCalendarioAberto,
  ] = useState(false);

  const [
    mesExibido,
    setMesExibido,
  ] = useState(() => {
    const data = lerData(hoje);

    return new Date(
      data.getFullYear(),
      data.getMonth(),
      1
    );
  });

  const [
    cancelandoId,
    setCancelandoId,
  ] = useState(null);

  const [
    mensagem,
    setMensagem,
  ] = useState("");

  // ====================================================
  // SEMANA ATUAL
  // ====================================================

  const diasSemana = useMemo(() => {
    const inicio = inicioSemana(
      diaSelecionado
    );

    return Array.from(
      { length: 7 },
      (_, i) => moverDias(inicio, i)
    );
  }, [diaSelecionado]);

  // ====================================================
  // ATENDIMENTOS DO DIA
  // ====================================================

  const atendimentosDia = useMemo(() => {
    return atendimentos
      .filter(
        (item) =>
          item.data === diaSelecionado
      )
      .sort(
        (a, b) =>
          a.hora.localeCompare(b.hora)
      );
  }, [atendimentos, diaSelecionado]);

  const atendimentoSelecionado =
    atendimentosDia.find(
      (item) =>
        item.id === atendimentoId
    ) ||
    atendimentosDia[0] ||
    null;

  // ====================================================
  // CONTADOR POR DIA
  // ====================================================

  const quantidadePorDia = useMemo(() => {
    const quantidades = {};

    atendimentos.forEach((item) => {
      if (
        !["cancelado", "recusado"].includes(
          item.status
        )
      ) {
        quantidades[item.data] =
          (quantidades[item.data] || 0) + 1;
      }
    });

    return quantidades;
  }, [atendimentos]);

  // ====================================================
  // CALENDÁRIO MENSAL
  // ====================================================

  const celulasMes = useMemo(() => {
    const ano = mesExibido.getFullYear();
    const mes = mesExibido.getMonth();

    const inicio =
      (
        new Date(
          ano,
          mes,
          1
        ).getDay() + 6
      ) % 7;

    const ultimoDia = new Date(
      ano,
      mes + 1,
      0
    ).getDate();

    return [
      ...Array(inicio).fill(null),

      ...Array.from(
        { length: ultimoDia },
        (_, i) =>
          dataISO(
            new Date(ano, mes, i + 1)
          )
      ),
    ];
  }, [mesExibido]);

  // ====================================================
  // HISTÓRICO DO PACIENTE
  // ====================================================

  const historicoPaciente = useMemo(() => {
    if (!atendimentoSelecionado) {
      return [];
    }

    return atendimentos
      .filter(
        (item) =>
          item.pacienteUid ===
            atendimentoSelecionado.pacienteUid &&
          item.id !== atendimentoSelecionado.id
      )
      .sort(
        (a, b) =>
          `${b.data}T${b.hora}`.localeCompare(
            `${a.data}T${a.hora}`
          )
      );
  }, [
    atendimentos,
    atendimentoSelecionado,
  ]);

  function selecionarDia(iso) {
    setDiaSelecionado(iso);
    setAtendimentoId(null);
    setMensagem("");
  }

  function alterarMes(deslocamento) {
    setMesExibido((mes) =>
      new Date(
        mes.getFullYear(),
        mes.getMonth() + deslocamento,
        1
      )
    );
  }

  function abrirCalendario() {
    const data = lerData(diaSelecionado);

    setMesExibido(
      new Date(
        data.getFullYear(),
        data.getMonth(),
        1
      )
    );

    setCalendarioAberto(true);
  }

  // ====================================================
  // CANCELAMENTO REAL
  // ====================================================

  async function cancelar(item) {
    if (
      !["solicitado", "confirmado"].includes(
        item.status
      )
    ) {
      return;
    }

    const confirmar = window.confirm(
      "Cancelar este agendamento para os dois participantes?"
    );

    if (!confirmar) return;

    setCancelandoId(item.id);
    setMensagem("");

    try {
      await cancelarAgendamento(
        item.id
      );

      setMensagem(
        "Agendamento cancelado. O paciente verá o status atualizado."
      );
    } catch (erro) {
      setMensagem(
        mensagemErroAgendamento(erro)
      );
    } finally {
      setCancelandoId(null);
    }
  }

  function nomePaciente(item) {
    return (
      nomesPacientes[item.pacienteUid] ||
      "Paciente da Elora"
    );
  }

  // ====================================================
  // INTERFACE
  // ====================================================

  return (
    <div className="ag-pagina">

      {/* INTRODUÇÃO */}

      <div className="ag-introducao">
        <div>
          <p>
            Gerencie seus atendimentos e acompanhe
            sua rotina profissional.
          </p>

          <small>
            Agendamentos sincronizados com o
            Firebase em tempo real.
          </small>
        </div>

        <button
          className="ag-botao-primario"
          type="button"
          onClick={abrirCalendario}
        >
          <Icone
            nome="calendar"
            tamanho={18}
          />

          Calendário completo
        </button>
      </div>

      {carregando && (
        <p
          className="ag-feedback"
          role="status"
        >
          Carregando agendamentos...
        </p>
      )}

      {calendarioAberto ? (

        // ==========================================
        // CALENDÁRIO COMPLETO
        // ==========================================

        <section className="ag-calendario-pagina">
          <div className="ag-calendario-topo">
            <button
              type="button"
              className="ag-voltar"
              onClick={() =>
                setCalendarioAberto(false)
              }
            >
              <Icone nome="left" />
              Voltar à agenda
            </button>

            <div>
              <h2>Calendário completo</h2>

              <p>
                Selecione um dia para consultar
                os agendamentos reais.
              </p>
            </div>
          </div>

          <div className="ag-calendario-controles">
            <button
              type="button"
              onClick={() =>
                alterarMes(-1)
              }
              aria-label="Mês anterior"
            >
              <Icone nome="left" />
            </button>

            <h3>
              {new Intl.DateTimeFormat(
                "pt-BR",
                {
                  month: "long",
                  year: "numeric",
                }
              ).format(mesExibido)}
            </h3>

            <button
              type="button"
              onClick={() =>
                alterarMes(1)
              }
              aria-label="Próximo mês"
            >
              <Icone nome="right" />
            </button>
          </div>

          <div className="ag-mes-grade">
            {[
              "Seg",
              "Ter",
              "Qua",
              "Qui",
              "Sex",
              "Sáb",
              "Dom",
            ].map((dia) => (
              <div
                className="ag-dia-cabecalho"
                key={dia}
              >
                {dia}
              </div>
            ))}

            {celulasMes.map(
              (iso, indice) =>
                iso ? (
                  <button
                    type="button"
                    key={iso}
                    className={[
                      "ag-dia-mes",
                      iso === hoje
                        ? "hoje"
                        : "",
                      iso === diaSelecionado
                        ? "selecionado"
                        : "",
                      quantidadePorDia[iso]
                        ? "com-atendimento"
                        : "",
                    ].join(" ")}
                    onClick={() => {
                      selecionarDia(iso);
                      setCalendarioAberto(false);
                    }}
                  >
                    <strong>
                      {lerData(iso).getDate()}
                    </strong>

                    {quantidadePorDia[iso] ? (
                      <span className="ag-marcador-mes">
                        {quantidadePorDia[iso]}{" "}
                        atendimento(s)
                      </span>
                    ) : (
                      <span className="ag-sem-marcador">
                        —
                      </span>
                    )}
                  </button>
                ) : (
                  <div
                    className="ag-dia-vazio"
                    key={`vazio-${indice}`}
                  />
                )
            )}
          </div>

          <div className="ag-legenda">
            <span>
              <i className="ag-legenda-ponto" />
              Dias com atendimentos
            </span>
          </div>
        </section>

      ) : (

        // ==========================================
        // AGENDA SEMANAL
        // ==========================================

        <>
          <section className="ag-semana">
            <button
              type="button"
              className="ag-seta"
              onClick={() =>
                selecionarDia(
                  moverDias(
                    diaSelecionado,
                    -7
                  )
                )
              }
              aria-label="Semana anterior"
            >
              <Icone nome="left" />
            </button>

            <div className="ag-semana-dias">
              {diasSemana.map((iso) => (
                <button
                  type="button"
                  key={iso}
                  className={`ag-dia-semana ${
                    iso === diaSelecionado
                      ? "selecionado"
                      : ""
                  }`}
                  onClick={() =>
                    selecionarDia(iso)
                  }
                >
                  {iso === hoje && (
                    <span className="ag-hoje-label">
                      Hoje
                    </span>
                  )}

                  <span>
                    {dataPorExtenso(iso, {
                      weekday: "short",
                    }).replace(".", "")}
                  </span>

                  <strong>
                    {dataPorExtenso(iso, {
                      day: "2-digit",
                      month: "short",
                    })}
                  </strong>

                  {quantidadePorDia[iso] > 0 && (
                    <i className="ag-dia-indicador" />
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="ag-seta"
              onClick={() =>
                selecionarDia(
                  moverDias(
                    diaSelecionado,
                    7
                  )
                )
              }
              aria-label="Próxima semana"
            >
              <Icone nome="right" />
            </button>

            <button
              type="button"
              className="ag-calendario-botao"
              onClick={abrirCalendario}
            >
              <Icone
                nome="calendar"
                tamanho={27}
              />

              <span>
                Calendário completo
              </span>
            </button>
          </section>

          {/* LISTA E DETALHES */}

          <div className="ag-paineis">
            <section className="ag-card ag-lista">
              <div className="ag-card-cabecalho">
                <div>
                  <h2>
                    <Icone
                      nome="calendar"
                      tamanho={25}
                    />

                    {diaSelecionado === hoje
                      ? "Agenda de Hoje"
                      : "Agenda do Dia"}
                  </h2>

                  <p>
                    {dataPorExtenso(
                      diaSelecionado
                    )}
                  </p>
                </div>

                <span className="ag-contagem">
                  {atendimentosDia.length}{" "}
                  atendimento(s)
                </span>
              </div>

              {atendimentosDia.length === 0 ? (
                <div className="ag-estado-vazio">
                  <Icone
                    nome="calendar"
                    tamanho={35}
                  />

                  <strong>
                    Dia sem agendamentos
                  </strong>

                  <p>
                    Escolha outra data ou aguarde
                    solicitações dos pacientes.
                  </p>
                </div>
              ) : (
                <div className="ag-lista-itens">
                  {atendimentosDia.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={[
                        "ag-atendimento",
                        atendimentoSelecionado?.id ===
                          item.id
                          ? "ativo"
                          : "",
                        item.status === "cancelado"
                          ? "cancelado"
                          : "",
                      ].join(" ")}
                      onClick={() =>
                        setAtendimentoId(item.id)
                      }
                    >
                      <strong className="ag-hora">
                        {item.hora}
                      </strong>

                      <div className="ag-atendimento-info">
                        <strong>
                          {nomePaciente(item)}
                        </strong>

                        <small>
                          <Icone
                            nome={
                              item.modalidade ===
                              "online"
                                ? "video"
                                : "pin"
                            }
                            tamanho={15}
                          />

                          {item.modalidade ===
                          "online"
                            ? "Online"
                            : "Presencial"}
                          {" · "}
                          {item.duracao} min
                        </small>

                        <span
                          className={
                            item.status ===
                            "cancelado"
                              ? "ag-status-cancelado"
                              : ""
                          }
                        >
                          {STATUS[item.status] ||
                            item.status}
                        </span>
                      </div>

                      {atendimentoSelecionado?.id ===
                        item.id && (
                        <Icone nome="right" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* DETALHES DO ATENDIMENTO */}

            <section className="ag-card ag-detalhes">
              {!atendimentoSelecionado ? (
                <div className="ag-estado-vazio">
                  <Icone
                    nome="user"
                    tamanho={35}
                  />

                  <strong>
                    Selecione um atendimento
                  </strong>

                  <p>
                    As informações da sessão
                    aparecerão aqui.
                  </p>
                </div>
              ) : (
                <>
                  <div className="ag-paciente-cabecalho">
                    <span className="ag-avatar">
                      {nomePaciente(
                        atendimentoSelecionado
                      )
                        .slice(0, 1)
                        .toUpperCase()}
                    </span>

                    <div className="ag-paciente-info">
                      <h2>
                        {nomePaciente(
                          atendimentoSelecionado
                        )}
                      </h2>

                      <small>
                        Paciente vinculado à solicitação
                      </small>
                    </div>
                  </div>

                  <div className="ag-divisor" />

                  <div className="ag-detalhes-metricas">
                    <div>
                      <Icone
                        nome="calendar"
                        tamanho={23}
                      />

                      <span>
                        Data
                        <strong>
                          {dataPorExtenso(
                            atendimentoSelecionado.data,
                            {
                              dateStyle: "short",
                            }
                          )}
                        </strong>
                      </span>
                    </div>

                    <div>
                      <Icone
                        nome="clock"
                        tamanho={23}
                      />

                      <span>
                        Horário
                        <strong>
                          {atendimentoSelecionado.hora}
                        </strong>
                      </span>
                    </div>

                    <div>
                      <Icone
                        nome={
                          atendimentoSelecionado.modalidade ===
                          "online"
                            ? "video"
                            : "pin"
                        }
                        tamanho={23}
                      />

                      <span>
                        Modalidade
                        <strong>
                          {atendimentoSelecionado.modalidade ===
                          "online"
                            ? "Online"
                            : "Presencial"}
                        </strong>
                      </span>
                    </div>

                    <div>
                      <Icone
                        nome="clock"
                        tamanho={23}
                      />

                      <span>
                        Duração
                        <strong>
                          {atendimentoSelecionado.duracao}{" "}
                          minutos
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="ag-divisor" />

                  <p className="ag-status-atendimento">
                    <strong>Status:</strong>{" "}
                    {STATUS[
                      atendimentoSelecionado.status
                    ] ||
                      atendimentoSelecionado.status}
                  </p>

                  {/* HISTÓRICO */}

                  {historicoPaciente.length > 0 && (
                    <div className="ag-bloco-expandido">
                      <strong>
                        <Icone
                          nome="history"
                          tamanho={16}
                        />
                        Outros agendamentos do paciente
                      </strong>

                      <ul className="ag-historico-lista">
                        {historicoPaciente
                          .slice(0, 6)
                          .map((item) => (
                            <li key={item.id}>
                              {dataPorExtenso(
                                item.data,
                                {
                                  dateStyle: "short",
                                }
                              )}
                              {" · "}
                              {item.hora}
                              {" · "}
                              {STATUS[item.status] ||
                                item.status}
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}

                  {mensagem && (
                    <p
                      className="ag-feedback"
                      role="status"
                    >
                      {mensagem}
                    </p>
                  )}

                  {/* AÇÕES DO ATENDIMENTO */}

                  <div className="ag-botoes-finais">
                    {atendimentoSelecionado.status ===
                      "solicitado" && (
                      <>
                        <button
                          type="button"
                          className="ag-botao-primario"
                          disabled={Boolean(emAcao)}
                          onClick={() =>
                            aoAceitar?.(
                              atendimentoSelecionado.id
                            )
                          }
                        >
                          <Icone nome="check" />
                          Aceitar solicitação
                        </button>

                        <button
                          type="button"
                          className="ag-botao-cancelar"
                          disabled={Boolean(emAcao)}
                          onClick={() =>
                            aoRecusar?.(
                              atendimentoSelecionado.id
                            )
                          }
                        >
                          <Icone nome="x" />
                          Recusar
                        </button>
                      </>
                    )}

                    {atendimentoSelecionado.status ===
                      "confirmado" && (
                      <>

<BotaoEntrarSessao
  agendamento={atendimentoSelecionado}
  className="ag-botao-primario"
/>


                        <button
                          type="button"
                          className="ag-botao-cancelar"
                          disabled={
                            cancelandoId ===
                            atendimentoSelecionado.id
                          }
                          onClick={() =>
                            cancelar(
                              atendimentoSelecionado
                            )
                          }
                        >
                          <Icone nome="x" />

                          {cancelandoId ===
                          atendimentoSelecionado.id
                            ? "Cancelando..."
                            : "Cancelar atendimento"}
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
