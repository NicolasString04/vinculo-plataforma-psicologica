import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useNavigate } from "react-router-dom";

import { auth } from "../../firebase";

import {
  criarSolicitacao,
  consultarHorariosDisponiveis,
  escutarAgendamentosPaciente,
  escutarPropostasRecebidas,
  mensagemErroAgendamento,
  origemSolicitacao,
  permissoesAgendamento,
  rotuloSolicitacao,
} from "../../services/agendamentosFirebase";

import "./AgendamentoPaciente.css";

// =====================================================
// ELORA — AGENDAMENTO DO PACIENTE
// BETA 0.3
// =====================================================

const FUSO = "America/Sao_Paulo";

const SEMANA = [
  "Dom", "Seg", "Ter", "Qua",
  "Qui", "Sex", "Sáb",
];

// =====================================================
// DATAS E HORÁRIOS
// =====================================================

function dataSaoPaulo() {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const valor = Object.fromEntries(
    partes.map(p => [p.type, p.value])
  );

  return `${valor.year}-${valor.month}-${valor.day}`;
}

function horarioSaoPaulo() {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

function isoLocal(data) {
  return (
    `${data.getFullYear()}-` +
    `${String(data.getMonth() + 1).padStart(2, "0")}-` +
    `${String(data.getDate()).padStart(2, "0")}`
  );
}

function dataExtenso(iso) {
  if (!iso) {
    return "Selecione uma data";
  }

  const data = new Date(`${iso}T12:00:00Z`);

  if (!Number.isFinite(data.getTime())) {
    return "Data não informada";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(data);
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

  d.setDate(d.getDate() + 1);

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

  const [data, setData] = useState(dataInicial);
  const [hora, setHora] = useState("");

  const modalidade = "online";

  const [mes, setMes] = useState(() => {
    const d = new Date(`${dataInicial()}T12:00:00`);

    return new Date(
      d.getFullYear(),
      d.getMonth(),
      1
    );
  });

  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [solicitacaoId, setSolicitacaoId] = useState("");
  const [consulta, setConsulta] = useState(null);

  const [
    carregandoHorarios,
    setCarregandoHorarios,
  ] = useState(true);

  const [
    erroHorarios,
    setErroHorarios,
  ] = useState("");

  const [atualizacao, setAtualizacao] = useState(0);

  const [
    duracaoConfirmada,
    setDuracaoConfirmada,
  ] = useState(null);

  const enviandoRef = useRef(false);

  // ===================================================
  // CONSULTAR DISPONIBILIDADE REAL
  // ===================================================

  useEffect(() => {
    if (solicitacaoId) return;

    let vivo = true;
    let ocupado = false;

    const controle = new AbortController();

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
          profissionalId: profissional.id,
        });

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

    document.body.style.overflow = "hidden";

    const onKey = e => {
      if (
        e.key === "Escape" &&
        !enviandoRef.current
      ) {
        onFechar();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => {
      document.body.style.overflow = original;

      window.removeEventListener(
        "keydown",
        onKey
      );
    };

  }, [onFechar]);

  // ===================================================
  // CALENDÁRIO
  // ===================================================

  const celulas = useMemo(() => {
    const primeiro = new Date(
      mes.getFullYear(),
      mes.getMonth(),
      1
    );

    const inicio = primeiro.getDay();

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
  // HORÁRIOS DISPONÍVEIS
  // ===================================================

  const consultaAtual =
    consulta?.data === data &&
    consulta?.profissionalId === profissional.id

      ? consulta

      : null;

  const horarios =
    consultaAtual?.horarios.filter(
      slot =>
        horaAindaFutura(data, slot.hora)
    ) || [];

  const selecionado =
    horarios.find(slot => slot.hora === hora);

  const hoje = dataSaoPaulo();

  const mesAtual = new Date(
    `${hoje}T12:00:00`
  );

  const podeVoltar =
    mes.getFullYear() > mesAtual.getFullYear() ||
    (
      mes.getFullYear() === mesAtual.getFullYear() &&
      mes.getMonth() > mesAtual.getMonth()
    );

  const podeAvancar =
    (
      mes.getFullYear() - mesAtual.getFullYear()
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
      const id = await criarSolicitacao({
        psicologoUid: profissional.id,
        data,
        hora,
        modalidade,
        revisao: consultaAtual.revisao,
      });

      setDuracaoConfirmada(
        selecionado.duracao || consultaAtual.duracao
      );

      setSolicitacaoId(id);

    } catch (falha) {
      setErro(
        mensagemErroAgendamento(falha)
      );

      setHora("");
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
          !enviandoRef.current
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

          /* CONFIRMAÇÃO DA SOLICITAÇÃO */

          <div className="ap-sucesso">

            <span className="ap-check" aria-hidden="true">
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

              <strong>{profissional.nome}</strong>

              <span>
                ▦ {dataExtenso(data)}
              </span>

              <span>
                ◷ {hora} · {duracaoConfirmada} minutos
              </span>

              <span>Online</span>

              <span className="ap-tag">
                Aguardando confirmação do psicólogo
              </span>

            </div>

            <button
              className="ap-principal"
              type="button"
              onClick={() =>
                navigate("/cliente/atendimentos")
              }
            >
              Ver meus atendimentos
            </button>

            <button
              className="ap-link"
              type="button"
              onClick={onFechar}
            >
              Voltar
            </button>

          </div>

        ) : (

          <form onSubmit={solicitar}>

            <h2 id="ap-titulo">
              Agendar sessão
            </h2>

            <div className="ap-profissional">

              <div className="ap-avatar">

                {typeof profissional.fotoURL === "string" &&
                  profissional.fotoURL.startsWith("https://") ? (

                    <img
                      src={profissional.fotoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                    />

                  ) : (

                    (profissional.nome || "P")
                      .slice(0, 1)
                      .toUpperCase()

                  )}

              </div>

              <div>

                <strong>{profissional.nome}</strong>

                <small>
                  CRP {profissional.crp || "não informado"}
                  {" · não verificado na BETA"}
                </small>

              </div>

            </div>

            <div className="ap-escolha">

              {/* CALENDÁRIO */}

              <div>

                <h3>
                  <span className="ap-numero">1</span>
                  Escolha a data
                </h3>

                <div className="ap-calendario">

                  <div className="ap-mes">

                    <button
                      type="button"
                      disabled={!podeVoltar || enviando}
                      aria-label="Mês anterior"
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
                      {new Intl.DateTimeFormat("pt-BR", {
                        month: "long",
                        year: "numeric",
                      }).format(mes)}
                    </strong>

                    <button
                      type="button"
                      disabled={!podeAvancar || enviando}
                      aria-label="Próximo mês"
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
                      <b key={d}>{d}</b>
                    ))}

                    {celulas.map((d, i) =>
                      d ? (
                        <button
                          type="button"
                          key={d}
                          disabled={d < hoje || enviando}
                          className={
                            d === data ? "ap-selecionado" : ""
                          }
                          aria-pressed={d === data}
                          onClick={() => {
                            setData(d);
                            setHora("");
                            setErro("");
                          }}
                        >
                          {Number(d.slice(-2))}
                        </button>
                      ) : (
                        <span key={`vazio-${i}`} />
                      )
                    )}

                  </div>

                </div>

              </div>

              {/* HORÁRIOS DINÂMICOS */}

              <div>

                <h3>
                  <span className="ap-numero">2</span>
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

                    <p>{erroHorarios}</p>

                    <button
                      type="button"
                      className="ap-link"
                      disabled={enviando}
                      onClick={() =>
                        setAtualizacao(v => v + 1)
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
                        aria-pressed={hora === slot.hora}
                        onClick={() => setHora(slot.hora)}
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
                <span className="ap-numero">3</span>
                Modalidade
              </h3>

              <label>
                <input
                  type="radio"
                  checked={modalidade === "online"}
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
              O pedido não garante a reserva até a confirmação.
              Não envie dados clínicos neste formulário.
            </p>

            {erro && (
              <p className="ap-erro" role="alert">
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
// HOOK — PROPOSTAS RECEBIDAS PELO PACIENTE
//
// Utilizado no resumo da Home e disponível para
// integração com o sino de notificações.
// =====================================================

export function usePropostasPaciente(uid) {
  const [estado, setEstado] = useState(null);
  const [agora, setAgora] = useState(Date.now());

  useEffect(() => {
    if (!uid) return;

    const timer = setInterval(
      () => setAgora(Date.now()),
      15000
    );

    return () => clearInterval(timer);

  }, [uid]);

  useEffect(() => {
    if (!uid) return;

    let vivo = true;
    let cancelar;

    setEstado({
      uid,
      lista: [],
      pronto: false,
      erro: "",
    });

    try {
      cancelar = escutarPropostasRecebidas(
        "paciente",

        (lista, pronto) => {
          if (
            !vivo ||
            auth.currentUser?.uid !== uid
          ) {
            return;
          }

          setEstado({
            uid,
            lista,
            pronto,
            erro: "",
          });
        },

        falha => {
          if (!vivo) return;

          setEstado({
            uid,
            lista: [],
            pronto: false,
            erro: mensagemErroAgendamento(falha),
          });
        }
      );

    } catch (falha) {
      setEstado({
        uid,
        lista: [],
        pronto: false,
        erro: mensagemErroAgendamento(falha),
      });
    }

    return () => {
      vivo = false;
      cancelar?.();
    };

  }, [uid]);

  const atual =
    estado?.uid === uid ? estado : null;

  const propostas = (
    atual?.lista || []
  ).filter(
    item =>
      permissoesAgendamento(
        item,
        uid,
        agora
      ).podeAceitar
  );

  return {
    propostas,
    quantidade: propostas.length,
    pronto: atual?.pronto === true,
    erro: atual?.erro || "",
  };
}

// =====================================================
// RESUMO DE AGENDAMENTOS NA HOME
// =====================================================

export function ResumoAgendamentosHome() {
  const [lista, setLista] = useState([]);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  const navigate = useNavigate();

  const uid = auth.currentUser?.uid;

  const propostas = usePropostasPaciente(uid);

  useEffect(() => {
    if (!uid) return;

    let vivo = true;
    let cancelar;

    setLista([]);
    setCarregando(true);
    setErro("");

    try {
      cancelar = escutarAgendamentosPaciente(
        registros => {
          if (!vivo) return;

          setLista(registros);
          setErro("");
          setCarregando(false);
        },

        falha => {
          if (!vivo) return;

          setErro(
            mensagemErroAgendamento(falha)
          );

          setCarregando(false);
        }
      );

    } catch {
      setErro(
        "Entre na sua conta para consultar os agendamentos."
      );

      setCarregando(false);
    }

    return () => {
      vivo = false;
      cancelar?.();
    };

  }, [uid]);

  const registros = new Map(
    lista.map(item => [item.id, item])
  );

  for (const item of propostas.propostas) {
    const anterior = registros.get(item.id);

    if (!anterior || anterior.status === "solicitado") {
      registros.set(item.id, item);
    }
  }

  const ativos = [...registros.values()]
    .filter(
      item =>
        ["solicitado", "confirmado"].includes(item.status)
    )
    .filter(item => {
      const inicio = item.inicioEm?.toMillis?.() ||
        Date.parse(`${item.data}T${item.hora}:00-03:00`);

      const fim =
        inicio + Number(item.duracao || 50) * 60000;

      return item.status === "solicitado"
        ? inicio > Date.now()
        : fim > Date.now();
    })
    .sort((a, b) => {
      const prioridade = item =>
        permissoesAgendamento(item, uid).podeAceitar
          ? 0
          : 1;

      return prioridade(a) - prioridade(b) ||
        `${a.data}T${a.hora}`.localeCompare(
          `${b.data}T${b.hora}`
        );
    });

  return (
    <>

      {/* NOTIFICAÇÃO DE PROPOSTAS */}

      {propostas.pronto && propostas.quantidade > 0 && (

        <div
          role="status"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: 16,
            marginBottom: 16,
            background: "#fff6e6",
            color: "#93671f",
            border: "1px solid #eddbb6",
            borderRadius: 12,
          }}
        >

          <div>

            <strong>
              Nova proposta de atendimento
            </strong>

            <p style={{
              margin: "5px 0 0",
              fontSize: 13,
            }}>
              Você possui {propostas.quantidade}
              {" "}proposta(s) aguardando sua confirmação.
            </p>

          </div>

          <button
            type="button"
            className="ap-principal"
            onClick={() =>
              navigate("/cliente/atendimentos", {
                state: {
                  aba: "recebidos",
                },
              })
            }
          >
            Ver propostas
          </button>

        </div>

      )}

      {propostas.erro && (
        <p role="alert">
          Não foi possível verificar as novas propostas.
        </p>
      )}

      {erro ? (

        <div className="ap-home-vazio">
          {erro}
        </div>

      ) : carregando ? (

        <div className="ap-home-vazio" role="status">
          Consultando seus atendimentos...
        </div>

      ) : !ativos.length ? (

        <div className="eh-atendimentos-vazio">

          <div>

            <strong>
              Nenhum atendimento agendado.
            </strong>

            <p>
              Quando você solicitar ou receber uma sessão,
              ela aparecerá aqui.
            </p>

          </div>

        </div>

      ) : (

        <div className="ap-home-lista">

          {ativos.slice(0, 3).map(item => (

            <div className="ap-home-item" key={item.id}>

              <span>
                <b>{dataExtenso(item.data)}</b>
                {" · "}
                {item.hora}
              </span>

              <span className="ap-tag">
                {item.status === "solicitado"
                  ? rotuloSolicitacao(item, uid)
                  : "Confirmado"}
              </span>

            </div>

          ))}

          <button
            type="button"
            className="ap-link"
            onClick={() =>
              navigate("/cliente/atendimentos")
            }
          >
            Ver meus atendimentos
          </button>

        </div>

      )}

    </>
  );
}

// =====================================================
// LINHA DO TEMPO DO AGENDAMENTO
// =====================================================

export function LinhaDoTempoAgendamento({
  atendimento,
}) {
  if (!atendimento) return null;

  const confirmado = [
    "confirmado",
    "concluido",
  ].includes(atendimento.status);

  const negado = [
    "recusado",
    "cancelado",
  ].includes(atendimento.status);

  const espontaneo =
    atendimento.tipoAtendimento === "espontaneo";

  const propostaProfissional =
    origemSolicitacao(atendimento) === "psicologo";

  function instante(timestamp) {
    return (
      timestamp?.toDate?.()?.toLocaleString("pt-BR", {
        timeZone: FUSO,
        dateStyle: "short",
        timeStyle: "short",
      }) || ""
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
            {espontaneo
              ? "Atendimento espontâneo registrado"
              : propostaProfissional
                ? "Proposta enviada pelo psicólogo"
                : "Solicitação enviada pelo paciente"}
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
              ? propostaProfissional
                ? "Aguardando confirmação do paciente"
                : "Aguardando confirmação do profissional"
              : atendimento.status === "cancelado"
                ? "Solicitação cancelada"
                : "Solicitação analisada"}
          </b>

        </div>

      </div>

      <div
        className={`ap-etapa ${
          confirmado || negado ? "feita" : ""
        }`}
      >

        <i />

        <div>

          <b>
            {confirmado
              ? "Atendimento confirmado"
              : negado
                ? atendimento.status === "recusado"
                  ? "Solicitação recusada"
                  : "Atendimento cancelado"
                : "Confirmação do atendimento"}
          </b>

          {confirmado && (
            <small>
              {instante(atendimento.confirmadoEm)}
            </small>
          )}

          {negado && (
            <small>
              {instante(
                atendimento.recusadoEm ||
                atendimento.canceladoEm
              )}
            </small>
          )}

        </div>

      </div>

      {atendimento.status === "concluido" && (

        <div className="ap-etapa feita">

          <i />

          <div>

            <b>Atendimento concluído</b>

            <small>
              {instante(atendimento.concluidoEm)}
            </small>

          </div>

        </div>

      )}

    </div>
  );
}