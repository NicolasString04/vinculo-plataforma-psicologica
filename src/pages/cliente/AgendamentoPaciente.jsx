import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  useNavigate,
} from "react-router-dom";

import {
  criarSolicitacao,
  consultarHorariosDisponiveis,
  escutarAgendamentosPaciente,
  mensagemErroAgendamento,
} from "../../services/agendamentosFirebase";

import "./AgendamentoPaciente.css";

const FUSO =
  "America/Sao_Paulo";

const SEMANA = [
  "Dom", "Seg", "Ter", "Qua",
  "Qui", "Sex", "Sáb",
];

// =====================================================
// DATAS E HORÁRIOS
// =====================================================

function dataSaoPaulo() {
  const partes =
    new Intl.DateTimeFormat("en-US", {
      timeZone: FUSO,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());

  const valor = Object.fromEntries(
    partes.map(p => [
      p.type,
      p.value,
    ])
  );

  return `${valor.year}-${valor.month}-${valor.day}`;
}

function horarioSaoPaulo() {
  return new Intl.DateTimeFormat(
    "pt-BR",

    {
      timeZone: FUSO,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }
  ).format(new Date());
}

function isoLocal(data) {
  return (
    `${data.getFullYear()}-` +

    `${String(
      data.getMonth() + 1
    ).padStart(2, "0")}-` +

    `${String(
      data.getDate()
    ).padStart(2, "0")}`
  );
}

function dataExtenso(iso) {
  if (!iso) {
    return "Selecione uma data";
  }

  return new Intl.DateTimeFormat(
    "pt-BR",

    {
      dateStyle: "long",
      timeZone: "UTC",
    }
  ).format(
    new Date(`${iso}T12:00:00Z`)
  );
}

function horaAindaFutura(data, hora) {
  return (
    `${data}T${hora}` >
    `${dataSaoPaulo()}T${horarioSaoPaulo()}`
  );
}

function dataInicial() {
  const d = new Date(
    `${dataSaoPaulo()}T12:00:00`
  );

  d.setDate(
    d.getDate() + 1
  );

  return isoLocal(d);
}

// =====================================================
// POP-UP DE AGENDAMENTO
// =====================================================

export default function AgendamentoPaciente({
  profissional,
  onFechar,
}) {
  const navigate = useNavigate();

  const [data, setData] =
    useState(dataInicial);

  const [hora, setHora] =
    useState("");

  // Nesta BETA, somente atendimento online.

  const modalidade = "online";

  const [mes, setMes] =
    useState(() => {
      const d = new Date(
        `${dataInicial()}T12:00:00`
      );

      return new Date(
        d.getFullYear(),
        d.getMonth(),
        1
      );
    });

  const [enviando, setEnviando] =
    useState(false);

  const [erro, setErro] =
    useState("");

  const [solicitacaoId, setSolicitacaoId] =
    useState("");

  // ===================================================
  // NOVOS ESTADOS DA DISPONIBILIDADE
  // ===================================================

  const [consulta, setConsulta] =
    useState(null);

  const [
    carregandoHorarios,
    setCarregandoHorarios,
  ] = useState(true);

  const [erroHorarios, setErroHorarios] =
    useState("");

  const [atualizacao, setAtualizacao] =
    useState(0);

  const [
    duracaoConfirmada,
    setDuracaoConfirmada,
  ] = useState(null);

  const enviandoRef =
    useRef(false);

  // ===================================================
  // CONSULTAR DISPONIBILIDADE REAL
  // ===================================================

  useEffect(() => {
    if (solicitacaoId) return;

    let vivo = true;

    let ocupado = false;

    const controle =
      new AbortController();

    setConsulta(null);

    setCarregandoHorarios(true);

    setErroHorarios("");

    async function carregar() {
      if (
        ocupado ||
        enviandoRef.current
      ) {
        return;
      }

      ocupado = true;

      try {
        const dados =
          await consultarHorariosDisponiveis(
            profissional.id,

            data,

            controle.signal
          );

        if (
          !vivo ||
          enviandoRef.current
        ) {
          return;
        }

        setConsulta({
          ...dados,

          profissionalId:
            profissional.id,
        });

        // Se o horário selecionado
        // deixar de existir, limpar seleção.

        setHora(h =>
          dados.horarios.some(
            slot => slot.hora === h
          )

            ? h

            : ""
        );

        setErroHorarios("");

      } catch (falha) {
        if (
          !vivo ||
          enviandoRef.current
        ) {
          return;
        }

        setConsulta(null);

        setHora("");

        setErroHorarios(
          mensagemErroAgendamento(falha)
        );

      } finally {
        ocupado = false;

        if (vivo) {
          setCarregandoHorarios(false);
        }
      }
    }

    void carregar();

    // Atualiza enquanto o modal está aberto.

    const timer = setInterval(
      carregar,
      30000
    );

    window.addEventListener(
      "focus",
      carregar
    );

    return () => {
      vivo = false;

      controle.abort();

      clearInterval(timer);

      window.removeEventListener(
        "focus",
        carregar
      );
    };

  }, [
    profissional.id,
    data,
    atualizacao,
    solicitacaoId,
  ]);

  // ===================================================
  // CONTROLE DO POP-UP
  // ===================================================

  useEffect(() => {
    const original =
      document.body.style.overflow;

    document.body.style.overflow =
      "hidden";

    const onKey = e => {
      if (
        e.key === "Escape" &&
        !enviando
      ) {
        onFechar();
      }
    };

    window.addEventListener(
      "keydown",
      onKey
    );

    return () => {
      document.body.style.overflow =
        original;

      window.removeEventListener(
        "keydown",
        onKey
      );
    };

  }, [onFechar, enviando]);

  // ===================================================
  // CALENDÁRIO
  // ===================================================

  const celulas = useMemo(() => {
    const primeiro = new Date(
      mes.getFullYear(),
      mes.getMonth(),
      1
    );

    const inicio =
      primeiro.getDay();

    const total = new Date(
      mes.getFullYear(),
      mes.getMonth() + 1,
      0
    ).getDate();

    return [
      ...Array(inicio).fill(null),

      ...Array.from(
        { length: total },

        (_, i) =>
          isoLocal(
            new Date(
              mes.getFullYear(),
              mes.getMonth(),
              i + 1
            )
          )
      ),
    ];
  }, [mes]);

  // ===================================================
  // HORÁRIOS DA DATA SELECIONADA
  // ===================================================

  const consultaAtual =
    consulta?.data === data &&

    consulta?.profissionalId ===
      profissional.id

      ? consulta

      : null;

  const horarios =
    consultaAtual?.horarios.filter(
      slot =>
        horaAindaFutura(
          data,
          slot.hora
        )
    ) || [];

  const selecionado =
    horarios.find(
      slot => slot.hora === hora
    );

  const hoje =
    dataSaoPaulo();

  const mesAtual = new Date(
    `${hoje}T12:00:00`
  );

  const podeVoltar =
    mes.getFullYear() >
      mesAtual.getFullYear() ||

    (
      mes.getFullYear() ===
        mesAtual.getFullYear() &&

      mes.getMonth() >
        mesAtual.getMonth()
    );

  const podeAvancar =
    (
      mes.getFullYear() -
      mesAtual.getFullYear()
    ) * 12 +

    mes.getMonth() -
    mesAtual.getMonth() < 3;

  // ===================================================
  // SOLICITAR AGENDAMENTO
  // ===================================================

  async function solicitar(e) {
    e.preventDefault();

    if (enviandoRef.current) return;

    if (
      !consultaAtual ||
      !selecionado ||
      carregandoHorarios ||
      !horaAindaFutura(data, hora)
    ) {
      setErro(
        "Selecione uma data e um horário futuros."
      );

      return;
    }

    setErro("");

    enviandoRef.current = true;

    setEnviando(true);

    try {
      const id =
        await criarSolicitacao({
          psicologoUid:
            profissional.id,

          data,

          hora,

          modalidade,

          revisao:
            consultaAtual.revisao,
        });

      setDuracaoConfirmada(
        selecionado.duracao
      );

      setSolicitacaoId(id);

    } catch (falha) {
      setErro(
        mensagemErroAgendamento(falha)
      );

      setHora("");

      // Reconsultar caso o horário
      // tenha sido ocupado ou alterado.

      setAtualizacao(v => v + 1);

    } finally {
      enviandoRef.current = false;

      setEnviando(false);
    }
  }

  // ===================================================
  // INTERFACE
  // ===================================================

  return (
    <div
      className="ap-sombra"
      onMouseDown={e => {
        if (
          e.target === e.currentTarget &&
          !enviando
        ) {
          onFechar();
        }
      }}
    >

      <section
        className="ap-dialogo"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ap-titulo"
      >

        <button
          type="button"
          className="ap-fechar"
          aria-label="Fechar"
          onClick={onFechar}
          disabled={enviando}
        >
          ×
        </button>

        {solicitacaoId ? (

          /* ===========================================
             CONFIRMAÇÃO DA SOLICITAÇÃO
          =========================================== */

          <div className="ap-sucesso">

            <span
              className="ap-check"
              aria-hidden="true"
            >
              ✓
            </span>

            <h2 id="ap-titulo">
              Solicitação enviada!
            </h2>

            <p>
              Seu pedido foi registrado e está
              aguardando a resposta do profissional.
            </p>

            <div className="ap-resumo">

              <strong>
                {profissional.nome}
              </strong>

              <span>
                ▦ {dataExtenso(data)}
              </span>

              <span>
                ◷ {hora} · {duracaoConfirmada} minutos
              </span>

              <span>
                Online
              </span>

              <span className="ap-tag">
                Status: solicitado
              </span>

            </div>

            <button
              className="ap-principal"
              type="button"
              onClick={() =>
                navigate(
                  "/cliente/atendimentos"
                )
              }
            >
              Ver meus atendimentos
            </button>

            <button
              className="ap-link"
              type="button"
              onClick={onFechar}
            >
              Voltar à busca
            </button>

          </div>

        ) : (

          /* ===========================================
             FORMULÁRIO
          =========================================== */

          <form onSubmit={solicitar}>

            <h2 id="ap-titulo">
              Agendar sessão
            </h2>

            <div className="ap-profissional">

              <div className="ap-avatar">

                {typeof profissional.fotoURL === "string" && profissional.fotoURL.startsWith("https://") ? (
                  <img
                    src={profissional.fotoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  profissional.nome
                    .slice(0, 1)
                    .toUpperCase()
                )}

              </div>

              <div>

                <strong>
                  {profissional.nome}
                </strong>

                <small>
                  CRP {profissional.crp || "não informado"} · não verificado na BETA
                </small>

              </div>

            </div>

            <div className="ap-escolha">

              {/* CALENDÁRIO */}

              <div>

                <h3>
                  <span className="ap-numero">
                    1
                  </span>

                  Escolha a data
                </h3>

                <div className="ap-calendario">

                  <div className="ap-mes">

                    <button
                      type="button"
                      disabled={
                        !podeVoltar ||
                        enviando
                      }
                      onClick={() =>
                        setMes(
                          new Date(
                            mes.getFullYear(),

                            mes.getMonth() - 1,

                            1
                          )
                        )
                      }
                    >
                      ‹
                    </button>

                    <strong>

                      {new Intl.DateTimeFormat(
                        "pt-BR",

                        {
                          month: "long",

                          year: "numeric",
                        }
                      ).format(mes)}

                    </strong>

                    <button
                      type="button"
                      disabled={
                        !podeAvancar ||
                        enviando
                      }
                      onClick={() =>
                        setMes(
                          new Date(
                            mes.getFullYear(),

                            mes.getMonth() + 1,

                            1
                          )
                        )
                      }
                    >
                      ›
                    </button>

                  </div>

                  <div className="ap-dias">

                    {SEMANA.map(d => (
                      <b key={d}>
                        {d}
                      </b>
                    ))}

                    {celulas.map((d, i) =>
                      d ? (

                        <button
                          type="button"
                          key={d}
                          disabled={
                            d < hoje ||
                            enviando
                          }
                          className={
                            d === data

                              ? "ap-selecionado"

                              : ""
                          }
                          onClick={() => {
                            setData(d);

                            setHora("");
                          }}
                        >
                          {Number(d.slice(-2))}
                        </button>

                      ) : (

                        <span
                          key={`vazio-${i}`}
                        />

                      )
                    )}

                  </div>

                </div>

              </div>

              {/* =======================================
                  NOVO — HORÁRIOS DINÂMICOS
              ======================================= */}

              <div>

                <h3>
                  <span className="ap-numero">
                    2
                  </span>

                  Escolha o horário
                </h3>

                <p className="ap-ajuda">

                  {consultaAtual?.configurado

                    ? `${consultaAtual.duracao} minutos por sessão · horários sujeitos à confirmação.`

                    : "Horários definidos pelo profissional."}

                </p>

                {carregandoHorarios ? (

                  <p role="status">
                    Consultando horários...
                  </p>

                ) : erroHorarios ? (

                  <div role="alert">

                    <p>
                      {erroHorarios}
                    </p>

                    <button
                      type="button"
                      className="ap-link"
                      disabled={enviando}
                      onClick={() =>
                        setAtualizacao(
                          v => v + 1
                        )
                      }
                    >
                      Tentar novamente
                    </button>

                  </div>

                ) : (

                  <div className="ap-horarios">

                    {horarios.map(slot => (

                      <button
                        type="button"
                        key={slot.hora}
                        disabled={enviando}
                        className={
                          hora === slot.hora

                            ? "ap-selecionado"

                            : ""
                        }
                        onClick={() =>
                          setHora(slot.hora)
                        }
                        title={`${slot.hora} até ${slot.termino}`}
                      >
                        {slot.hora}
                      </button>

                    ))}

                    {!horarios.length && (

                      <p>

                        {consultaAtual?.configurado === false

                          ? "O profissional ainda não configurou os horários."

                          : "Nenhum horário livre nesta data. Selecione outro dia."}

                      </p>

                    )}

                  </div>

                )}

                {/* RESUMO DO HORÁRIO */}

                {selecionado && (

                  <p className="ap-ajuda">

                    {selecionado.hora}
                    {" até "}
                    {selecionado.termino}
                    {" · "}
                    {selecionado.duracao}
                    {" minutos"}

                  </p>

                )}

              </div>

            </div>

            {/* MODALIDADE */}

            <div className="ap-modalidades">

              <h3>
                <span className="ap-numero">
                  3
                </span>

                Modalidade
              </h3>

              <label>

                <input
                  type="radio"
                  checked={
                    modalidade === "online"
                  }
                  readOnly
                />

                Online (videochamada)

              </label>

            </div>

            {/* OBSERVAÇÕES */}

            <label className="ap-observacoes">

              Observações (opcional)

              <textarea
                disabled
                rows={2}
                placeholder="Em breve: mensagens ao profissional com proteção específica."
              />

            </label>

            <p className="ap-privacidade">
              A duração é definida pelo profissional.
              O pedido não garante a reserva até a
              confirmação. Não envie dados clínicos
              neste formulário.
            </p>

            {erro && (

              <p
                className="ap-erro"
                role="alert"
              >
                {erro}
              </p>

            )}

            <div className="ap-acoes">

              <button
                type="button"
                className="ap-secundario"
                onClick={onFechar}
                disabled={enviando}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="ap-principal"
                disabled={
                  !selecionado ||
                  !consultaAtual ||
                  carregandoHorarios ||
                  enviando
                }
              >
                {enviando

                  ? "Enviando..."

                  : "Solicitar agendamento"}
              </button>

            </div>

          </form>

        )}

      </section>

    </div>
  );
}

// =====================================================
// RESUMO DE AGENDAMENTOS NA HOME DO PACIENTE
// =====================================================

export function ResumoAgendamentosHome() {
  const [lista, setLista] =
    useState([]);

  const [erro, setErro] =
    useState("");

  const navigate =
    useNavigate();

  useEffect(() => {
    let cancelar;

    try {
      cancelar =
        escutarAgendamentosPaciente(
          setLista,

          () =>
            setErro(
              "Não foi possível consultar seus agendamentos."
            )
        );

    } catch {
      setErro(
        "Entre na sua conta para consultar os agendamentos."
      );
    }

    return () => cancelar?.();

  }, []);

  const ativos = lista.filter(
    item =>
      [
        "solicitado",
        "confirmado",
      ].includes(item.status)
  );

  if (erro) {
    return (
      <div className="ap-home-vazio">
        {erro}
      </div>
    );
  }

  if (!ativos.length) {
    return (
      <div className="eh-atendimentos-vazio">

        <div>

          <strong>
            Nenhum atendimento agendado.
          </strong>

          <p>
            Quando você solicitar uma sessão,
            ela aparecerá aqui.
          </p>

        </div>

      </div>
    );
  }

  return (
    <div className="ap-home-lista">

      {ativos.slice(0, 3).map(item => (

        <div
          className="ap-home-item"
          key={item.id}
        >

          <span>

            <b>
              {dataExtenso(item.data)}
            </b>

            {" · "}

            {item.hora}

          </span>

          <span className="ap-tag">

            {item.status === "solicitado"

              ? "Aguardando confirmação"

              : "Confirmado"}

          </span>

        </div>

      ))}

      <button
        type="button"
        className="ap-link"
        onClick={() =>
          navigate(
            "/cliente/atendimentos"
          )
        }
      >
        Ver meus atendimentos
      </button>

    </div>
  );
}

// =====================================================
// LINHA DO TEMPO DO AGENDAMENTO
// =====================================================

export function LinhaDoTempoAgendamento({
  atendimento,
}) {
  if (!atendimento) {
    return null;
  }

  const confirmado = [
    "confirmado",
    "concluido",
  ].includes(atendimento.status);

  const negado = [
    "recusado",
    "cancelado",
  ].includes(atendimento.status);

  function instante(timestamp) {
    return (
      timestamp?.toDate?.()?.toLocaleString(
        "pt-BR",

        {
          timeZone: FUSO,

          dateStyle: "short",

          timeStyle: "short",
        }
      ) || ""
    );
  }

  return (
    <div className="ap-timeline">

      <h3>
        Acompanhamento da solicitação
      </h3>

      <div className="ap-etapa feita">

        <i />

        <div>

          <b>
            {atendimento.tipoAtendimento === "espontaneo" ? "Atendimento espontâneo registrado" : "Solicitação enviada"}
          </b>

          <small>
            {instante(atendimento.criadoEm)}
          </small>

        </div>

      </div>

      <div
        className={`ap-etapa ${
          atendimento.status !== "solicitado"

            ? "feita"

            : ""
        }`}
      >

        <i />

        <div>

          <b>

            {atendimento.status === "solicitado"

              ? "Aguardando avaliação do profissional"

              : "Solicitação analisada"}

          </b>

        </div>

      </div>

      <div
        className={`ap-etapa ${
          confirmado || negado

            ? "feita"

            : ""
        }`}
      >

        <i />

        <div>

          <b>

            {confirmado

              ? "Atendimento confirmado"

              : negado

                ? (
                    atendimento.status === "recusado"

                      ? "Solicitação recusada"

                      : "Atendimento cancelado"
                  )

                : "Confirmação do atendimento"}

          </b>

          {confirmado && (

            <small>
              {instante(
                atendimento.confirmadoEm
              )}
            </small>

          )}

        </div>

      </div>

    </div>
  );
}