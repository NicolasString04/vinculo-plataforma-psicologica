/**
 * ELORA — MEUS ATENDIMENTOS
 * Autor: Nicolas Stringari da Silva
 * BETA 0.1
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Link,
  useNavigate,
} from "react-router-dom";

import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { createPortal } from "react-dom";

import { auth, db } from "../../firebase";

import {
  escutarAgendamentosPaciente,
  cancelarAgendamento,
  mensagemErroAgendamento,
} from "../../services/agendamentosFirebase";

import {
  avaliarJanelaAtendimento,
  inicioAgendamentoEmMs,
} from "../../utils/janelaAtendimento";

import {
  LinhaDoTempoAgendamento,
} from "./AgendamentoPaciente";

import BotaoEntrarSessao from "../atendimento/BotaoEntrarSessao";
import AvaliacaoAtendimento from "../../components/AvaliacaoAtendimento";
import useAvaliacoesAtendimentos from "../../hooks/useAvaliacoesAtendimentos";

import "./MeusAtendimentos.css";
import useCatalogoBeta from "../../hooks/useCatalogoBeta";
import usePlantaoPaciente from "../../hooks/usePlantaoPaciente";
import PlantaoPaciente, { tituloPlantao } from "./PlantaoPaciente";

// =====================================================
// STATUS
// =====================================================

const ABAS = [
  { id: "todos", nome: "Todos", icone: "calendar" },
  { id: "solicitado", nome: "Solicitados", icone: "send" },
  { id: "confirmado", nome: "Confirmados", icone: "calendarCheck" },
  { id: "concluido", nome: "Concluídos", icone: "checkCircle" },
  { id: "cancelado", nome: "Cancelados", icone: "xCircle" },
];

const STATUS = {
  solicitado: {
    titulo: "Atendimento solicitado",
    detalhe: "Aguardando confirmação do(a) psicólogo(a).",
    icone: "send",
  },
  confirmado: {
    titulo: "Atendimento confirmado",
    detalhe: "Seu atendimento está confirmado.",
    icone: "calendarCheck",
  },
  concluido: {
    titulo: "Atendimento concluído",
    detalhe:
      "Atendimento finalizado. A sala não permite novos acessos.",
    icone: "checkCircle",
  },
  cancelado: {
    titulo: "Atendimento cancelado",
    detalhe: "Este atendimento foi cancelado.",
    icone: "xCircle",
  },
  recusado: {
    titulo: "Solicitação recusada",
    detalhe: "O profissional não confirmou esta solicitação.",
    icone: "xCircle",
  },
};

const STATUS_DESCONHECIDO = {
  titulo: "Atendimento indisponível",
  detalhe:
    "Não foi possível identificar a situação deste atendimento.",
  icone: "info",
};

// =====================================================
// ÍCONES
// =====================================================

function Icone({ nome, tamanho = 20 }) {
  const desenhos = {
    home: (
      <>
        <path d="m3 10 9-7 9 7" />
        <path d="M5 9v12h14V9M9 21v-7h6v7" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m16 16 5 5" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),
    calendarCheck: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M8 3v4M16 3v4M3 10h18m-12 5 3 3 5-5" />
      </>
    ),
    heart: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l7.8-7.5a5.5 5.5 0 0 0 0-7.8Z" />
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
    checkCircle: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m7 12 3 3 7-7" />
      </>
    ),
    xCircle: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m9 9 6 6m0-6-6 6" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    monitor: (
      <>
        <rect x="3" y="4" width="18" height="15" rx="2" />
        <path d="M8 22h8M12 19v3" />
      </>
    ),
    pin: (
      <>
        <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    send: (
      <>
        <path d="m22 2-7 20-4-9-9-4 20-7Z" />
        <path d="M22 2 11 13" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    x: <path d="M5 5l14 14M19 5 5 19" />,
    leaf: (
      <>
        <path d="M20 4C12 4 4 8 4 17c7 3 16-1 16-13Z" />
        <path d="M5 20c2-6 6-10 12-13" />
      </>
    ),
    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v6m0-10h.01" />
      </>
    ),
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    logout: (
      <>
        <path d="m10 17 5-5-5-5M15 12H3" />
        <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
      </>
    ),
    lock: (
      <>
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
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

// =====================================================
// UTILITÁRIOS
// =====================================================

function iniciais(nome = "") {
  return (
    String(nome)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((parte) => parte[0] || "")
      .join("")
      .toUpperCase() || "EL"
  );
}

function formatarData(dataISO) {
  const invalida = {
    dia: "--",
    mes: "---",
    semana: "---",
    completa: "Data não informada",
  };

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataISO || "")) {
    return invalida;
  }

  const data = new Date(`${dataISO}T12:00:00-03:00`);

  if (!Number.isFinite(data.getTime())) {
    return invalida;
  }

  const configuracao = {
    timeZone: "America/Sao_Paulo",
  };

  return {
    dia: new Intl.DateTimeFormat("pt-BR", {
      ...configuracao,
      day: "2-digit",
    }).format(data),

    mes: new Intl.DateTimeFormat("pt-BR", {
      ...configuracao,
      month: "short",
    }).format(data).replace(".", ""),

    semana: new Intl.DateTimeFormat("pt-BR", {
      ...configuracao,
      weekday: "short",
    }).format(data).replace(".", ""),

    completa: new Intl.DateTimeFormat("pt-BR", {
      ...configuracao,
      dateStyle: "full",
    }).format(data),
  };
}

function podeCancelarAtendimento(
  atendimento,
  agora = Date.now()
) {
  if (
    !atendimento ||
    !["solicitado", "confirmado"].includes(
      atendimento.status
    )
  ) {
    return false;
  }

  const inicio = inicioAgendamentoEmMs(atendimento);

  return Number.isFinite(inicio) && agora < inicio;
}

// =====================================================
// STATUS DE EXIBIÇÃO
// =====================================================

function obterStatusAtendimento(atendimento, agora) {
  const status =
    STATUS[atendimento?.status] ||
    STATUS_DESCONHECIDO;

  if (
    atendimento?.status !== "confirmado"
  ) {
    return status;
  }

  const inicio = inicioAgendamentoEmMs(atendimento);
  const duracao = Number(atendimento.duracao);

  if (
    Number.isFinite(inicio) &&
    Number.isFinite(duracao) &&
    duracao > 0 &&
    agora >= inicio + duracao * 60_000
  ) {
    return {
      titulo: "Horário encerrado",
      detalhe:
        "O período agendado terminou. Aguardando a finalização pelo profissional.",
      icone: "clock",
    };
  }

  if (atendimento.modalidade !== "online") {
    return status;
  }

  const janela = avaliarJanelaAtendimento(
    atendimento,
    agora
  );

  if (janela.liberado) {
    return {
      titulo:
        agora < inicio
          ? "Sala disponível"
          : "Horário de atendimento",

      detalhe:
        agora < inicio
          ? "Você já pode acessar a sala e aguardar o profissional."
          : "A sala está disponível durante o período agendado.",

      icone: "monitor",
    };
  }

  return status;
}

// =====================================================
// ORDENAÇÃO
// =====================================================

function ordenarAtendimentos(lista, agora) {
  const prioridade = (item) => {
    const inicio = inicioAgendamentoEmMs(item);

    const termino =
      inicio + Number(item.duracao || 50) * 60_000;

    if (item.status === "confirmado") {
      if (
        Number.isFinite(inicio) &&
        agora >= inicio - 10 * 60_000 &&
        agora < termino
      ) {
        return 0;
      }

      if (Number.isFinite(inicio) && inicio > agora) {
        return 1;
      }

      return 3;
    }

    if (item.status === "solicitado") return 2;
    if (item.status === "concluido") return 4;

    if (["cancelado", "recusado"].includes(item.status)) {
      return 5;
    }

    return 6;
  };

  return [...lista].sort((a, b) => {
    const grupoA = prioridade(a);
    const grupoB = prioridade(b);

    if (grupoA !== grupoB) {
      return grupoA - grupoB;
    }

    const dataA = `${a.data || ""}T${a.hora || ""}`;
    const dataB = `${b.data || ""}T${b.hora || ""}`;

    if (grupoA >= 3) {
      return dataB.localeCompare(dataA);
    }

    return dataA.localeCompare(dataB);
  });
}

// =====================================================
// CARTÃO DO ATENDIMENTO
// =====================================================

function CartaoAtendimento({
  atendimento,
  agora,
  onDetalhes,
  onCancelar,
  cancelando = false,
  operacaoPendente = false,
  estadoAvaliacao,
  onAvaliar,
}) {
  const status = obterStatusAtendimento(
    atendimento,
    agora
  );

  const data = formatarData(atendimento.data);
  const concluido = atendimento.status === "concluido";

  const podeCancelar =
    podeCancelarAtendimento(atendimento, agora);

  const mostrarBotaoSala =
    atendimento.status === "confirmado" &&
    atendimento.modalidade === "online";

  const fotoValida =
    typeof atendimento.fotoURL === "string" &&
    (
      atendimento.fotoURL.startsWith("https://") ||
      (
        atendimento.fotoURL.startsWith("/") &&
        !atendimento.fotoURL.startsWith("//")
      )
    );

  return (
    <article className={`ma-atendimento ma-status-${atendimento.status}`}>
      <span className="ma-linha-ponto" aria-hidden="true" />

      <div className="ma-data-card">
        <span>{data.semana}</span>
        <strong>{data.dia}</strong>
        <span>{data.mes}</span>
      </div>

      <div className="ma-atendimento-profissional">
        <span className="ma-status-chip">
          <Icone nome={status.icone} tamanho={15} />
          {status.titulo}
        </span>

        <div className="ma-profissional-cabecalho">
          <div className="ma-profissional-avatar">
            {fotoValida ? (
              <img
                src={atendimento.fotoURL}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              iniciais(atendimento.psicologo)
            )}
          </div>

          <div>
            <h3>{atendimento.psicologo}</h3>
            <p>Psicólogo(a) · {atendimento.crp}</p>
          </div>
        </div>

        <div className="ma-atendimento-metadados">
          <span>
            <Icone nome="clock" tamanho={16} />
            {atendimento.hora || "—"}
          </span>

          <span>
            <Icone
              nome={
                atendimento.modalidade === "online"
                  ? "monitor"
                  : "pin"
              }
              tamanho={16}
            />

            {atendimento.modalidade === "online"
              ? "Online"
              : "Presencial"}
          </span>
          {atendimento.tipoAtendimento === "espontaneo" && <span>Plantão Psicológico</span>}
        </div>
      </div>

      <div className="ma-status-descricao">
        <Icone nome={status.icone} tamanho={20} />
        <span>{status.detalhe}</span>
      </div>

      <div className="ma-atendimento-acoes">
        <button
          type="button"
          className="ma-botao ma-botao-contorno"
          onClick={() => onDetalhes(atendimento.id)}
        >
          <Icone nome="eye" tamanho={17} />
          Ver detalhes
        </button>

        {mostrarBotaoSala && (
          <BotaoEntrarSessao
            agendamento={atendimento}
            className="ma-botao ma-botao-roxo"
          />
        )}

        {concluido && atendimento.modalidade === "online" && (
          <button
            type="button"
            className="ma-botao ma-botao-contorno"
            disabled
            title="Atendimentos concluídos não podem ser reabertos."
          >
            <Icone nome="lock" tamanho={16} />
            Sala encerrada
          </button>
        )}

        {/* AVALIAÇÃO DO PACIENTE */}

        {concluido && onAvaliar && (
          <button
            type="button"
            className="ma-botao ma-botao-roxo"
            disabled={estadoAvaliacao === "enviado"}
            onClick={() => onAvaliar(atendimento.id)}
          >
            <Icone
              nome={
                estadoAvaliacao === "enviado"
                  ? "checkCircle"
                  : "heart"
              }
              tamanho={17}
            />

            {estadoAvaliacao === "enviado"
              ? "Avaliação enviada"
              : estadoAvaliacao === "pendente"
                ? "Avaliar atendimento"
                : "Consultar avaliação"}
          </button>
        )}

        {(podeCancelar || cancelando) && (
          <button
            type="button"
            className="ma-botao ma-botao-secundario"
            disabled={
              !onCancelar ||
              cancelando ||
              operacaoPendente
            }
            onClick={() => onCancelar(atendimento)}
            title="Cancelar este atendimento"
          >
            <Icone nome="x" tamanho={16} />

            {cancelando
              ? "Cancelando..."
              : "Cancelar atendimento"}
          </button>
        )}
      </div>
    </article>
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function MeusAtendimentos() {
  const navigate = useNavigate();

  const [perfil, setPerfil] = useState(null);
  const plantao = usePlantaoPaciente(perfil?.uid);
  const [estadoPlantaoAberto, setEstadoPlantaoAberto] = useState(false);
  const { profissionais, erroProfissionais } = useCatalogoBeta(perfil?.uid);
  const [carregando, setCarregando] = useState(true);

  const [carregandoAgendamentos, setCarregandoAgendamentos] =
    useState(true);

  const [erro, setErro] = useState("");
  const [agora, setAgora] = useState(Date.now());

  const [aba, setAba] = useState("todos");
  const [detalheId, setDetalheId] = useState(null);
  const [menuAberto, setMenuAberto] = useState(false);
  const [contaAberta, setContaAberta] = useState(false);

  const [agendamentosReais, setAgendamentosReais] =
    useState([]);

  const [erroAgendamentos, setErroAgendamentos] =
    useState("");

  const [cancelandoId, setCancelandoId] = useState(null);
  const [aviso, setAviso] = useState("");
  const [avaliacaoId, setAvaliacaoId] = useState(null);

  const cancelandoRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(
      () => setAgora(Date.now()),
      5000
    );

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  // ===================================================
  // AUTENTICAÇÃO
  // ===================================================

  useEffect(() => {
    let ativo = true;
    let versao = 0;

    const cancelar = onAuthStateChanged(
      auth,

      async (conta) => {
        const atual = ++versao;

        if (!ativo) return;

        setPerfil(null);
        setEstadoPlantaoAberto(false);
        setAgendamentosReais([]);
        setCarregandoAgendamentos(true);
        setCarregando(true);
        setErro("");
        setAviso("");
        setErroAgendamentos("");
        setDetalheId(null);
        setAvaliacaoId(null);

        if (!conta) {
          navigate("/login", { replace: true });
          return;
        }

        try {
          if (!conta.emailVerified) {
            setErro(
              "Confirme seu e-mail antes de acessar seus atendimentos."
            );
            return;
          }

          const registro = await getDoc(
            doc(db, "usuarios", conta.uid)
          );

          if (!ativo || atual !== versao) return;

          if (!registro.exists()) {
            setErro(
              "Seu cadastro não foi encontrado na Elora."
            );
            return;
          }

          const dados = registro.data();

          if (dados.tipo !== "paciente") {
            navigate("/psicologo", { replace: true });
            return;
          }

          setPerfil({
            uid: conta.uid,

            nome:
              dados.nomeSocial ||
              dados.nome ||
              conta.displayName ||
              "Paciente",

            email:
              dados.email ||
              conta.email ||
              "",
          });

        } catch {
          if (ativo && atual === versao) {
            setErro(
              "Não foi possível carregar sua conta. Verifique sua conexão."
            );
          }

        } finally {
          if (ativo && atual === versao) {
            setCarregando(false);
          }
        }
      },

      () => {
        if (!ativo) return;

        setCarregando(false);

        setErro(
          "Não foi possível verificar sua autenticação."
        );
      }
    );

    return () => {
      ativo = false;
      versao += 1;
      cancelar();
    };
  }, [navigate]);

  // ===================================================
  // AGENDAMENTOS EM TEMPO REAL
  // ===================================================

  useEffect(() => {
    if (!perfil?.uid) return;

    let ativo = true;
    let cancelarEscuta;

    setCarregandoAgendamentos(true);
    setErroAgendamentos("");

    try {
      cancelarEscuta = escutarAgendamentosPaciente(
        (lista) => {
          if (!ativo) return;

          setAgendamentosReais(lista);
          setErroAgendamentos("");
          setCarregandoAgendamentos(false);
        },

        (falha) => {
          if (!ativo) return;

          setAgendamentosReais([]);

          setErroAgendamentos(
            mensagemErroAgendamento(falha)
          );

          setCarregandoAgendamentos(false);
        }
      );

    } catch (falha) {
      if (ativo) {
        setAgendamentosReais([]);

        setErroAgendamentos(
          mensagemErroAgendamento(falha)
        );

        setCarregandoAgendamentos(false);
      }
    }

    return () => {
      ativo = false;
      cancelarEscuta?.();
    };
  }, [perfil?.uid]);

  // ===================================================
  // ORGANIZAR ATENDIMENTOS
  // ===================================================

  const atendimentos = useMemo(() => {
    const porUid = new Map(profissionais.map(p => [p.id, p]));
    return agendamentosReais.map(item => {
      const profissional = porUid.get(item.psicologoUid);
      const pedido = plantao.pedido?.agendamentoId === item.id ? plantao.pedido : null;
      return {
        ...item,
        psicologo: profissional?.nome || item.psicologoNome || pedido?.psicologoNome || "Nome profissional indisponível",
        crp: profissional?.crp ? `CRP ${profissional.crp} (não verificado na BETA)` : "CRP não disponível",
        fotoURL: profissional?.fotoURL || "",
        local: "",
      };
    });
  }, [agendamentosReais, profissionais, plantao.pedido]);

  // ===================================================
  // AVALIAÇÕES
  // ===================================================

  const avaliacoes = useAvaliacoesAtendimentos(
    perfil?.uid,
    "paciente",
    atendimentos
  );

  const atendimentoAvaliacao =
    perfil?.uid && perfil.uid === auth.currentUser?.uid
      ? atendimentos.find(
          (item) =>
            item.id === avaliacaoId &&
            item.status === "concluido" &&
            item.pacienteUid === perfil?.uid
        )
      : null;

  function abrirAvaliacao(id) {
    if (
      !perfil?.uid ||
      auth.currentUser?.uid !== perfil.uid
    ) {
      return;
    }

    setDetalheId(null);
    setAvaliacaoId(id);
  }

  // ===================================================
  // MODAL DE DETALHES
  // ===================================================

  const detalheAberto = useMemo(() => {
    if (!detalheId) return null;

    return (
      atendimentos.find(
        (item) => item.id === detalheId
      ) || null
    );
  }, [atendimentos, detalheId]);

  const statusDetalhe = detalheAberto
    ? obterStatusAtendimento(detalheAberto, agora)
    : null;

  useEffect(() => {
    if (!detalheId) return;

    function fecharTeclado(evento) {
      if (evento.key === "Escape") {
        setDetalheId(null);
      }
    }

    window.addEventListener("keydown", fecharTeclado);

    return () => {
      window.removeEventListener(
        "keydown",
        fecharTeclado
      );
    };
  }, [detalheId]);

  useEffect(() => {
    setDetalheId(null);
    setAvaliacaoId(null);
    setAba("todos");
    setAviso("");
  }, [perfil?.uid]);

  // ===================================================
  // FILTRAGEM E CONTADORES
  // ===================================================

  const contadores = useMemo(() => {
    return {
      todos: atendimentos.length,

      solicitado: atendimentos.filter(
        (item) => item.status === "solicitado"
      ).length,

      confirmado: atendimentos.filter(
        (item) => item.status === "confirmado"
      ).length,

      concluido: atendimentos.filter(
        (item) => item.status === "concluido"
      ).length,

      cancelado: atendimentos.filter(
        (item) =>
          ["cancelado", "recusado"].includes(item.status)
      ).length,
    };
  }, [atendimentos]);

  const filtrados = useMemo(() => {
    const lista =
      aba === "todos"
        ? atendimentos
        : atendimentos.filter((item) => {
            if (aba === "cancelado") {
              return ["cancelado", "recusado"].includes(
                item.status
              );
            }

            return item.status === aba;
          });

    return ordenarAtendimentos(lista, agora);
  }, [atendimentos, aba, agora]);

  const primeiroNome =
    (perfil?.nome || "Paciente").trim().split(/\s+/)[0];

  // ===================================================
  // CANCELAMENTO
  // ===================================================

  async function cancelarAtendimento(item) {
    if (
      cancelandoRef.current ||
      !perfil?.uid ||
      auth.currentUser?.uid !== perfil.uid
    ) {
      return;
    }

    const atual = agendamentosReais.find(
      (registro) => registro.id === item.id
    );

    if (
      !atual ||
      atual.pacienteUid !== perfil.uid ||
      !podeCancelarAtendimento(atual, Date.now())
    ) {
      setErroAgendamentos(
        "Este atendimento não está mais disponível para cancelamento."
      );

      return;
    }

    const confirmou = window.confirm(
      "Deseja realmente cancelar este atendimento?"
    );

    if (!confirmou) return;

    cancelandoRef.current = true;

    setCancelandoId(atual.id);
    setErroAgendamentos("");
    setAviso("");

    try {
      if (!podeCancelarAtendimento(atual, Date.now())) {
        throw new Error(
          "O horário de início do atendimento já foi alcançado."
        );
      }

      await cancelarAgendamento(atual.id);

      setDetalheId(null);
      setAviso("Atendimento cancelado com sucesso.");

    } catch (falha) {
      setErroAgendamentos(
        mensagemErroAgendamento(falha)
      );

    } finally {
      cancelandoRef.current = false;
      setCancelandoId(null);
    }
  }

  async function sair() {
    try {
      await signOut(auth);

      navigate("/login", { replace: true });

    } catch {
      setErro(
        "Não foi possível encerrar sua sessão."
      );
    }
  }

  // ===================================================
  // ESTADOS DA PÁGINA
  // ===================================================

  if (carregando) {
    return (
      <main className="ma-estado-pagina" role="status">
        Preparando seus atendimentos na Elora...
      </main>
    );
  }

  if (erro || !perfil) {
    return (
      <main className="ma-estado-pagina">
        <h1>Não foi possível abrir seus atendimentos</h1>

        <p>{erro || "Faça login para continuar."}</p>

        <Link
          className="ma-botao ma-botao-roxo"
          to="/login"
        >
          Voltar ao login
        </Link>
      </main>
    );
  }

  // ===================================================
  // INTERFACE PRINCIPAL
  // ===================================================

  return (
    <div className="ma-pagina">

      {/* CABEÇALHO */}

      <header className="ma-header">
        <div className="ma-header-interno">
          <Link
            to="/cliente"
            className="ma-marca"
            aria-label="Elora — área do paciente"
          >
            <img src="/images/logo-elora.png" alt="" />
            <span>elora</span>
          </Link>

          <button
            type="button"
            className="ma-menu-mobile"
            aria-label="Alternar menu"
            aria-expanded={menuAberto}
            onClick={() =>
              setMenuAberto((atual) => !atual)
            }
          >
            <Icone nome="menu" />
          </button>

          <nav
            className={`ma-nav ${
              menuAberto ? "ma-nav-aberto" : ""
            }`}
            aria-label="Área do paciente"
          >
            <Link to="/cliente">
              <Icone nome="home" tamanho={18} />
              Início
            </Link>

            <Link to="/cliente#eh-profissionais">
              <Icone nome="search" tamanho={18} />
              Buscar Psicólogo(a)
            </Link>

            <Link
              to="/cliente/atendimentos"
              className="ma-nav-ativo"
              aria-current="page"
            >
              <Icone nome="calendar" tamanho={18} />
              Meus Atendimentos
            </Link>

            <Link to="/triagem">
              <Icone nome="heart" tamanho={18} />
              Triagem
            </Link>

            <Link to="/minha-conta">
              <Icone nome="user" tamanho={18} />
              Minha Conta
            </Link>
          </nav>

          <div className="ma-conta-wrap">
            <button
              type="button"
              className="ma-conta-botao"
              aria-expanded={contaAberta}
              aria-label="Abrir menu da conta"
              onClick={() =>
                setContaAberta((atual) => !atual)
              }
            >
              <span className="ma-iniciais">
                {iniciais(perfil.nome)}
              </span>

              <span aria-hidden="true">⌄</span>
            </button>

            {contaAberta && (
              <div className="ma-conta-popover">
                <strong>{perfil.nome}</strong>
                <small>{perfil.email}</small>

                <Link to="/minha-conta">
                  <Icone nome="user" tamanho={17} />
                  Minha conta
                </Link>

                <button type="button" onClick={sair}>
                  <Icone nome="logout" tamanho={17} />
                  Sair da conta
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* APRESENTAÇÃO */}

      <section
        className="ma-hero"
        aria-labelledby="ma-titulo"
      >
        <div className="ma-hero-conteudo">
          <p className="ma-sobretitulo">
            MEUS ATENDIMENTOS
          </p>

          <h1 id="ma-titulo">Meus Atendimentos</h1>

          <p>
            Acompanhe, gerencie e organize seus
            atendimentos na Elora,
            <br className="ma-quebra" />
            {" "}
            com praticidade e tranquilidade.
          </p>
        </div>
      </section>

      {/* CONTEÚDO */}

      <main className="ma-conteudo">
        {erroAgendamentos && (
          <div className="ma-aviso-demo" role="alert">
            <Icone nome="info" tamanho={18} />
            <span>{erroAgendamentos}</span>
          </div>
        )}

        {aviso && (
          <div
            className="ma-aviso-demo"
            role="status"
            style={{
              background: "#e5f5ea",
              borderColor: "#b6dbc3",
              color: "#28683c",
            }}
          >
            <Icone nome="checkCircle" tamanho={18} />
            <span>{aviso}</span>
          </div>
        )}

        {plantao.pedido && (
          <div className="ma-aviso-demo" role="status">
            <span>{tituloPlantao(plantao.pedido)} · {plantao.pedido.psicologoNome || "Plantão Psicológico"}</span>
            <button type="button" className="ma-botao ma-botao-contorno" onClick={() => setEstadoPlantaoAberto(true)}>Ver solicitação</button>
          </div>
        )}
        {plantao.erro && <p role="alert">Plantão: {plantao.erro}</p>}
        {erroProfissionais && <p role="status">Não foi possível atualizar os nomes dos profissionais. Seus registros continuam disponíveis.</p>}
        <div className="ma-grade">
          <div className="ma-coluna-principal">
            <section
              className="ma-painel-atendimentos"
              aria-label="Lista de atendimentos"
              aria-busy={carregandoAgendamentos}
            >
              {/* ABAS */}

              <div
                className="ma-abas"
                role="group"
                aria-label="Filtrar por status"
              >
                {ABAS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={
                      aba === item.id ? "ma-aba-ativa" : ""
                    }
                    aria-pressed={aba === item.id}
                    onClick={() => setAba(item.id)}
                  >
                    <Icone nome={item.icone} tamanho={19} />

                    {item.nome}

                    {!carregandoAgendamentos &&
                      !erroAgendamentos && (
                        <span>({contadores[item.id]})</span>
                      )}
                  </button>
                ))}
              </div>

              {/* LISTAGEM */}

              {carregandoAgendamentos ? (
                <div className="ma-vazio" role="status">
                  <div className="ma-vazio-ilustracao">
                    <Icone nome="calendar" tamanho={58} />
                  </div>

                  <div>
                    <h2>Carregando seus atendimentos...</h2>

                    <p>
                      Consultando suas informações no Firebase.
                    </p>
                  </div>
                </div>

              ) : erroAgendamentos &&
                            atendimentos.length === 0 ? (
                  <div className="ma-vazio" role="alert">
                    <div className="ma-vazio-ilustracao">
                      <Icone nome="info" tamanho={58} />
                    </div>

                    <div>
                      <h2>
                        Não foi possível consultar seus atendimentos.
                      </h2>

                      <p>
                        Verifique sua conexão e tente atualizar a página.
                      </p>

                      <button
                        type="button"
                        className="ma-botao ma-botao-roxo"
                        onClick={() => window.location.reload()}
                      >
                        Tentar novamente
                      </button>
                    </div>
                  </div>

              ) : filtrados.length > 0 ? (
                <div className="ma-lista">
                  {filtrados.map((atendimento) => (
                    <CartaoAtendimento
                      key={atendimento.id}
                      atendimento={atendimento}
                      agora={agora}
                      onDetalhes={setDetalheId}
                      estadoAvaliacao={
                        avaliacoes.porId[atendimento.id]?.estado
                      }
                      onAvaliar={abrirAvaliacao}
                      onCancelar={cancelarAtendimento}
                      cancelando={cancelandoId === atendimento.id}
                      operacaoPendente={Boolean(cancelandoId)}
                    />
                  ))}
                </div>

              ) : (
                <div className="ma-vazio">
                  <div
                    className="ma-vazio-ilustracao"
                    aria-hidden="true"
                  >
                    <Icone nome="calendar" tamanho={68} />

                    <span className="ma-vazio-coracao">♥</span>
                  </div>

                  <div>
                    <h2>
                      {aba === "todos"
                        ? "Seus atendimentos aparecerão aqui."
                        : `Nenhum atendimento ${
                            aba === "solicitado"
                              ? "solicitado"
                              : aba === "confirmado"
                                ? "confirmado"
                                : aba === "cancelado"
                                  ? "cancelado ou recusado"
                                  : "concluído"
                          } por enquanto.`}
                    </h2>

                    <p>
                      {aba === "todos"
                        ? "Quando você solicitar ou agendar uma sessão, poderá acompanhá-la neste espaço."
                        : "Você pode consultar outra categoria ou voltar à busca de profissionais."}
                    </p>

                    <Link
                      to="/cliente#eh-profissionais"
                      className="ma-botao ma-botao-roxo"
                    >
                      <Icone nome="search" tamanho={18} />
                      Buscar psicólogo(a)
                    </Link>

                  </div>
                </div>
              )}
            </section>

            {/* ORIENTAÇÕES */}

            <section
              className="ma-orientacoes"
              aria-labelledby="ma-orientacoes-titulo"
            >
              <div className="ma-orientacoes-cabecalho">
                <span className="ma-orientacoes-icone">
                  <Icone nome="calendarCheck" tamanho={40} />
                </span>

                <div>
                  <h2 id="ma-orientacoes-titulo">
                    Antes do seu atendimento
                  </h2>

                  <p>
                    Algumas orientações para tornar sua sessão
                    mais tranquila.
                  </p>
                </div>
              </div>

              <div className="ma-dicas">
                <div>
                  <Icone nome="monitor" tamanho={24} />

                  <span>
                    <strong>Atendimento online</strong>

                    Separe um local reservado,
                    confira sua conexão e teste
                    câmera e microfone.
                  </span>
                </div>

                <div>
                  <Icone nome="calendar" tamanho={24} />

                  <span>
                    <strong>Alterações de horário</strong>

                    Nesta versão, o cancelamento
                    pela página fica disponível
                    antes do início da sessão.
                  </span>
                </div>

                <div>
                  <Icone nome="clock" tamanho={24} />

                  <span>
                    <strong>Chegue com calma</strong>

                    A sala online fica disponível
                    10 minutos antes do horário agendado.
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* COLUNA LATERAL */}

          <aside className="ma-coluna-lateral">
            <section className="ma-card-lateral ma-jornada">
              <div className="ma-titulo-card">
                <Icone nome="heart" tamanho={30} />
                <h2>Sua jornada na Elora</h2>
              </div>

              <h3>Olá, {primeiroNome}!</h3>

              <p>
                Este é o seu espaço para acompanhar encontros,
                solicitações e cada passo da sua jornada de cuidado.
              </p>

              <div className="ma-proximo-passo">
                <Icone nome="leaf" tamanho={30} />

                <div>
                  <strong>Próximo passo</strong>

                  <span>
                    {contadores.confirmado > 0
                      ? "Confira os horários e detalhes dos seus atendimentos confirmados."
                      : contadores.solicitado > 0
                        ? "Acompanhe suas solicitações enquanto aguarda a confirmação do profissional."
                        : contadores.concluido > 0
                          ? "Consulte seu histórico ou solicite um novo atendimento."
                          : "Encontre um profissional e escolha como deseja começar."}
                  </span>
                </div>
              </div>
            </section>

            <section className="ma-card-lateral ma-acoes-rapidas">
              <div className="ma-titulo-card">
                <Icone nome="calendarCheck" tamanho={29} />
                <h2>Ações rápidas</h2>
              </div>

              <Link
                to="/cliente#eh-profissionais"
                className="ma-botao ma-botao-roxo"
              >
                <Icone nome="search" />
                Buscar Psicólogo(a)
              </Link>

              <Link
                to="/cliente#eh-profissionais"
                className="ma-botao ma-botao-contorno"
              >
                <Icone nome="calendar" />
                Agendar novo atendimento
              </Link>

              <button
                type="button"
                className="ma-botao ma-botao-contorno"
                onClick={() => {
                  setAba("concluido");

                  document
                    .getElementById("ma-titulo")
                    ?.scrollIntoView({
                      behavior: "smooth",
                    });
                }}
              >
                <Icone nome="calendarCheck" />
                Ver histórico de concluídos
              </button>
            </section>
          </aside>
        </div>
      </main>

      <PlantaoPaciente key={perfil.uid} uid={perfil.uid} controle={plantao}
        abrirEstado={estadoPlantaoAberto} bloqueado={Boolean(detalheAberto || atendimentoAvaliacao)}
        onFechar={() => setEstadoPlantaoAberto(false)} />
      {/* MODAL DE DETALHES */}

      {detalheAberto && (
        <div
          className="ma-modal-fundo"
          role="presentation"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) {
              setDetalheId(null);
            }
          }}
        >
          <section
            className="ma-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ma-modal-titulo"
          >
            <button
              type="button"
              className="ma-modal-fechar"
              aria-label="Fechar detalhes"
              onClick={() => setDetalheId(null)}
            >
              <Icone nome="x" />
            </button>

            <p className="ma-sobretitulo">
              DETALHES DO ATENDIMENTO
            </p>

            <h2 id="ma-modal-titulo">
              {statusDetalhe?.titulo}
            </h2>

            <p className="ma-modal-profissional">
              {detalheAberto.psicologo}
              {" · "}
              {detalheAberto.crp}
            </p>

            <dl>
              <div>
                <dt>Data</dt>
                <dd>
                  {formatarData(detalheAberto.data).completa}
                </dd>
              </div>

              <div>
                <dt>Horário</dt>
                <dd>{detalheAberto.hora || "—"}</dd>
              </div>

              <div>
                <dt>Duração prevista</dt>
                <dd>{detalheAberto.duracao} minutos</dd>
              </div>

              <div><dt>Tipo de atendimento</dt><dd>{detalheAberto.tipoAtendimento === "espontaneo" ? "Plantão Psicológico" : "Agendado"}</dd></div>
              <div>
                <dt>Modalidade</dt>

                <dd>
                  {detalheAberto.modalidade === "online"
                    ? "Online"
                    : "Presencial"}
                </dd>
              </div>

              <div>
                <dt>Situação</dt>
                <dd>{statusDetalhe?.detalhe}</dd>
              </div>

              {detalheAberto.status === "concluido" &&
                detalheAberto.concluidoEm?.toDate && (
                  <div>
                    <dt>Finalizado em</dt>

                    <dd>
                      {new Intl.DateTimeFormat("pt-BR", {
                        timeZone: "America/Sao_Paulo",
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(
                        detalheAberto.concluidoEm.toDate()
                      )}
                    </dd>
                  </div>
                )}
            </dl>

            <LinhaDoTempoAgendamento
              atendimento={detalheAberto}
            />

            <p className="ma-modal-nota">
              {detalheAberto.status === "concluido"
                ? "Este atendimento faz parte do seu histórico. A sala foi encerrada definitivamente."
                : detalheAberto.status === "cancelado"
                  ? "Este atendimento foi cancelado. Você poderá solicitar um novo horário."
                  : detalheAberto.status === "recusado"
                    ? "Esta solicitação não foi confirmada pelo profissional."
                    : detalheAberto.status === "solicitado"
                      ? "Aguarde a confirmação do profissional antes de acessar o atendimento."
                      : detalheAberto.modalidade === "online"
                        ? "A sala fica disponível durante o período autorizado, com abertura 10 minutos antes do horário marcado."
                        : "Confira os detalhes do atendimento presencial."}
            </p>

            {detalheAberto.status === "confirmado" &&
              detalheAberto.modalidade === "online" && (
                <BotaoEntrarSessao
                  agendamento={detalheAberto}
                  className="ma-botao ma-botao-roxo"
                />
              )}

            {detalheAberto.status === "concluido" &&
              detalheAberto.modalidade === "online" && (
                <button
                  type="button"
                  className="ma-botao ma-botao-contorno"
                  disabled
                >
                  <Icone nome="lock" tamanho={17} />
                  Sala encerrada definitivamente
                </button>
              )}

            {/* AVALIAÇÃO PELO MODAL DE DETALHES */}

            {detalheAberto.status === "concluido" && (
                <button
                  type="button"
                  className="ma-botao ma-botao-contorno"
                  disabled={
                    avaliacoes.porId[detalheAberto.id]?.estado ===
                    "enviado"
                  }
                  onClick={() =>
                    abrirAvaliacao(detalheAberto.id)
                  }
                >
                  {avaliacoes.porId[detalheAberto.id]?.estado ===
                  "enviado"
                    ? "Avaliação enviada"
                    : avaliacoes.porId[detalheAberto.id]?.estado ===
                      "pendente"
                      ? "Avaliar atendimento"
                      : "Consultar avaliação"}
                </button>
              )}

            <button
              type="button"
              className="ma-botao ma-botao-roxo"
              onClick={() => setDetalheId(null)}
            >
              Fechar
            </button>
          </section>
        </div>
      )}

      {/* FORMULÁRIO DE AVALIAÇÃO */}

      {atendimentoAvaliacao &&
        createPortal(
          <AvaliacaoAtendimento
            perfil="paciente"
            atendimento={atendimentoAvaliacao}
            onFechar={() => setAvaliacaoId(null)}
          />,
          document.body
        )}
    </div>
  );
}