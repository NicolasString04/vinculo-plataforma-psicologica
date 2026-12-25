import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { auth } from "../../firebase";

import {
  cancelarAgendamento,
  escutarAgendamentosPsicologo,
  mensagemErroAgendamento,
  permissoesAgendamento,
  origemSolicitacao,
} from "../../services/agendamentosFirebase";

import {
  carregarBloqueios,
  salvarBloqueios,
  LIMITE_LEMBRETE,
} from "../../services/bloqueiosAgendaFirebase";

import BotaoEntrarSessao
  from "../atendimento/BotaoEntrarSessao";

import "./AgendaPsicologo.css";

// =====================================================
// ELORA — AGENDA DO PSICÓLOGO
// BETA 0.3 — AGENDAMENTO BILATERAL
// =====================================================

const FUSO = "America/Sao_Paulo";

const STATUS = {
  solicitado: "Aguardando resposta",
  confirmado: "Confirmado",
  recusado: "Recusado",
  cancelado: "Cancelado",
  concluido: "Concluído",
};

// =====================================================
// DATAS
// =====================================================

function dataHoje() {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const resultado = Object.fromEntries(
    partes.map(item => [item.type, item.value])
  );

  return `${resultado.year}-${resultado.month}-${resultado.day}`;
}

function lerData(iso) {
  const [ano, mes, dia] = iso.split("-").map(Number);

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

function statusAtendimento(item, agora) {
  if (item.status === "solicitado") {
    const permissoes = permissoesAgendamento(
      item,
      item.psicologoUid,
      agora
    );

    if (permissoes.expirado) {
      return "Solicitação expirada";
    }

    if (origemSolicitacao(item) === "psicologo") {
      return "Aguardando confirmação do paciente";
    }

    return "Aguardando sua confirmação";
  }

  return STATUS[item.status] || item.status;
}

// =====================================================
// ÍCONES
// =====================================================

function Icone({ nome, tamanho = 20 }) {
  const desenhos = {
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),

    left: (
      <path d="m15 18-6-6 6-6" />
    ),

    lock: (
      <>
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </>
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
        <rect x="2" y="6" width="15" height="12" rx="2" />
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

    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v6M12 7h.01" />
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

export default function AgendaPsicologo({
  atendimentos = [],
  nomesPacientes = {},
  propostasEnviadas,
  aoAceitar,
  aoRecusar,
  emAcao = null,
  carregando = false,
}) {
  const hoje = dataHoje();
  const uid = auth.currentUser?.uid;

  const [agora, setAgora] = useState(Date.now());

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

  const [mesExibido, setMesExibido] = useState(() => {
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

  const [mensagem, setMensagem] = useState("");

  const [
    propostasLocais,
    setPropostasLocais,
  ] = useState([]);

  const [
    erroPropostas,
    setErroPropostas,
  ] = useState("");

  const cancelandoRef = useRef(false);

  // ===================================================
  // BLOQUEIO DE DIAS
  // ===================================================

  const [bloqueios, setBloqueios] = useState({});
  const [modoBloqueio, setModoBloqueio] = useState(false);
  const [diasMarcados, setDiasMarcados] = useState([]);
  const [lembreteBloqueio, setLembreteBloqueio] = useState("");
  const [salvandoBloqueio, setSalvandoBloqueio] = useState(false);
  const [erroBloqueio, setErroBloqueio] = useState("");
  const [avisoBloqueio, setAvisoBloqueio] = useState("");

  useEffect(() => {
    if (!uid) return undefined;

    let vivo = true;

    carregarBloqueios(uid)
      .then(dias => {
        if (vivo) setBloqueios(dias);
      })
      .catch(() => {
        if (vivo) {
          setErroBloqueio(
            "Não foi possível carregar os dias bloqueados."
          );
        }
      });

    return () => {
      vivo = false;
    };
  }, [uid]);

  function alternarModoBloqueio() {
    setModoBloqueio(atual => !atual);
    setDiasMarcados([]);
    setLembreteBloqueio("");
    setErroBloqueio("");
    setAvisoBloqueio("");
  }

  function marcarDia(iso) {
    setAvisoBloqueio("");

    setDiasMarcados(atuais =>
      atuais.includes(iso)
        ? atuais.filter(d => d !== iso)
        : [...atuais, iso].sort()
    );
  }

  async function gravarBloqueios(novos, mensagemOk) {
    setSalvandoBloqueio(true);
    setErroBloqueio("");

    try {
      const salvo = await salvarBloqueios(uid, novos);

      setBloqueios(salvo);
      setDiasMarcados([]);
      setLembreteBloqueio("");
      setAvisoBloqueio(mensagemOk);
      setModoBloqueio(false);

    } catch {
      setErroBloqueio(
        "Não foi possível salvar o bloqueio. Verifique sua conexão e se as regras do Firestore foram publicadas."
      );

    } finally {
      setSalvandoBloqueio(false);
    }
  }

  function confirmarBloqueio(comLembrete) {
    if (!diasMarcados.length || salvandoBloqueio) return;

    const novos = { ...bloqueios };
    const texto = comLembrete
      ? lembreteBloqueio.trim()
      : "";

    for (const dia of diasMarcados) {
      novos[dia] = { lembrete: texto };
    }

    gravarBloqueios(
      novos,
      diasMarcados.length === 1
        ? "Dia bloqueado."
        : `${diasMarcados.length} dias bloqueados.`
    );
  }

  function desbloquearMarcados() {
    if (!diasMarcados.length || salvandoBloqueio) return;

    const novos = { ...bloqueios };

    for (const dia of diasMarcados) {
      delete novos[dia];
    }

    gravarBloqueios(novos, "Dia(s) desbloqueado(s).");
  }

  // ===================================================
  // ATUALIZAR RELÓGIO
  // ===================================================

  useEffect(() => {
    const timer = setInterval(
      () => setAgora(Date.now()),
      5000
    );

    return () => clearInterval(timer);
  }, []);

  // ===================================================
  // PROPOSTAS ENVIADAS
  //
  // Compatibilidade com a PsicologoHome atual,
  // que mantém as propostas em uma lista separada.
  //
  // Quando a Home fornecer propostasEnviadas,
  // não será necessária uma segunda escuta.
  // ===================================================

  const propostasFornecidas =
    Array.isArray(propostasEnviadas);

  useEffect(() => {
    setPropostasLocais([]);
    setErroPropostas("");

    if (!uid || propostasFornecidas) {
      return;
    }

    let vivo = true;
    let cancelarEscuta;

    try {
      cancelarEscuta = escutarAgendamentosPsicologo(
        lista => {
          if (
            !vivo ||
            auth.currentUser?.uid !== uid
          ) {
            return;
          }

          setPropostasLocais(
            lista.filter(
              item =>
                item.psicologoUid === uid &&
                item.status === "solicitado" &&
                origemSolicitacao(item) === "psicologo"
            )
          );

          setErroPropostas("");
        },

        erro => {
          if (!vivo) return;

          setPropostasLocais([]);

          setErroPropostas(
            mensagemErroAgendamento(erro)
          );
        }
      );

    } catch (erro) {
      setErroPropostas(
        mensagemErroAgendamento(erro)
      );
    }

    return () => {
      vivo = false;
      cancelarEscuta?.();
    };

  }, [uid, propostasFornecidas]);

  // ===================================================
  // UNIFICAR AGENDA E PROPOSTAS
  //
  // Sem duplicar agendamentos.
  // ===================================================

  const agendaCompleta = useMemo(() => {
    if (!uid) return [];

    const registros = new Map();

    for (const item of atendimentos) {
      if (item.psicologoUid === uid) {
        registros.set(item.id, item);
      }
    }

    const propostas = propostasFornecidas
      ? propostasEnviadas
      : propostasLocais;

    for (const item of propostas) {
      if (
        item.psicologoUid !== uid ||
        item.status !== "solicitado" ||
        origemSolicitacao(item) !== "psicologo"
      ) {
        continue;
      }

      if (!registros.has(item.id)) {
        registros.set(item.id, item);
      }
    }

    return [...registros.values()];

  }, [
    atendimentos,
    propostasEnviadas,
    propostasLocais,
    propostasFornecidas,
    uid,
  ]);

  // ===================================================
  // SEMANA ATUAL
  // ===================================================

  const diasSemana = useMemo(() => {
    const inicio = inicioSemana(diaSelecionado);

    return Array.from(
      { length: 7 },
      (_, i) => moverDias(inicio, i)
    );

  }, [diaSelecionado]);

  // ===================================================
  // ATENDIMENTOS DO DIA
  // ===================================================

  const atendimentosDia = useMemo(() => {
    return agendaCompleta
      .filter(
        item => item.data === diaSelecionado
      )
      .sort(
        (a, b) =>
          String(a.hora).localeCompare(String(b.hora))
      );

  }, [agendaCompleta, diaSelecionado]);

  const atendimentoSelecionado =
    atendimentosDia.find(
      item => item.id === atendimentoId
    ) ||
    atendimentosDia[0] ||
    null;

  const permissoes = permissoesAgendamento(
    atendimentoSelecionado,
    uid,
    agora
  );

  const propostaEnviada =
    atendimentoSelecionado?.status === "solicitado" &&
    origemSolicitacao(atendimentoSelecionado) === "psicologo";

  // ===================================================
  // CONTADORES DO CALENDÁRIO
  // ===================================================

  const quantidadePorDia = useMemo(() => {
    const quantidades = {};

    for (const item of agendaCompleta) {
      if (
        ["cancelado", "recusado"].includes(item.status)
      ) {
        continue;
      }

      quantidades[item.data] =
        (quantidades[item.data] || 0) + 1;
    }

    return quantidades;

  }, [agendaCompleta]);

  // ===================================================
  // CALENDÁRIO MENSAL
  // ===================================================

  const celulasMes = useMemo(() => {
    const ano = mesExibido.getFullYear();
    const mes = mesExibido.getMonth();

    const inicio =
      (new Date(ano, mes, 1).getDay() + 6) % 7;

    const ultimoDia =
      new Date(ano, mes + 1, 0).getDate();

    return [
      ...Array(inicio).fill(null),

      ...Array.from(
        { length: ultimoDia },
        (_, i) =>
          dataISO(new Date(ano, mes, i + 1))
      ),
    ];

  }, [mesExibido]);

  // ===================================================
  // HISTÓRICO DO PACIENTE
  // ===================================================

  const historicoPaciente = useMemo(() => {
    if (!atendimentoSelecionado) return [];

    return agendaCompleta
      .filter(
        item =>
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
    agendaCompleta,
    atendimentoSelecionado,
  ]);

  // ===================================================
  // NAVEGAÇÃO DO CALENDÁRIO
  // ===================================================

  function selecionarDia(iso) {
    setDiaSelecionado(iso);
    setAtendimentoId(null);
    setMensagem("");
  }

  function alterarMes(deslocamento) {
    setMesExibido(mes =>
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

  // ===================================================
  // CANCELAMENTO REAL
  // ===================================================

  async function cancelar(item) {
    if (
      cancelandoRef.current ||
      emAcao ||
      !uid ||
      auth.currentUser?.uid !== uid ||
      item.psicologoUid !== uid
    ) {
      return;
    }

    const acesso = permissoesAgendamento(
      item,
      uid,
      Date.now()
    );

    if (!acesso.podeCancelar) {
      setMensagem(
        "Este atendimento não pode mais ser cancelado."
      );

      return;
    }

    if (
      !window.confirm(
        "Cancelar este agendamento para os dois participantes?"
      )
    ) {
      return;
    }

    cancelandoRef.current = true;

    setCancelandoId(item.id);
    setMensagem("");

    try {
      await cancelarAgendamento(item.id);

      if (auth.currentUser?.uid === uid) {
        setMensagem(
          "Agendamento cancelado. O paciente verá o status atualizado."
        );
      }

    } catch (erro) {
      if (auth.currentUser?.uid === uid) {
        setMensagem(
          mensagemErroAgendamento(erro)
        );
      }

    } finally {
      cancelandoRef.current = false;
      setCancelandoId(null);
    }
  }

  function nomePaciente(item) {
    return (
      nomesPacientes[item.pacienteUid] ||
      item.nome ||
      "Paciente da Elora"
    );
  }

  // ===================================================
  // INTERFACE
  // ===================================================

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
            Agendamentos e propostas sincronizados
            com o Firebase em tempo real.
          </small>

        </div>

        <button
          className="ag-botao-primario"
          type="button"
          onClick={abrirCalendario}
        >
          <Icone nome="calendar" tamanho={18} />
          Calendário completo
        </button>

      </div>

      {carregando && (
        <p className="ag-feedback" role="status">
          Carregando agendamentos...
        </p>
      )}

      {erroPropostas && (
        <p className="ag-feedback" role="alert">
          Não foi possível consultar as propostas:
          {" "}{erroPropostas}
        </p>
      )}

      {/* CALENDÁRIO COMPLETO */}

      {calendarioAberto ? (

        <section className="ag-calendario-pagina">

          <div className="ag-calendario-topo">

            <button
              type="button"
              className="ag-voltar"
              onClick={() => setCalendarioAberto(false)}
            >
              <Icone nome="left" />
              Voltar à agenda
            </button>

            <div>

              <h2>Calendário completo</h2>

              <p>
                Selecione um dia para consultar
                seus atendimentos e propostas.
              </p>

            </div>

          </div>

          <div className="ag-bloqueio-barra">

            <button
              type="button"
              className={`ag-bloqueio-botao ${
                modoBloqueio ? "ativo" : ""
              }`}
              aria-pressed={modoBloqueio}
              onClick={alternarModoBloqueio}
            >
              <Icone nome="lock" tamanho={17} />

              {modoBloqueio ? "Cancelar bloqueio" : "Bloquear"}
            </button>

            {modoBloqueio && (
              <span className="ag-bloqueio-dica">
                {diasMarcados.length
                  ? `${diasMarcados.length} dia(s) selecionado(s)`
                  : "Selecione no calendário os dias que deseja bloquear."}
              </span>
            )}

            {avisoBloqueio && (
              <span
                className="ag-bloqueio-ok"
                role="status"
              >
                {avisoBloqueio}
              </span>
            )}

            {erroBloqueio && (
              <span
                className="ag-bloqueio-erro"
                role="alert"
              >
                {erroBloqueio}
              </span>
            )}

          </div>

          <div className="ag-calendario-controles">

            <button
              type="button"
              onClick={() => alterarMes(-1)}
              aria-label="Mês anterior"
            >
              <Icone nome="left" />
            </button>

            <h3>
              {new Intl.DateTimeFormat("pt-BR", {
                month: "long",
                year: "numeric",
              }).format(mesExibido)}
            </h3>

            <button
              type="button"
              onClick={() => alterarMes(1)}
              aria-label="Próximo mês"
            >
              <Icone nome="right" />
            </button>

          </div>

          <div className="ag-mes-grade">

            {[
              "Seg", "Ter", "Qua", "Qui",
              "Sex", "Sáb", "Dom",
            ].map(dia => (
              <div
                className="ag-dia-cabecalho"
                key={dia}
              >
                {dia}
              </div>
            ))}

            {celulasMes.map((iso, indice) =>
              iso ? (

                <button
                  type="button"
                  key={iso}
                  className={[
                    "ag-dia-mes",
                    iso === hoje ? "hoje" : "",
                    !modoBloqueio && iso === diaSelecionado
                      ? "selecionado"
                      : "",
                    quantidadePorDia[iso]
                      ? "com-atendimento"
                      : "",
                    bloqueios[iso] ? "bloqueado" : "",
                    diasMarcados.includes(iso)
                      ? "marcado"
                      : "",
                  ].join(" ")}
                  disabled={modoBloqueio && iso < hoje}
                  aria-pressed={
                    modoBloqueio
                      ? diasMarcados.includes(iso)
                      : undefined
                  }
                  onClick={() => {
                    if (modoBloqueio) {
                      marcarDia(iso);
                      return;
                    }

                    selecionarDia(iso);
                    setCalendarioAberto(false);
                  }}
                >

                  <strong>
                    {lerData(iso).getDate()}
                  </strong>

                  {quantidadePorDia[iso] ? (

                    <span className="ag-marcador-mes">
                      {quantidadePorDia[iso]}
                      {" "}atendimento(s)
                    </span>

                  ) : bloqueios[iso] ? null : (

                    <span className="ag-sem-marcador">
                      —
                    </span>

                  )}

                  {bloqueios[iso] && (
                    <span
                      className="ag-marcador-bloqueio"
                      title={bloqueios[iso].lembrete || "Dia bloqueado"}
                    >
                      <Icone nome="lock" tamanho={12} />

                      {bloqueios[iso].lembrete || "Bloqueado"}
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

          {modoBloqueio && diasMarcados.length > 0 && (

            <div
              className="ag-bloqueio-painel"
              role="group"
              aria-label="Confirmar bloqueio"
            >

              {diasMarcados.some(d => !bloqueios[d]) && (
                <>
                  <p className="ag-bloqueio-aviso">
                    <Icone nome="lock" tamanho={16} />

                    Os dias selecionados ficarão indisponíveis
                    para novos agendamentos.
                    Atendimentos já marcados não serão cancelados
                    {diasMarcados.some(
                      d => quantidadePorDia[d]
                    )
                      ? ` (há ${diasMarcados.reduce(
                          (total, d) =>
                            total + (quantidadePorDia[d] || 0),
                          0
                        )} atendimento(s)/proposta(s) nos dias escolhidos).`
                      : "."}
                  </p>

                  <label
                    className="ag-bloqueio-rotulo"
                    htmlFor="ag-lembrete-bloqueio"
                  >
                    Quer adicionar um lembrete para o bloqueio?
                  </label>

                  <input
                    id="ag-lembrete-bloqueio"
                    type="text"
                    className="ag-bloqueio-campo"
                    placeholder="Viagem final de ano"
                    maxLength={LIMITE_LEMBRETE}
                    value={lembreteBloqueio}
                    disabled={salvandoBloqueio}
                    onChange={evento =>
                      setLembreteBloqueio(evento.target.value)
                    }
                  />
                </>
              )}

              <div className="ag-bloqueio-acoes">

                {diasMarcados.some(d => !bloqueios[d]) && (
                  <>
                    <button
                      type="button"
                      className="ag-bloqueio-secundario"
                      disabled={salvandoBloqueio}
                      onClick={() => confirmarBloqueio(false)}
                    >
                      Não
                    </button>

                    <button
                      type="button"
                      className="ag-bloqueio-principal"
                      disabled={salvandoBloqueio}
                      onClick={() => confirmarBloqueio(true)}
                    >
                      {salvandoBloqueio
                        ? "Salvando..."
                        : "Confirmar"}
                    </button>
                  </>
                )}

                {diasMarcados.some(d => bloqueios[d]) && (
                  <button
                    type="button"
                    className="ag-bloqueio-secundario"
                    disabled={salvandoBloqueio}
                    onClick={desbloquearMarcados}
                  >
                    Desbloquear dia(s) selecionado(s)
                  </button>
                )}

              </div>

            </div>

          )}

          <div className="ag-legenda">
            <span>
              <i className="ag-legenda-ponto" />
              Dias com atendimentos ou propostas
            </span>

            <span>
              <i className="ag-legenda-ponto bloqueado" />
              Dias bloqueados
            </span>
          </div>

        </section>

      ) : (

        <>

          {/* AGENDA SEMANAL */}

          <section className="ag-semana">

            <button
              type="button"
              className="ag-seta"
              onClick={() =>
                selecionarDia(
                  moverDias(diaSelecionado, -7)
                )
              }
              aria-label="Semana anterior"
            >
              <Icone nome="left" />
            </button>

            <div className="ag-semana-dias">

              {diasSemana.map(iso => (

                <button
                  type="button"
                  key={iso}
                  className={`ag-dia-semana ${
                    iso === diaSelecionado
                      ? "selecionado"
                      : ""
                  }`}
                  onClick={() => selecionarDia(iso)}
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
                  moverDias(diaSelecionado, 7)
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

              <Icone nome="calendar" tamanho={27} />

              <span>Calendário completo</span>

            </button>

          </section>

          {/* LISTA E DETALHES */}

          <div className="ag-paineis">

            <section className="ag-card ag-lista">

              <div className="ag-card-cabecalho">

                <div>

                  <h2>

                    <Icone nome="calendar" tamanho={25} />

                    {diaSelecionado === hoje
                      ? "Agenda de Hoje"
                      : "Agenda do Dia"}

                  </h2>

                  <p>
                    {dataPorExtenso(diaSelecionado)}
                  </p>

                </div>

                <span className="ag-contagem">
                  {atendimentosDia.length}
                  {" "}atendimento(s)
                </span>

              </div>

              {!atendimentosDia.length ? (

                <div className="ag-estado-vazio">

                  <Icone nome="calendar" tamanho={35} />

                  <strong>Dia sem agendamentos</strong>

                  <p>
                    Escolha outra data ou aguarde
                    solicitações dos pacientes.
                  </p>

                </div>

              ) : (

                <div className="ag-lista-itens">

                  {atendimentosDia.map(item => (

                    <button
                      key={item.id}
                      type="button"
                      className={[
                        "ag-atendimento",
                        atendimentoSelecionado?.id === item.id
                          ? "ativo"
                          : "",
                        item.status === "cancelado"
                          ? "cancelado"
                          : "",
                      ].join(" ")}
                      onClick={() => {
                        setAtendimentoId(item.id);
                        setMensagem("");
                      }}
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
                              item.modalidade === "online"
                                ? "video"
                                : "pin"
                            }
                            tamanho={15}
                          />

                          {item.modalidade === "online"
                            ? "Online"
                            : "Presencial"}

                          {" · "}
                          {item.duracao} min

                        </small>

                        {item.tipoAtendimento === "espontaneo" && (
                          <small>Plantão Psicológico</small>
                        )}

                        {item.acompanhamentoId && (
                          <small>Acompanhamento psicológico</small>
                        )}

                        <span
                          className={
                            item.status === "cancelado"
                              ? "ag-status-cancelado"
                              : ""
                          }
                        >
                          {statusAtendimento(item, agora)}
                        </span>

                      </div>

                      {atendimentoSelecionado?.id === item.id && (
                        <Icone nome="right" />
                      )}

                    </button>

                  ))}

                </div>

              )}

            </section>

            {/* DETALHES */}

            <section className="ag-card ag-detalhes">

              {!atendimentoSelecionado ? (

                <div className="ag-estado-vazio">

                  <Icone nome="user" tamanho={35} />

                  <strong>
                    Selecione um atendimento
                  </strong>

                  <p>
                    As informações da sessão aparecerão aqui.
                  </p>

                </div>

              ) : (

                <>

                  <div className="ag-paciente-cabecalho">

                    <span className="ag-avatar">

                      {nomePaciente(atendimentoSelecionado)
                        .slice(0, 1)
                        .toUpperCase()}

                    </span>

                    <div className="ag-paciente-info">

                      <h2>
                        {nomePaciente(atendimentoSelecionado)}
                      </h2>

                      <small>
                        {atendimentoSelecionado.acompanhamentoId
                          ? "Sessão de acompanhamento"
                          : "Paciente vinculado à solicitação"}
                      </small>

                    </div>

                  </div>

                  <div className="ag-divisor" />

                  <div className="ag-detalhes-metricas">

                    <div>
                      <Icone nome="calendar" tamanho={23} />

                      <span>
                        Data
                        <strong>
                          {dataPorExtenso(
                            atendimentoSelecionado.data,
                            { dateStyle: "short" }
                          )}
                        </strong>
                      </span>
                    </div>

                    <div>
                      <Icone nome="clock" tamanho={23} />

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
                          atendimentoSelecionado.modalidade === "online"
                            ? "video"
                            : "pin"
                        }
                        tamanho={23}
                      />

                      <span>
                        Modalidade
                        <strong>
                          {atendimentoSelecionado.modalidade === "online"
                            ? "Online"
                            : "Presencial"}
                        </strong>
                      </span>
                    </div>

                    <div>
                      <Icone nome="clock" tamanho={23} />

                      <span>
                        Duração
                        <strong>
                          {atendimentoSelecionado.duracao}
                          {" "}minutos
                        </strong>
                      </span>
                    </div>

                  </div>

                  <div className="ag-divisor" />

                  <p className="ag-status-atendimento">

                    <strong>Status:</strong>{" "}

                    {statusAtendimento(
                      atendimentoSelecionado,
                      agora
                    )}

                  </p>

                  {origemSolicitacao(atendimentoSelecionado) && (

                    <p className="ag-status-atendimento">

                      <strong>Solicitado por:</strong>{" "}

                      {origemSolicitacao(atendimentoSelecionado) === "psicologo"
                        ? "Você"
                        : "Paciente"}

                    </p>

                  )}

                  {propostaEnviada && (

                    <div
                      className="ag-feedback"
                      role="status"
                      style={{
                        background: "#fff6e6",
                        color: "#93671f",
                        borderRadius: 10,
                        padding: 12,
                      }}
                    >

                      {permissoes.expirado
                        ? "O horário desta proposta já passou."
                        : "Esta proposta foi enviada por você. A sessão depende da confirmação do paciente."}

                    </div>

                  )}

                  {/* HISTÓRICO */}

                  {historicoPaciente.length > 0 && (

                    <div className="ag-bloco-expandido">

                      <strong>
                        <Icone nome="history" tamanho={16} />
                        {historicoPaciente.length >= 5
                          ? "Últimos 5 agendamentos do paciente"
                          : historicoPaciente.length === 1
                            ? "Último agendamento do paciente"
                            : `Últimos ${historicoPaciente.length} agendamentos do paciente`}
                      </strong>

                      <ul className="ag-historico-lista">

                        {historicoPaciente
                          .slice(0, 5)
                          .map(item => (

                            <li key={item.id}>

                              {dataPorExtenso(item.data, {
                                dateStyle: "short",
                              })}

                              {" · "}
                              {item.hora}
                              {" · "}
                              {statusAtendimento(item, agora)}

                            </li>

                          ))}

                      </ul>

                    </div>

                  )}

                  {mensagem && (
                    <p className="ag-feedback" role="status">
                      {mensagem}
                    </p>
                  )}

                  {/* AÇÕES DO ATENDIMENTO */}

                  <div className="ag-botoes-finais">

                    {permissoes.podeAceitar && (

                      <button
                        type="button"
                        className="ag-botao-primario"
                        disabled={
                          Boolean(emAcao) ||
                          Boolean(cancelandoId) ||
                          !aoAceitar
                        }
                        onClick={() =>
                          aoAceitar?.(atendimentoSelecionado.id)
                        }
                      >
                        <Icone nome="check" />
                        Aceitar solicitação
                      </button>

                    )}

                    {permissoes.podeRecusar && (

                      <button
                        type="button"
                        className="ag-botao-cancelar"
                        disabled={
                          Boolean(emAcao) ||
                          Boolean(cancelandoId) ||
                          !aoRecusar
                        }
                        onClick={() =>
                          aoRecusar?.(atendimentoSelecionado.id)
                        }
                      >
                        <Icone nome="x" />
                        Recusar
                      </button>

                    )}

                    {atendimentoSelecionado.status === "confirmado" &&
                      atendimentoSelecionado.modalidade === "online" && (

                        <BotaoEntrarSessao
                          agendamento={atendimentoSelecionado}
                          className="ag-botao-primario"
                        />

                      )}

                    {permissoes.podeCancelar &&
                      !permissoes.recebida && (

                        <button
                          type="button"
                          className="ag-botao-cancelar"
                          disabled={
                            Boolean(emAcao) ||
                            Boolean(cancelandoId)
                          }
                          onClick={() =>
                            cancelar(atendimentoSelecionado)
                          }
                        >

                          <Icone nome="x" />

                          {cancelandoId === atendimentoSelecionado.id
                            ? "Cancelando..."
                            : propostaEnviada
                              ? "Cancelar proposta"
                              : "Cancelar atendimento"}

                        </button>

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