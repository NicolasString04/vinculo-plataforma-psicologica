import {
  useEffect,
  useRef,
  useState,
} from "react";

import { auth } from "../../firebase";

import {
  consultarHorariosAcompanhamento,
  solicitarSessaoAcompanhamento,
} from "../../services/acompanhamentosFirebase";

import "./AgendamentoPsicologo.css";

// =====================================================
// ELORA — AGENDAMENTO PELO PSICÓLOGO
// BETA 0.3
// =====================================================

const FUSO = "America/Sao_Paulo";

function dataSaoPaulo() {
  const partes = new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: FUSO,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  ).formatToParts(new Date());

  const dados = Object.fromEntries(
    partes.map(item => [
      item.type,
      item.value,
    ])
  );

  return `${dados.year}-${dados.month}-${dados.day}`;
}

function adicionarDias(iso, quantidade) {
  const data = new Date(
    `${iso}T12:00:00Z`
  );

  data.setUTCDate(
    data.getUTCDate() + quantidade
  );

  return data.toISOString().slice(0, 10);
}

function formatarData(iso) {
  if (!iso) return "—";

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

function horarioFuturo(data, hora) {
  const inicio = Date.parse(
    `${data}T${hora}:00-03:00`
  );

  return Number.isFinite(inicio) &&
    inicio > Date.now();
}

function iniciais(nome = "") {
  return String(nome)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(item => item[0])
    .join("")
    .toUpperCase() || "P";
}

// =====================================================
// ÍCONES
// =====================================================

function Icone({
  nome,
  tamanho = 20,
}) {
  const desenhos = {
    calendario: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M8 3v4M16 3v4M3 10h18" />
      </>
    ),

    relogio: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l4 3" />
      </>
    ),

    fechar: (
      <path d="m6 6 12 12M18 6 6 18" />
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    video: (
      <>
        <rect x="3" y="5" width="13" height="14" rx="2" />
        <path d="m16 10 5-4v12l-5-4" />
      </>
    ),

    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 7h.01" />
      </>
    ),

    enviar: (
      <>
        <path d="m3 3 19 9-19 9 4-9-4-9Z" />
        <path d="M7 12h15" />
      </>
    ),

    atualizar: (
      <>
        <path d="M3 12a9 9 0 1 1 3 6.7" />
        <path d="M3 4v8h8" />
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
      {desenhos[nome] || desenhos.info}
    </svg>
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function AgendamentoPsicologo({
  paciente,

  psicologoUid,

  onFechar,

  onSucesso,
}) {
  const pacienteUid =
    paciente?.uid || paciente?.id;

  const acompanhamentoId =
    paciente?.acompanhamentoId;

  const dialogRef = useRef(null);

  const enviandoRef = useRef(false);

  const vivoRef = useRef(false);

  const consultaVersao = useRef(0);

  const [data, setData] =
    useState(() =>
      adicionarDias(dataSaoPaulo(), 1)
    );

  const [hora, setHora] =
    useState("");

  const [consulta, setConsulta] =
    useState(null);

  const [carregando, setCarregando] =
    useState(true);

  const [enviando, setEnviando] =
    useState(false);

  const [erroHorarios, setErroHorarios] =
    useState("");

  const [erroEnvio, setErroEnvio] =
    useState("");

  const [atualizacao, setAtualizacao] =
    useState(0);

  const [resultado, setResultado] =
    useState(null);

  const hoje = dataSaoPaulo();

  const dataLimite =
    adicionarDias(hoje, 124);

  const autorizado =
    Boolean(
      psicologoUid &&
      pacienteUid &&
      acompanhamentoId &&
      paciente?.vinculoAtivo === true &&
      paciente.acompanhamento?.status === "ativo" &&
      paciente.acompanhamento?.psicologoUid === psicologoUid &&
      paciente.acompanhamento?.pacienteUid === pacienteUid &&
      auth.currentUser?.uid === psicologoUid &&
      auth.currentUser?.emailVerified
    );

  // ===================================================
  // ABRIR MODAL
  // ===================================================

  useEffect(() => {
    vivoRef.current = true;

    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }

    return () => {
      vivoRef.current = false;

      consultaVersao.current++;

      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

  // ===================================================
  // CONSULTAR DISPONIBILIDADE REAL
  // ===================================================

  useEffect(() => {
    const versao =
      ++consultaVersao.current;

    let ativo = true;

    let consultando = false;

    setConsulta(null);

    setHora("");

    setErroHorarios("");

    if (resultado) {
      setCarregando(false);
      return;
    }

    if (!autorizado) {
      setCarregando(false);

      setErroHorarios(
        "O acompanhamento não está autorizado."
      );

      return;
    }

    if (
      !data ||
      data < hoje ||
      data > dataLimite
    ) {
      setCarregando(false);

      setErroHorarios(
        "Selecione uma data válida."
      );

      return;
    }

    function consultaValida() {
      return (
        ativo &&
        vivoRef.current &&
        consultaVersao.current === versao &&
        auth.currentUser?.uid === psicologoUid
      );
    }

    async function carregar() {
      if (
        consultando ||
        enviandoRef.current ||
        !consultaValida()
      ) {
        return;
      }

      consultando = true;

      setCarregando(true);

      try {
        const resposta =
          await consultarHorariosAcompanhamento({
            pacienteUid,

            psicologoUid,

            data,
          });

        if (
          !consultaValida() ||
          enviandoRef.current
        ) {
          return;
        }

        if (
          !resposta ||
          resposta.data !== data ||
          !Array.isArray(resposta.horarios)
        ) {
          throw new Error(
            "Resposta inválida da agenda."
          );
        }

        if (
          resposta.configurado === true &&
          (
            !Number.isInteger(resposta.revisao) ||
            !Number.isInteger(resposta.duracao)
          )
        ) {
          throw new Error(
            "Configuração de disponibilidade inválida."
          );
        }

        const horarios =
          resposta.horarios.filter(
            slot =>
              typeof slot?.hora === "string" &&
              /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.hora) &&
              horarioFuturo(data, slot.hora)
          );

        setConsulta({
          ...resposta,

          horarios,

          pacienteUid,

          acompanhamentoId,
        });

        setHora(anterior =>
          horarios.some(
            slot => slot.hora === anterior
          )
            ? anterior
            : ""
        );

        setErroHorarios("");

      } catch (erro) {
        if (
          consultaValida() &&
          !enviandoRef.current
        ) {
          setConsulta(null);

          setHora("");

          setErroHorarios(
            erro.message ||
            "Não foi possível consultar os horários."
          );
        }

      } finally {
        consultando = false;

        if (consultaValida()) {
          setCarregando(false);
        }
      }
    }

    void carregar();

    const timer = setInterval(() => {
      if (
        document.visibilityState === "visible"
      ) {
        void carregar();
      }
    }, 30000);

    window.addEventListener(
      "focus",
      carregar
    );

    return () => {
      ativo = false;

      clearInterval(timer);

      window.removeEventListener(
        "focus",
        carregar
      );
    };

  }, [
    autorizado,
    acompanhamentoId,
    pacienteUid,
    psicologoUid,
    data,
    hoje,
    dataLimite,
    atualizacao,
    resultado,
  ]);

  // ===================================================
  // VALIDAR HORÁRIO SELECIONADO
  // ===================================================

  const consultaAtual =
    consulta?.data === data &&
    consulta?.pacienteUid === pacienteUid &&
    consulta?.acompanhamentoId === acompanhamentoId

      ? consulta

      : null;

  const slotSelecionado =
    consultaAtual?.horarios?.find(
      slot => slot.hora === hora
    );

  const podeEnviar =
    autorizado &&
    !resultado &&
    !carregando &&
    !enviando &&
    Boolean(slotSelecionado) &&
    consultaAtual?.configurado === true &&
    Number.isInteger(consultaAtual?.revisao) &&
    horarioFuturo(data, hora);

  function fechar() {
    if (!enviandoRef.current) {
      onFechar?.();
    }
  }

  // ===================================================
  // ENVIAR PROPOSTA
  // ===================================================

  async function enviar(evento) {
    evento.preventDefault();

    if (
      !podeEnviar ||
      enviandoRef.current
    ) {
      return;
    }

    enviandoRef.current = true;

    setEnviando(true);

    setErroEnvio("");

    try {
      const resposta =
        await solicitarSessaoAcompanhamento({
          pacienteUid,

          psicologoUid,

          data,

          hora,

          revisao:
            consultaAtual.revisao,
        });

      if (
        !resposta?.id ||
        resposta.status !== "solicitado"
      ) {
        throw new Error(
          "Não foi possível confirmar o envio. Consulte sua agenda antes de tentar novamente."
        );
      }

      if (
        !vivoRef.current ||
        auth.currentUser?.uid !== psicologoUid
      ) {
        return;
      }

      const registro = {
        id: resposta.id,

        data,

        hora,

        duracao:
          resposta.duracao ||
          consultaAtual.duracao,

        pacienteUid,
      };

      consultaVersao.current++;

      setResultado(registro);

      onSucesso?.(registro);

    } catch (erro) {
      if (
        vivoRef.current &&
        auth.currentUser?.uid === psicologoUid
      ) {
        setErroEnvio(
          erro.message ||
          "Não foi possível enviar a proposta."
        );

        // Uma falha de envio pode indicar que
        // o horário deixou de estar disponível.

        setHora("");

        setAtualizacao(
          valor => valor + 1
        );
      }

    } finally {
      enviandoRef.current = false;

      if (vivoRef.current) {
        setEnviando(false);
      }
    }
  }

  // ===================================================
  // INTERFACE
  // ===================================================

  return (
    <dialog
      ref={dialogRef}
      className="aps-dialog"
      aria-labelledby="aps-titulo"
      onCancel={evento => {
        evento.preventDefault();
        fechar();
      }}
    >
      <div className="aps-conteudo">

        <button
          type="button"
          className="aps-fechar"
          aria-label="Fechar agendamento"
          disabled={enviando}
          onClick={fechar}
        >
          <Icone nome="fechar" />
        </button>

        {resultado ? (

          <div className="aps-confirmacao">

            <span className="aps-sucesso-icone">
              <Icone
                nome="check"
                tamanho={36}
              />
            </span>

            <h2 id="aps-titulo">
              Proposta enviada!
            </h2>

            <p>
              O paciente receberá a solicitação
              e poderá confirmar ou recusar
              o atendimento.
            </p>

            <div className="aps-resumo">

              <strong>
                {paciente.nome}
              </strong>

              <span>
                {formatarData(resultado.data)}
              </span>

              <span>
                {resultado.hora} ·{" "}
                {resultado.duracao} minutos
              </span>

              <span className="aps-status-pendente">
                Aguardando confirmação do paciente
              </span>

            </div>

            <button
              type="button"
              className="aps-btn aps-btn-primario"
              onClick={fechar}
            >
              Concluir
            </button>

          </div>

        ) : (

          <>

            <header className="aps-topo">

              <span className="aps-topo-icone">
                <Icone
                  nome="calendario"
                  tamanho={29}
                />
              </span>

              <span className="aps-eyebrow">
                CONTINUIDADE DO CUIDADO
              </span>

              <h2 id="aps-titulo">
                Agendar próxima sessão
              </h2>

              <p>
                Escolha um horário para propor
                um atendimento ao paciente.
              </p>

            </header>

            {/* PACIENTE SELECIONADO */}

            <div className="aps-paciente">

              <span className="aps-avatar">
                {iniciais(paciente?.nome)}
              </span>

              <div>
                <small>Paciente</small>

                <strong>
                  {paciente?.nome || "Paciente"}
                </strong>

                <span>
                  Acompanhamento psicológico
                </span>
              </div>

              {autorizado && (
                <span className="aps-status-ativo">
                  Vínculo ativo
                </span>
              )}

            </div>

            <form onSubmit={enviar}>

              {/* DATA */}

              <div className="aps-secao">

                <label
                  className="aps-label"
                  htmlFor="aps-data"
                >
                  <Icone
                    nome="calendario"
                    tamanho={18}
                  />

                  Selecione a data
                </label>

                <input
                  id="aps-data"
                  className="aps-input-data"
                  type="date"
                  min={hoje}
                  max={dataLimite}
                  value={data}
                  required
                  disabled={
                    enviando ||
                    !autorizado
                  }
                  onChange={evento => {
                    setConsulta(null);
                    setHora("");
                    setErroEnvio("");
                    setData(evento.target.value);
                  }}
                />

              </div>

              {/* HORÁRIOS */}

              <section
                className="aps-secao"
                aria-label="Horários disponíveis"
              >

                <div className="aps-secao-topo">

                  <strong className="aps-label">
                    <Icone
                      nome="relogio"
                      tamanho={18}
                    />

                    Horários disponíveis
                  </strong>

                  <button
                    type="button"
                    className="aps-atualizar"
                    title="Atualizar horários"
                    aria-label="Atualizar horários"
                    disabled={
                      carregando ||
                      enviando ||
                      !autorizado
                    }
                    onClick={() =>
                      setAtualizacao(
                        valor => valor + 1
                      )
                    }
                  >
                    <Icone
                      nome="atualizar"
                      tamanho={17}
                    />
                  </button>

                </div>

                {carregando ? (

                  <div
                    className="aps-estado"
                    role="status"
                  >
                    Consultando disponibilidade...
                  </div>

                ) : erroHorarios ? (

                  <div
                    className="aps-erro"
                    role="alert"
                  >
                    {erroHorarios}
                  </div>

                ) : !consultaAtual?.configurado ? (

                  <div className="aps-estado">
                    Configure seus horários
                    na seção Minha Agenda antes
                    de propor uma sessão.
                  </div>

                ) : !consultaAtual.horarios.length ? (

                  <div className="aps-estado">
                    Nenhum horário disponível
                    nesta data. Escolha outro dia.
                  </div>

                ) : (

                  <div className="aps-horarios">

                    {consultaAtual.horarios.map(
                      slot => (

                        <button
                          type="button"
                          key={slot.hora}
                          className={`aps-horario ${
                            hora === slot.hora
                              ? "selecionado"
                              : ""
                          }`}
                          aria-pressed={
                            hora === slot.hora
                          }
                          disabled={enviando}
                          onClick={() => {
                            setHora(slot.hora);
                            setErroEnvio("");
                          }}
                        >
                          {slot.hora}
                        </button>

                      )
                    )}

                  </div>

                )}

              </section>

              {/* MODALIDADE E DURAÇÃO */}

              <div className="aps-indicadores">

                <div>
                  <Icone nome="video" />

                  <span>
                    <small>Modalidade</small>
                    <strong>Online</strong>
                  </span>
                </div>

                <div>
                  <Icone nome="relogio" />

                  <span>
                    <small>Duração</small>

                    <strong>
                      {consultaAtual?.duracao
                        ? `${consultaAtual.duracao} minutos`
                        : "—"}
                    </strong>
                  </span>
                </div>

              </div>

              {/* RESUMO DA PROPOSTA */}

              {slotSelecionado && (

                <div className="aps-resumo">

                  <small>
                    Sua proposta de atendimento
                  </small>

                  <strong>
                    {formatarData(data)}
                  </strong>

                  <span>
                    {hora} ·{" "}
                    {consultaAtual.duracao} minutos
                  </span>

                </div>

              )}

              {/* AVISO */}

              <div className="aps-aviso">

                <Icone nome="info" />

                <p>
                  A sessão somente será confirmada
                  após o aceite do paciente e uma
                  nova validação da disponibilidade
                  pelo sistema.
                </p>

              </div>

              {erroEnvio && (

                <div
                  className="aps-erro"
                  role="alert"
                >
                  {erroEnvio}
                </div>

              )}

              {/* AÇÕES */}

              <footer className="aps-acoes">

                <button
                  type="button"
                  className="aps-btn aps-btn-secundario"
                  disabled={enviando}
                  onClick={fechar}
                >
                  Voltar
                </button>

                <button
                  type="submit"
                  className="aps-btn aps-btn-primario"
                  disabled={!podeEnviar}
                >

                  <Icone
                    nome="enviar"
                    tamanho={18}
                  />

                  {enviando
                    ? "Enviando..."
                    : "Enviar proposta"}

                </button>

              </footer>

            </form>

          </>

        )}

      </div>
    </dialog>
  );
}