import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Link,
  useNavigate,
} from "react-router-dom";

import { createPortal } from "react-dom";

import {
  onAuthStateChanged,
  signOut,
} from "firebase/auth";

import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";

import {
  escutarAgendamentosPsicologo,
  aceitarSolicitacao,
  recusarSolicitacao,
  cancelarAgendamento,
  mensagemErroAgendamento,
} from "../../services/agendamentosFirebase";

import { auth, db } from "../../firebase";

import {
  lerPacienteDoAtendimento,
} from "../../services/acessosPacientesBeta";

import FeedbackElora from "../../components/FeedbackElora";
import AvaliacaoAtendimento from "../../components/AvaliacaoAtendimento";
import PlantaoPsicologico from "../../components/PlantaoPsicologico";

import useAvaliacoesAtendimentos from "../../hooks/useAvaliacoesAtendimentos";
import useAvaliacaoMedia from "../../hooks/useAvaliacaoMedia";

import AgendaPsicologo from "./AgendaPsicologo";
import DisponibilidadePsicologo from "./DisponibilidadePsicologo";
import PacientesPsicologo from "./PacientesPsicologo";
import RelatoriosPsicologo from "./RelatoriosPsicologo";
import AgendamentoPsicologo from "./AgendamentoPsicologo";

import Paginacao, {
  usePaginacao,
} from "../../components/Paginacao";

import "./PsicologoHome.css";

// =====================================================
// ELORA — HOME PROFISSIONAL
// BETA 0.3 — ACOMPANHAMENTO PSICOLÓGICO
// =====================================================

const FUSO = "America/Sao_Paulo";

const MENU = [
  { id: "painel", titulo: "Painel", icone: "home" },
  { id: "agenda", titulo: "Minha Agenda", icone: "calendar" },
  { id: "pacientes", titulo: "Meus Pacientes", icone: "users" },
  { id: "solicitacoes", titulo: "Solicitações", icone: "message" },
  { id: "prontuarios", titulo: "Prontuários", icone: "file" },
  { id: "relatorios", titulo: "Relatórios", icone: "chart" },
  { id: "registros", titulo: "Pós-atendimento", icone: "check" },
  { id: "perfil", titulo: "Meu Perfil", icone: "user" },
  { id: "configuracoes", titulo: "Configurações", icone: "settings" },
];

// =====================================================
// ÍCONES
// =====================================================

function Icone({
  nome,
  tamanho = 21,
  className = "",
}) {
  const desenhos = {
    home: (
      <>
        <path d="m3 10 9-7 9 7" />
        <path d="M5 9v12h14V9M9 21v-7h6v7" />
      </>
    ),

    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),

    users: (
      <>
        <circle cx="9" cy="8" r="4" />
        <path d="M2 21v-2a7 7 0 0 1 14 0v2" />
        <path d="M17 4a4 4 0 0 1 0 8" />
        <path d="M18 15a6 6 0 0 1 4 6" />
      </>
    ),

    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),

    userPlus: (
      <>
        <circle cx="9" cy="8" r="4" />
        <path d="M2 21v-2a7 7 0 0 1 14 0v2" />
        <path d="M19 8v8M15 12h8" />
      </>
    ),

    chart: (
      <>
        <rect x="3" y="14" width="4" height="7" />
        <rect x="10" y="9" width="4" height="12" />
        <rect x="17" y="4" width="4" height="17" />
      </>
    ),

    bell: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
        <path d="M10 21h4" />
      </>
    ),

    message: (
      <path d="M4 4h16v13H8l-4 4z" />
    ),

    file: (
      <>
        <path d="M6 2h9l5 5v15H6zM15 2v5h5" />
        <path d="M9 12h8M9 16h8" />
      </>
    ),

    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        <path d="M4.9 4.9 7 7M17 17l2.1 2.1" />
        <path d="M19.1 4.9 17 7M7 17l-2.1 2.1" />
      </>
    ),

    star: (
      <path d="m12 2 3.1 6.4 7.1 1-5.1 5 .9 7-6-3.3-6 3.3.9-7-5.1-5 7.1-1z" />
    ),

    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l4 3" />
      </>
    ),

    arrow: (
      <path d="M4 12h16m-6-6 6 6-6 6" />
    ),

    right: (
      <path d="m9 18 6-6-6-6" />
    ),

    check: (
      <path d="m4 12 5 5L20 6" />
    ),

    x: (
      <path d="M5 5l14 14M19 5 5 19" />
    ),

    chevron: (
      <path d="m6 9 6 6 6-6" />
    ),

    edit: (
      <path d="m4 20 4-.8L20 7a2 2 0 0 0-3-3L5 16z" />
    ),

    shield: (
      <>
        <path d="m12 2 9 4v6c0 6-4.5 9-9 10-4.5-1-9-4-9-10V6z" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),

    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v6M12 7h.01" />
      </>
    ),

    bolt: (
      <path d="m13 2-9 12h7l-1 8 10-13h-7z" />
    ),

    pin: (
      <>
        <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),

    logout: (
      <>
        <path d="M10 17l5-5-5-5M15 12H3" />
        <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
      </>
    ),

    headset: (
      <>
        <path d="M4 13V9a8 8 0 0 1 16 0v4" />
        <rect x="2" y="12" width="4" height="7" rx="2" />
        <rect x="18" y="12" width="4" height="7" rx="2" />
        <path d="M20 19a4 4 0 0 1-4 3h-4" />
      </>
    ),

    heart: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z" />
    ),

    send: (
      <>
        <path d="m3 3 19 9-19 9 4-9-4-9Z" />
        <path d="M7 12h15" />
      </>
    ),
  };

  return (
    <svg
      className={className}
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
// UTILITÁRIOS
// =====================================================

function iniciais(nome = "") {
  const partes = String(nome)
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return (
    partes
      .slice(0, 2)
      .map(parte => parte[0])
      .join("") || "EL"
  ).toUpperCase();
}

function hojeSaoPaulo() {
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
    partes.map(parte => [
      parte.type,
      parte.value,
    ])
  );

  return `${dados.year}-${dados.month}-${dados.day}`;
}

function formatarData(dataISO) {
  if (!dataISO) {
    return "Data não informada";
  }

  const data = new Date(
    `${dataISO}T12:00:00Z`
  );

  if (!Number.isFinite(data.getTime())) {
    return "Data inválida";
  }

  return new Intl.DateTimeFormat(
    "pt-BR",
    {
      dateStyle: "short",
      timeZone: "UTC",
    }
  ).format(data);
}

function diferencaDias(dataISO, hojeISO) {
  const data = new Date(
    `${dataISO}T12:00:00Z`
  );

  const hoje = new Date(
    `${hojeISO}T12:00:00Z`
  );

  return Math.round(
    (data.getTime() - hoje.getTime()) /
      86400000
  );
}

function rotuloDia(dataISO) {
  const data = new Date(
    `${dataISO}T12:00:00Z`
  );

  const semana = new Intl.DateTimeFormat(
    "pt-BR",
    {
      weekday: "short",
      timeZone: "UTC",
    }
  )
    .format(data)
    .replace(".", "");

  return {
    semana:
      semana.charAt(0).toUpperCase() +
      semana.slice(1),

    numero:
      data.getUTCDate(),
  };
}

function compararAgendamentos(a, b) {
  return `${a.data}T${a.hora}`.localeCompare(
    `${b.data}T${b.hora}`
  );
}

// =====================================================
// HOOK — ACOMPANHAMENTOS DA HOME PROFISSIONAL
//
// Consulta somente os vínculos do profissional.
//
// Ativos:
// utilizados para os indicadores e validação
// visual do agendamento.
//
// Pendentes:
// utilizados para as notificações.
// =====================================================

function useAcompanhamentosHome(uid) {
  const [estado, setEstado] =
    useState(null);

  const [revisao, setRevisao] =
    useState(0);

  useEffect(() => {
    if (!uid) return;

    let vivo = true;

    let falhou = false;

    const dados = {
      ativos: null,
      pendentes: null,
    };

    const canceladores = [];

    setEstado({
      uid,
      pronto: false,
      ativos: [],
      pendentes: [],
      erro: "",
    });

    function sessaoValida() {
      return (
        vivo &&
        !falhou &&
        auth.currentUser?.uid === uid &&
        auth.currentUser?.emailVerified === true
      );
    }

    function receber(chave, snapshot) {
      if (!sessaoValida()) return;

      if (snapshot.metadata.fromCache) {
        dados[chave] = null;

      } else {
        dados[chave] = snapshot.docs.map(
          registro => ({
            ...registro.data(),
            id: registro.id,
          })
        );
      }

      const pronto =
        Array.isArray(dados.ativos) &&
        Array.isArray(dados.pendentes);

      setEstado({
        uid,

        pronto,

        ativos:
          pronto ? dados.ativos : [],

        pendentes:
          pronto ? dados.pendentes : [],

        erro: "",
      });
    }

    function falhar(erro) {
      if (!sessaoValida()) return;

      falhou = true;

      canceladores.forEach(
        cancelar => cancelar()
      );

      setEstado({
        uid,

        pronto: false,

        ativos: [],

        pendentes: [],

        erro:
          erro.message ||
          "Não foi possível consultar os acompanhamentos.",
      });
    }

    try {
      const consultas = {
        ativos: "ativo",
        pendentes: "pendente",
      };

      for (
        const [chave, status]
        of Object.entries(consultas)
      ) {
        const referencia = query(
          collection(
            db,
            "acompanhamentos"
          ),

          where(
            "psicologoUid",
            "==",
            uid
          ),

          where(
            "status",
            "==",
            status
          ),

          limit(100)
        );

        const cancelar = onSnapshot(
          referencia,

          {
            includeMetadataChanges: true,
          },

          snapshot =>
            receber(chave, snapshot),

          falhar
        );

        canceladores.push(
          cancelar
        );
      }

    } catch (erro) {
      falhar(erro);
    }

    return () => {
      vivo = false;

      canceladores.forEach(
        cancelar => cancelar()
      );
    };

  }, [
    uid,
    revisao,
  ]);

  const atual =
    uid && estado?.uid === uid
      ? estado
      : null;

  return {
    pronto:
      atual?.pronto === true,

    ativos:
      atual?.ativos || [],

    pendentes:
      atual?.pendentes || [],

    erro:
      atual?.erro || "",

    recarregar() {
      setEstado(null);

      setRevisao(
        valor => valor + 1
      );
    },
  };
}

// =====================================================
// COMPONENTES AUXILIARES
// =====================================================

function CardMetrica({
  icone,
  valor,
  titulo,
  detalhe,
}) {
  return (
    <article className="ps-card-metrica">

      <div className="ps-metrica-icone">
        <Icone nome={icone} tamanho={35} />
      </div>

      <div className="ps-metrica-texto">
        <strong>{valor}</strong>

        <span>{titulo}</span>

        {detalhe && (
          <small>{detalhe}</small>
        )}
      </div>

    </article>
  );
}

function CartaoVazio({
  titulo,
  texto,
}) {
  return (
    <div className="ps-vazio">

      <Icone nome="calendar" tamanho={30} />

      <strong>{titulo}</strong>

      <p>{texto}</p>

    </div>
  );
}

// =====================================================
// RESUMO DA AGENDA
// =====================================================

function ResumoAgenda({
  atendimentos,
}) {
  const datas = [
    ...new Set(
      atendimentos.map(
        item => item.data
      )
    ),
  ].sort();

  if (!atendimentos.length) {
    return (
      <CartaoVazio
        titulo="Nenhum atendimento próximo"
        texto="Atendimentos confirmados para os próximos sete dias aparecerão aqui."
      />
    );
  }

  return (
    <div className="ps-agenda-corpo">

      {datas.map(dataISO => {
        const dia =
          rotuloDia(dataISO);

        const itens =
          atendimentos.filter(
            item => item.data === dataISO
          );

        return (
          <div
            className="ps-dia-grupo"
            key={dataISO}
          >

            <div className="ps-dia-caixa">
              <span>{dia.semana}</span>
              <strong>{dia.numero}</strong>
            </div>

            <div className="ps-dia-itens">

              {itens.map(item => (

                <div
                  className="ps-agenda-item"
                  key={item.id}
                >

                  <strong className="ps-hora">
                    {item.hora}
                  </strong>

                  <span className="ps-agenda-paciente">

                    <Icone
                      nome="user"
                      tamanho={18}
                    />

                    {item.paciente}

                  </span>

                  <span
                    className={`ps-modalidade ${
                      item.formato === "Online"
                        ? "online"
                        : ""
                    }`}
                  >

                    <Icone
                      nome={
                        item.formato === "Online"
                          ? "check"
                          : "pin"
                      }
                      tamanho={14}
                    />

                    {item.formato}

                  </span>

                </div>

              ))}

            </div>

          </div>
        );
      })}

    </div>
  );
}

// =====================================================
// SOLICITAÇÕES DE ATENDIMENTO RECEBIDAS
// =====================================================

function ResumoSolicitacoes({
  solicitacoes,
  emAcao,
  onDecisao,
}) {
  if (!solicitacoes.length) {
    return (
      <div className="ps-solicitacoes-lista">

        <CartaoVazio
          titulo="Nenhuma solicitação pendente"
          texto="Quando um paciente enviar uma solicitação, ela aparecerá aqui automaticamente."
        />

      </div>
    );
  }

  return (
    <div className="ps-solicitacoes-lista">

      {solicitacoes.map(item => (

        <article
          className="ps-solicitacao"
          key={item.id}
        >

          <span className="ps-solicitacao-avatar">
            {iniciais(item.nome)}
          </span>

          <div className="ps-solicitacao-info">

            <strong>{item.nome}</strong>

            <span>
              {formatarData(item.data)}
              {" · "}
              {item.hora}
              {" · "}
              {item.duracao} min
              {" · "}
              {item.modalidade === "online"
                ? "Online"
                : "Presencial"}
            </span>

          </div>

          <small>
            Aguardando sua resposta
          </small>

          <div className="ps-solicitacao-acoes">

            <button
              type="button"
              className="ps-aceitar"
              disabled={Boolean(emAcao)}
              onClick={() =>
                onDecisao(item.id, "aceita")
              }
            >

              <Icone
                nome="check"
                tamanho={16}
              />

              {emAcao === item.id
                ? "Processando..."
                : "Aceitar"}

            </button>

            <button
              type="button"
              className="ps-recusar"
              disabled={Boolean(emAcao)}
              title="Recusar solicitação"
              aria-label={`Recusar solicitação de ${item.nome}`}
              onClick={() =>
                onDecisao(item.id, "recusada")
              }
            >

              <Icone
                nome="x"
                tamanho={17}
              />

            </button>

          </div>

        </article>

      ))}

    </div>
  );
}

// =====================================================
// PROPOSTAS DE ATENDIMENTO ENVIADAS
//
// O psicólogo pode cancelar sua proposta,
// mas não pode aceitá-la em nome do paciente.
// =====================================================

function PropostasEnviadas({
  propostas = [],
  emAcao,
  onCancelar,
}) {
  return (
    <div className="ps-solicitacoes-lista">

      {!propostas.length ? (

        <CartaoVazio
          titulo="Nenhuma proposta pendente"
          texto="As sessões propostas aos seus pacientes aparecerão aqui enquanto aguardam confirmação."
        />

      ) : (

        propostas.map(item => (

          <article
            className="ps-solicitacao"
            key={item.id}
          >

            <span className="ps-solicitacao-avatar">
              {iniciais(item.nome)}
            </span>

            <div className="ps-solicitacao-info">

              <strong>
                {item.nome}
              </strong>

              <span>
                {formatarData(item.data)}
                {" · "}
                {item.hora}
                {" · "}
                {item.duracao} min
              </span>

              <span>
                Proposta enviada por você
              </span>

            </div>

            <small>
              Aguardando paciente
            </small>

            <div className="ps-solicitacao-acoes">

              <button
                type="button"
                className="ps-recusar"
                disabled={Boolean(emAcao)}
                title="Cancelar proposta"
                aria-label={`Cancelar proposta para ${item.nome}`}
                onClick={() =>
                  onCancelar(item.id)
                }
              >

                <Icone
                  nome="x"
                  tamanho={17}
                />

              </button>

            </div>

          </article>

        ))

      )}

    </div>
  );
}

// =====================================================
// RESUMO DE ACOMPANHAMENTOS
// =====================================================

function ResumoAcompanhamentos({
  acompanhamento,
  recebidas,
  enviadas,
  onAbrir,
}) {
  return (
    <section className="ps-card ps-pagina-interna">

      <div className="ps-card-titulo">

        <h2>
          <Icone nome="heart" tamanho={25} />

          Acompanhamentos psicológicos
        </h2>

      </div>

      {acompanhamento.erro ? (

        <>
          <p className="ps-nota-interna" role="alert">
            {acompanhamento.erro}
          </p>

          <button
            type="button"
            className="ps-texto-acao"
            onClick={acompanhamento.recarregar}
          >
            Tentar novamente

            <Icone nome="right" tamanho={17} />
          </button>
        </>

      ) : !acompanhamento.pronto ? (

        <p className="ps-nota-interna" role="status">
          Consultando acompanhamentos...
        </p>

      ) : (

        <>

          <div className="ps-dados-perfil">

            <div>
              <span>Pacientes em acompanhamento</span>

              <strong>
                {acompanhamento.ativos.length >= 100
                  ? "100+"
                  : acompanhamento.ativos.length}
              </strong>
            </div>

            <div>
              <span>Solicitações recebidas</span>

              <strong>
                {recebidas.length}
              </strong>
            </div>

            <div>
              <span>Solicitações enviadas</span>

              <strong>
                {enviadas.length}
              </strong>
            </div>

          </div>

          <p className="ps-nota-interna">
            Gerencie os vínculos ativos e as
            solicitações de acompanhamento
            na seção Meus Pacientes.
          </p>

          <button
            type="button"
            className="ps-texto-acao"
            onClick={onAbrir}
          >

            Gerenciar acompanhamentos

            <Icone nome="right" tamanho={17} />

          </button>

        </>

      )}

    </section>
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

// Calcula o "top" do menu lateral fixo: nunca abaixo de 86px (barra superior)
// e, se o menu for mais alto que a tela, sobe o bastante para o fim aparecer.
function acompanharLateral(el) {
  if (!el) return undefined;

  const ajustar = () => {
    const topo = Math.min(
      86,
      window.innerHeight - el.offsetHeight - 16
    );

    el.style.setProperty("--ps-side-top", `${topo}px`);
  };

  ajustar();

  const observador = new ResizeObserver(ajustar);
  observador.observe(el);
  window.addEventListener("resize", ajustar);

  return () => {
    observador.disconnect();
    window.removeEventListener("resize", ajustar);
  };
}

export default function PsicologoHome() {
  const navigate = useNavigate();

  // ===================================================
  // ESTADOS
  // ===================================================

  const [carregando, setCarregando] =
    useState(true);

  const [erro, setErro] =
    useState("");

  const [usuario, setUsuario] =
    useState(null);

  const [profissional, setProfissional] =
    useState(null);

  const [secao, setSecao] =
    useState("painel");

  const [abaAgenda, setAbaAgenda] =
    useState("atendimentos");

  const [menuContaAberto, setMenuContaAberto] =
    useState(false);

  const [
    notificacoesAbertas,
    setNotificacoesAbertas,
  ] = useState(false);

  const [
    agendamentosReais,
    setAgendamentosReais,
  ] = useState([]);

  const [nomesPacientes, setNomesPacientes] =
    useState({});

  const [carregandoAgenda, setCarregandoAgenda] =
    useState(true);

  const [erroAgenda, setErroAgenda] =
    useState("");

  const [acaoId, setAcaoId] =
    useState(null);

  const [mensagemAcao, setMensagemAcao] =
    useState("");

  const [avaliacaoId, setAvaliacaoId] =
    useState(null);

  // NOVO — AGENDAMENTO PROFISSIONAL

  const [
    pacienteAgendamento,
    setPacienteAgendamento,
  ] = useState(null);

  // ===================================================
  // AUTENTICAÇÃO E PERFIL PROFISSIONAL
  // ===================================================

  useEffect(() => {
    let ativo = true;

    let versao = 0;

    const cancelar = onAuthStateChanged(
      auth,

      async conta => {
        const atual = ++versao;

        if (!ativo) return;

        setUsuario(null);

        setProfissional(null);

        setAgendamentosReais([]);

        setNomesPacientes({});

        setAvaliacaoId(null);

        setPacienteAgendamento(null);

        setAbaAgenda("atendimentos");

        setCarregandoAgenda(true);

        setAcaoId(null);

        setMensagemAcao("");

        setNotificacoesAbertas(false);

        setMenuContaAberto(false);

        if (!conta) {
          if (ativo) {
            setCarregando(false);

            navigate("/login/psicologo", {
              replace: true,
            });
          }

          return;
        }

        setCarregando(true);

        setErro("");

        try {
          const [cadastro, perfil] =
            await Promise.all([
              getDoc(
                doc(db, "usuarios", conta.uid)
              ),

              getDoc(
                doc(db, "psicologos", conta.uid)
              ),
            ]);

          if (
            !ativo ||
            atual !== versao ||
            auth.currentUser?.uid !== conta.uid
          ) {
            return;
          }

          if (!cadastro.exists()) {
            throw new Error(
              "Seu cadastro não foi encontrado na coleção usuarios."
            );
          }

          if (cadastro.data().tipo !== "psicologo") {
            navigate("/cliente", {
              replace: true,
            });

            return;
          }

          if (!perfil.exists()) {
            throw new Error(
              "Seu perfil não foi encontrado na coleção psicologos."
            );
          }

          setUsuario({
            ...cadastro.data(),

            uid: conta.uid,

            email:
              cadastro.data().email ||
              conta.email ||
              "",
          });

          setProfissional(
            perfil.data()
          );

        } catch (falha) {
          if (
            ativo &&
            atual === versao
          ) {
            setErro(
              falha?.message ||
              "Não foi possível carregar seu perfil."
            );
          }

        } finally {
          if (
            ativo &&
            atual === versao
          ) {
            setCarregando(false);
          }
        }
      },

      () => {
        if (ativo) {
          setUsuario(null);

          setPacienteAgendamento(null);

          setErro(
            "Não foi possível confirmar sua sessão."
          );

          setCarregando(false);
        }
      }
    );

    return () => {
      ativo = false;

      cancelar();
    };

  }, [navigate]);

  // ===================================================
  // AGENDAMENTOS EM TEMPO REAL
  // ===================================================

  useEffect(() => {
    if (!usuario?.uid) return;

    let ativo = true;

    const uid = usuario.uid;

    setCarregandoAgenda(true);

    setErroAgenda("");

    let cancelarEscuta;

    try {
      cancelarEscuta =
        escutarAgendamentosPsicologo(

          lista => {
            if (
              !ativo ||
              auth.currentUser?.uid !== uid
            ) {
              return;
            }

            setAgendamentosReais(lista);

            setCarregandoAgenda(false);

            setErroAgenda("");
          },

          falha => {
            if (
              !ativo ||
              auth.currentUser?.uid !== uid
            ) {
              return;
            }

            setCarregandoAgenda(false);

            setErroAgenda(
              mensagemErroAgendamento(falha)
            );
          }
        );

    } catch (falha) {
      setCarregandoAgenda(false);

      setErroAgenda(
        mensagemErroAgendamento(falha)
      );
    }

    return () => {
      ativo = false;

      cancelarEscuta?.();
    };

  }, [usuario?.uid]);

  // ===================================================
  // IDENTIFICAR CONTA DE TESTE
  // ===================================================

  const contaTeste =
    profissional?.contaTeste === true;

  const podeRegistrar = Boolean(
    contaTeste &&
    profissional?.ativo !== false &&
    usuario?.uid &&
    auth.currentUser?.uid === usuario.uid &&
    auth.currentUser.emailVerified
  );

  // ===================================================
  // ACOMPANHAMENTOS EM TEMPO REAL
  // ===================================================

  const acompanhamento =
    useAcompanhamentosHome(
      podeRegistrar
        ? usuario.uid
        : null
    );

  const acompanhamentosRecebidos =
    acompanhamento.pendentes.filter(
      item =>
        item.destinatarioUid === usuario?.uid &&
        item.solicitadoPor === "paciente"
    );

  const acompanhamentosEnviados =
    acompanhamento.pendentes.filter(
      item =>
        item.solicitadoPorUid === usuario?.uid &&
        item.solicitadoPor === "psicologo"
    );

  // ===================================================
  // PACIENTES AUTORIZADOS
  // ===================================================

  const uidsPacientes = useMemo(() => {
    return [
      ...new Set(
        agendamentosReais
          .map(item => item.pacienteUid)
          .filter(Boolean)
      ),
    ];

  }, [agendamentosReais]);

  // ===================================================
  // RECUPERAR NOMES POR ATENDIMENTO
  // ===================================================

  useEffect(() => {
    if (
      !usuario?.uid ||
      !contaTeste
    ) {
      return;
    }

    let ativo = true;

    const uidProfissional =
      usuario.uid;

    const pendentes =
      uidsPacientes.filter(uid =>
        agendamentosReais.some(
          atendimento =>
            atendimento.pacienteUid === uid &&
            [
              "solicitado",
              "confirmado",
              "concluido",
            ].includes(atendimento.status)
        )
      );

    if (!pendentes.length) return;

    async function carregarNomes() {
      const resultados = [];

      for (
        let i = 0;
        i < pendentes.length;
        i += 10
      ) {
        if (
          !ativo ||
          auth.currentUser?.uid !== uidProfissional
        ) {
          return;
        }

        const lote = await Promise.allSettled(
          pendentes
            .slice(i, i + 10)
            .map(async uid => {
              const candidatos =
                agendamentosReais.filter(
                  atendimento =>
                    atendimento.pacienteUid === uid
                );

              const atendimento =
                candidatos.find(
                  item =>
                    [
                      "confirmado",
                      "concluido",
                    ].includes(item.status)
                ) ||

                candidatos.find(
                  item =>
                    item.status === "solicitado"
                );

              if (!atendimento) {
                return {
                  uid,

                  nome:
                    "Paciente da Elora",
                };
              }

              const registro =
                await lerPacienteDoAtendimento(
                  atendimento
                );

              return {
                uid,

                nome:
                  registro.exists()
                    ? registro.data().nome
                    : "Paciente da Elora",
              };
            })
        );

        resultados.push(...lote);
      }

      if (
        !ativo ||
        auth.currentUser?.uid !== uidProfissional
      ) {
        return;
      }

      setNomesPacientes(anterior => {
        const proximo = {
          ...anterior,
        };

        resultados.forEach(
          (resultado, indice) => {
            const uid =
              pendentes[indice];

            proximo[uid] =
              resultado.status === "fulfilled"

                ? resultado.value.nome ||
                  "Paciente da Elora"

                : "Paciente da Elora";
          }
        );

        return proximo;
      });
    }

    void carregarNomes();

    return () => {
      ativo = false;
    };

  }, [
    usuario?.uid,
    contaTeste,
    uidsPacientes,
    agendamentosReais,
  ]);

  // ===================================================
  // DADOS PROFISSIONAIS
  // ===================================================

  const nomeCompleto =
    usuario?.nome ||
    "Profissional Elora";

  const primeiroNome =
    nomeCompleto.trim().split(/\s+/)[0];

  const verificacao =
    profissional?.statusVerificacao ||
    "pendente";

  const crp =
    profissional?.crp ||
    "Não informado";

  // ===================================================
  // SOLICITAÇÕES DE ATENDIMENTO RECEBIDAS
  //
  // Registros antigos sem solicitadoPor continuam
  // sendo considerados solicitações do paciente.
  // ===================================================

  const solicitacoes = useMemo(() => {
    return agendamentosReais

      .filter(
        item =>
          item.status === "solicitado" &&
          (
            !item.solicitadoPor ||
            item.solicitadoPor === "paciente"
          )
      )

      .sort(compararAgendamentos)

      .map(item => ({
        ...item,

        nome:
          nomesPacientes[item.pacienteUid] ||
          "Paciente da Elora",
      }));

  }, [
    agendamentosReais,
    nomesPacientes,
  ]);

  // ===================================================
  // PROPOSTAS ENVIADAS PELO PSICÓLOGO
  // ===================================================

  const propostasEnviadas = useMemo(() => {
    return agendamentosReais

      .filter(
        item =>
          item.status === "solicitado" &&
          item.solicitadoPor === "psicologo" &&
          item.psicologoUid === usuario?.uid
      )

      .sort(compararAgendamentos)

      .map(item => ({
        ...item,

        nome:
          nomesPacientes[item.pacienteUid] ||
          "Paciente da Elora",
      }));

  }, [
    agendamentosReais,
    nomesPacientes,
    usuario?.uid,
  ]);

  // ===================================================
  // NOTIFICAÇÕES
  // ===================================================

  const totalNotificacoes =
    solicitacoes.length +
    acompanhamentosRecebidos.length;

  // ===================================================
  // AGENDA PRINCIPAL
  //
  // O componente antigo da agenda ainda presume
  // que todo agendamento solicitado veio do paciente.
  //
  // Por isso, propostas enviadas ficam em uma
  // lista separada até receberem uma decisão.
  // ===================================================

  const atendimentosAgenda = useMemo(() => {
    return agendamentosReais.filter(
      item =>
        !(
          item.status === "solicitado" &&
          item.solicitadoPor === "psicologo"
        )
    );

  }, [agendamentosReais]);

  // ===================================================
  // ATENDIMENTOS DA SEMANA
  // ===================================================

  const atendimentosResumo = useMemo(() => {
    const hoje =
      hojeSaoPaulo();

    return agendamentosReais

      .filter(
        item =>
          item.status === "confirmado"
      )

      .filter(item => {
        const diferenca = diferencaDias(
          item.data,
          hoje
        );

        return (
          diferenca >= 0 &&
          diferenca < 7
        );
      })

      .map(item => ({
        ...item,

        paciente:
          nomesPacientes[item.pacienteUid] ||
          "Paciente da Elora",

        formato:
          item.modalidade === "online"
            ? "Online"
            : "Presencial",
      }))

      .sort(compararAgendamentos);

  }, [
    agendamentosReais,
    nomesPacientes,
  ]);

  // ===================================================
  // PACIENTES RELACIONADOS
  // ===================================================

  const pacientesRelacionados = useMemo(() => {
    return Array.from(
      new Map(
        agendamentosReais

          .filter(
            atendimento =>
              [
                "solicitado",
                "confirmado",
                "concluido",
              ].includes(atendimento.status)
          )

          .sort(
            (a, b) =>
              Number(a.status !== "solicitado") -
              Number(b.status !== "solicitado")
          )

          .map(atendimento => [
            atendimento.pacienteUid,

            {
              id:
                atendimento.pacienteUid,

              uid:
                atendimento.pacienteUid,

              nome:
                nomesPacientes[
                  atendimento.pacienteUid
                ] ||
                "Paciente da Elora",

              status:
                atendimento.status === "solicitado"
                  ? "solicitacoes"
                  : "recentes",

              atendimentoAceito:
                atendimento.status !== "solicitado",

              agendamentoOrigemId:
                atendimento.status !== "solicitado"
                  ? atendimento.id
                  : null,
            },
          ])
      ).values()
    );

  }, [
    agendamentosReais,
    nomesPacientes,
  ]);

  // ===================================================
  // VALIDAR AGENDAMENTO PROFISSIONAL
  // ===================================================

  const vinculoAgendamento =
    pacienteAgendamento

      ? acompanhamento.ativos.find(
          item =>
            item.id ===
              pacienteAgendamento.acompanhamentoId &&

            item.pacienteUid ===
              pacienteAgendamento.uid &&

            item.psicologoUid === usuario?.uid &&

            item.status === "ativo"
        )

      : null;

  const pacienteParaModal =
    pacienteAgendamento

      ? {
          ...pacienteAgendamento,

          vinculoAtivo:
            acompanhamento.pronto &&
            Boolean(vinculoAgendamento),

          acompanhamento:
            vinculoAgendamento || null,
        }

      : null;

  function abrirAgendamentoPaciente(paciente) {
    if (
      !podeRegistrar ||
      !acompanhamento.pronto ||
      !paciente?.vinculoAtivo ||
      !paciente.identidadeDisponivel ||
      !paciente.acompanhamentoId
    ) {
      setMensagemAcao(
        "Não foi possível confirmar o acompanhamento deste paciente."
      );

      return;
    }

    const vinculo =
      acompanhamento.ativos.find(
        item =>
          item.id === paciente.acompanhamentoId &&
          item.pacienteUid === paciente.uid &&
          item.psicologoUid === usuario.uid &&
          item.status === "ativo"
      );

    if (!vinculo) {
      setMensagemAcao(
        "O paciente não possui um acompanhamento ativo com você."
      );

      return;
    }

    setMensagemAcao("");

    setPacienteAgendamento({
      ...paciente,

      acompanhamento:
        vinculo,
    });
  }

  // ===================================================
  // AVALIAÇÃO MÉDIA REAL
  // ===================================================

  const avaliacaoMedia = useAvaliacaoMedia(
    podeRegistrar
      ? usuario.uid
      : null,

    secao === "painel"
  );

  const notaProfissional =
    avaliacaoMedia?.media != null

      ? `${avaliacaoMedia.media.toLocaleString(
          "pt-BR",
          {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }
        )}/5`

      : "—";

  const detalheAvaliacao =
    !podeRegistrar

      ? "Indisponível"

      : avaliacaoMedia?.erro

        ? "Não foi possível consultar as avaliações"

        : !avaliacaoMedia

          ? "Consultando avaliações..."

          : avaliacaoMedia.quantidade === 0

            ? "Nenhuma avaliação recebida"

            : avaliacaoMedia.quantidade === 1

              ? "1 avaliação recebida"

              : `${avaliacaoMedia.quantidade} avaliações recebidas`;

  // ===================================================
  // REGISTROS PÓS-ATENDIMENTO
  // ===================================================

  const concluidos = useMemo(() => {
    return agendamentosReais

      .filter(
        item =>
          item.status === "concluido" &&
          item.psicologoUid === usuario?.uid
      )

      .sort(
        (a, b) =>
          compararAgendamentos(b, a)
      );

  }, [
    agendamentosReais,
    usuario?.uid,
  ]);

  const paginacaoRegistros = usePaginacao(concluidos);


  const avaliacoes =
    useAvaliacoesAtendimentos(
      podeRegistrar
        ? usuario?.uid
        : null,

      "psicologo",

      concluidos
    );

  const atendimentoAvaliacao =
    podeRegistrar

      ? concluidos.find(
          item =>
            item.id === avaliacaoId
        )

      : null;

  // ===================================================
  // INDICADORES PROFISSIONAIS
  // ===================================================

  const registrosEnviados =
    concluidos

      .map(
        item =>
          avaliacoes.porId[item.id]
      )

      .filter(
        item =>
          item?.estado === "enviado"
      );

  const comparecimentos =
    registrosEnviados.filter(
      item =>
        [
          "presente",
          "atraso",
          "ausente",
        ].includes(item.comparecimento)
    );

  const taxaComparecimento =
    comparecimentos.length

      ? Math.round(
          (
            comparecimentos.filter(
              item =>
                item.comparecimento !== "ausente"
            ).length /
            comparecimentos.length
          ) * 100
        )

      : null;

  const realizados =
    registrosEnviados.filter(
      item =>
        ["normal", "parcial"].includes(
          item.resultadoSessao
        )
    ).length;

  // ===================================================
  // PROGRESSO DO PERFIL
  // ===================================================

  const perfilCampos = [
    Boolean(usuario?.nome),

    Boolean(usuario?.email),

    Boolean(
      profissional?.crp &&
      profissional.crp !== "TESTE"
    ),

    Boolean(profissional?.biografia),

    Array.isArray(profissional?.especialidades) &&
      profissional.especialidades.length > 0,

    Array.isArray(profissional?.abordagens) &&
      profissional.abordagens.length > 0,

    Array.isArray(profissional?.modalidades) &&
      profissional.modalidades.length > 0,

    Boolean(profissional?.fotoURL),
  ];

  const progressoPerfil = Math.round(
    (
      perfilCampos.filter(Boolean).length /
      perfilCampos.length
    ) * 100
  );

  // ===================================================
  // NAVEGAÇÃO
  // ===================================================

  function irPara(
    destino,
    aba = "atendimentos"
  ) {
    if (destino === "agenda") {
      setAbaAgenda(aba);
    }

    setSecao(destino);

    setMenuContaAberto(false);

    setNotificacoesAbertas(false);

    setMensagemAcao("");
  }

  // ===================================================
  // ACEITAR OU RECUSAR SOLICITAÇÃO RECEBIDA
  // ===================================================

  async function tratarSolicitacao(
    id,
    decisao
  ) {
    if (
      !podeRegistrar ||
      acaoId ||
      !["aceita", "recusada"].includes(decisao)
    ) {
      return;
    }

    const uid = usuario.uid;

    const atendimento =
      solicitacoes.find(
        item => item.id === id
      );

    if (
      !atendimento ||
      atendimento.psicologoUid !== uid ||
      atendimento.status !== "solicitado" ||
      atendimento.solicitadoPor === "psicologo"
    ) {
      setErroAgenda(
        "Esta solicitação não está disponível para sua decisão."
      );

      return;
    }

    if (
      decisao === "recusada" &&
      !window.confirm(
        "Recusar esta solicitação de atendimento?"
      )
    ) {
      return;
    }

    setAcaoId(id);

    setErroAgenda("");

    setMensagemAcao("");

    try {
      if (decisao === "aceita") {
        await aceitarSolicitacao(id);

        if (auth.currentUser?.uid === uid) {
          setMensagemAcao(
            "Solicitação confirmada! O horário foi reservado e o paciente será atualizado automaticamente."
          );
        }

      } else {
        await recusarSolicitacao(id);

        if (auth.currentUser?.uid === uid) {
          setMensagemAcao(
            "Solicitação recusada. O paciente verá a alteração em Meus Atendimentos."
          );
        }
      }

    } catch (falha) {
      if (auth.currentUser?.uid === uid) {
        setErroAgenda(
          mensagemErroAgendamento(falha)
        );
      }

    } finally {
      setAcaoId(null);
    }
  }

  // ===================================================
  // CANCELAR PROPOSTA ENVIADA
  // ===================================================

  async function cancelarProposta(id) {
    if (
      !podeRegistrar ||
      acaoId
    ) {
      return;
    }

    const uid = usuario.uid;

    const proposta =
      propostasEnviadas.find(
        item => item.id === id
      );

    if (
      !proposta ||
      proposta.status !== "solicitado" ||
      proposta.psicologoUid !== uid ||
      proposta.solicitadoPor !== "psicologo"
    ) {
      return;
    }

    if (
      !window.confirm(
        "Cancelar esta proposta de atendimento?"
      )
    ) {
      return;
    }

    setAcaoId(id);

    setErroAgenda("");

    setMensagemAcao("");

    try {
      await cancelarAgendamento(id);

      if (auth.currentUser?.uid === uid) {
        setMensagemAcao(
          "Proposta cancelada. O paciente será atualizado automaticamente."
        );
      }

    } catch (falha) {
      if (auth.currentUser?.uid === uid) {
        setErroAgenda(
          mensagemErroAgendamento(falha)
        );
      }

    } finally {
      setAcaoId(null);
    }
  }

  // ===================================================
  // ENCERRAR SESSÃO
  // ===================================================

  async function sair() {
    try {
      await signOut(auth);

      navigate("/login/psicologo", {
        replace: true,
      });

    } catch {
      setMensagemAcao(
        "Não foi possível encerrar sua sessão."
      );
    }
  }

  // ===================================================
  // CARREGAMENTO
  // ===================================================

  if (carregando) {
    return (
      <main className="ps-root ps-estado">

        <div className="ps-carregando" />

        <p>
          Carregando sua área profissional...
        </p>

      </main>
    );
  }

  if (
    erro ||
    !usuario ||
    !profissional
  ) {
    return (
      <main className="ps-root ps-estado">

        <img
          src="/images/logo-elora.png"
          alt="Elora"
          width="72"
        />

        <h1>
          Não foi possível abrir seu painel.
        </h1>

        <p>
          {erro ||
            "Não encontramos os dados necessários para acessar a conta."}
        </p>

        <button
          type="button"
          className="ps-botao-primario"
          onClick={sair}
        >
          Voltar ao login
        </button>

      </main>
    );
  }

  // ===================================================
  // INTERFACE PRINCIPAL
  // ===================================================

  return (
    <div className="ps-root">

      {/* ===============================================
          BARRA SUPERIOR
          =============================================== */}

      <header className="ps-topbar">

        <Link
          to="/psicologo"
          className="ps-marca"
          onClick={() => irPara("painel")}
        >

          <img
            src="/images/logo-elora.png"
            alt=""
          />

          <span>elora</span>

        </Link>

        {/* NAVEGAÇÃO SUPERIOR */}

        <nav
          className="ps-nav-superior"
          aria-label="Navegação profissional"
        >

          {[
            ["painel", "Início", "home"],
            ["agenda", "Agenda", "calendar"],
            ["pacientes", "Pacientes", "users"],
            ["relatorios", "Relatórios", "chart"],
          ].map(([id, titulo, icone]) => (

            <button
              key={id}
              type="button"
              className={
                secao === id
                  ? "ativo"
                  : ""
              }
              onClick={() => irPara(id)}
            >

              <Icone
                nome={icone}
                tamanho={22}
              />

              {titulo}

            </button>

          ))}

        </nav>

        <div className="ps-topbar-acoes">

          {/* NOTIFICAÇÕES */}

          <div className="ps-menu-ancora">

            <button
              type="button"
              className="ps-icone-topo"
              aria-label={`Notificações: ${totalNotificacoes} pendentes`}
              aria-expanded={notificacoesAbertas}
              onClick={() => {
                setNotificacoesAbertas(
                  valor => !valor
                );

                setMenuContaAberto(false);
              }}
            >

              <Icone
                nome="bell"
                tamanho={23}
              />

              {totalNotificacoes > 0 && (
                <span className="ps-bolinha" />
              )}

            </button>

            {notificacoesAbertas && (

              <div className="ps-popover">

                <strong>
                  Notificações
                </strong>

                {solicitacoes.length > 0 && (

                  <>

                    <p>
                      {solicitacoes.length} solicitação(ões)
                      de atendimento aguardando resposta.
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        irPara("solicitacoes")
                      }
                    >
                      <Icone
                        nome="calendar"
                        tamanho={17}
                      />

                      Ver atendimentos
                    </button>

                  </>

                )}

                {acompanhamentosRecebidos.length > 0 && (

                  <>

                    <p>
                      {acompanhamentosRecebidos.length} nova(s)
                      solicitação(ões) de acompanhamento.
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        irPara("pacientes")
                      }
                    >

                      <Icone
                        nome="users"
                        tamanho={17}
                      />

                      Ver em Meus Pacientes

                    </button>

                  </>

                )}

                {acompanhamento.erro && (
                  <p>
                    Não foi possível verificar
                    as notificações de acompanhamento.
                  </p>
                )}

                {totalNotificacoes === 0 &&
                  !acompanhamento.erro && (

                    <p>
                      {podeRegistrar &&
                        !acompanhamento.pronto

                        ? "Consultando notificações..."

                        : "Nenhuma nova notificação."}
                    </p>

                  )}

              </div>

            )}

          </div>

          {/* MENU DA CONTA */}

          <div className="ps-menu-ancora">

            <button
              type="button"
              className="ps-perfil-botao"
              aria-label="Abrir menu da conta"
              aria-expanded={menuContaAberto}
              onClick={() => {
                setMenuContaAberto(
                  valor => !valor
                );

                setNotificacoesAbertas(false);
              }}
            >

              <span className="ps-mini-avatar">
                {iniciais(nomeCompleto)}
              </span>

              <Icone
                nome="chevron"
                tamanho={16}
              />

            </button>

            {menuContaAberto && (

              <div className="ps-popover ps-popover-conta">

                <strong>
                  {nomeCompleto}
                </strong>

                <p>
                  {usuario.email}
                </p>

                <button
                  type="button"
                  onClick={() => irPara("perfil")}
                >

                  <Icone
                    nome="user"
                    tamanho={17}
                  />

                  Meu perfil

                </button>

                <button
                  type="button"
                  onClick={sair}
                >

                  <Icone
                    nome="logout"
                    tamanho={17}
                  />

                  Sair

                </button>

              </div>

            )}

          </div>

        </div>

      </header>

      {/* ===============================================
          LAYOUT PRINCIPAL
          =============================================== */}

      <div className="ps-layout">

        {/* MENU LATERAL */}

        <aside className="ps-sidebar" ref={acompanharLateral}>

          <div className="ps-identidade">

            <div className="ps-foto-wrapper">

              {profissional.fotoURL ? (

                <img
                  src={profissional.fotoURL}
                  alt={`Foto de ${nomeCompleto}`}
                  className="ps-foto"
                />

              ) : (

                <div className="ps-foto ps-foto-placeholder">
                  {iniciais(nomeCompleto)}
                </div>

              )}

              <button
                type="button"
                className="ps-editar-foto"
                aria-label="Ver perfil"
                onClick={() => irPara("perfil")}
              >

                <Icone
                  nome="edit"
                  tamanho={15}
                />

              </button>

            </div>

            <strong className="ps-nome">
              {nomeCompleto}
            </strong>

            <span className="ps-crp">
              CRP {crp}
            </span>

            <div className="ps-simbolo-identidade">

              <img
                src="/images/logo-elora.png"
                alt=""
              />

              <span>│ Ψ</span>

            </div>

            <span
              className={`ps-selo ${
                ["aprovado", "verificado"].includes(
                  verificacao
                ) &&
                !contaTeste

                  ? "aprovado"

                  : ""
              }`}
            >

              <Icone
                nome={contaTeste ? "info" : "shield"}
                tamanho={17}
              />

              {contaTeste

                ? "Conta de teste"

                : ["aprovado", "verificado"].includes(
                    verificacao
                  )

                  ? "Profissional verificado"

                  : "Verificação pendente"}

            </span>

          </div>

          {/* ITENS DO MENU */}

          <nav
            className="ps-menu-lateral"
            aria-label="Menu do psicólogo"
          >

            {MENU.map(item => {
              const total =
                item.id === "solicitacoes"

                  ? solicitacoes.length

                  : item.id === "pacientes"

                    ? acompanhamentosRecebidos.length

                    : 0;

              return (

                <button
                  key={item.id}
                  type="button"
                  className={
                    secao === item.id
                      ? "ativo"
                      : ""
                  }
                  onClick={() =>
                    irPara(item.id)
                  }
                >

                  <Icone
                    nome={item.icone}
                    tamanho={23}
                  />

                  <span>
                    {item.titulo}
                  </span>

                  {total > 0 && (

                    <span className="ps-contador">
                      {total}
                    </span>

                  )}

                </button>

              );
            })}

          </nav>

          {/* SUPORTE */}

          <div className="ps-ajuda">

            <Icone
              nome="headset"
              tamanho={29}
            />

            <div>

              <strong>
                Precisa de ajuda?
              </strong>

              <p>
                Suporte profissional Elora
              </p>

            </div>

            <button
              type="button"
              onClick={() =>
                irPara("suporte")
              }
            >
              Contato
            </button>

          </div>

        </aside>

        {/* =============================================
            CONTEÚDO PRINCIPAL
            ============================================= */}

        <main className="ps-main">

          {/* CABEÇALHO E PLANTÃO */}

          <section
            className={`ps-bem-vindo ${
              secao === "painel"
                ? "ps-com-plantao"
                : ""
            }`}
          >

            <span
              className="ps-traco"
              aria-hidden="true"
            />

            <div>

              <h1>

                {secao === "painel" ? (

                  <>
                    Bem-vindo(a),{" "}

                    <em>
                      {primeiroNome}!
                    </em>
                  </>

                ) : (

                  MENU.find(
                    item =>
                      item.id === secao
                  )?.titulo || "Suporte"

                )}

              </h1>

              {/* SUBABAS DA AGENDA */}

              {secao === "agenda" ? (

                <div
                  className="ps-subabas-agenda"
                  role="group"
                  aria-label="Seções da minha agenda"
                >

                  <button
                    type="button"
                    className={`ps-subaba ${
                      abaAgenda === "atendimentos"
                        ? "ativa"
                        : ""
                    }`}
                    aria-pressed={
                      abaAgenda === "atendimentos"
                    }
                    aria-controls="ps-agenda-atendimentos"
                    onClick={() =>
                      setAbaAgenda("atendimentos")
                    }
                  >

                    <Icone
                      nome="calendar"
                      tamanho={22}
                    />

                    Atendimentos

                  </button>

                  <button
                    type="button"
                    className={`ps-subaba ${
                      abaAgenda === "horarios"
                        ? "ativa"
                        : ""
                    }`}
                    aria-pressed={
                      abaAgenda === "horarios"
                    }
                    aria-controls="ps-agenda-horarios"
                    onClick={() =>
                      setAbaAgenda("horarios")
                    }
                  >

                    <Icone
                      nome="clock"
                      tamanho={22}
                    />

                    Meus horários

                  </button>

                </div>

              ) : (

                <p>
                  {secao === "painel"

                    ? "Aqui está um resumo da sua atuação na Elora."

                    : "Seu espaço profissional, organizado em um só lugar."}
                </p>

              )}

            </div>

            {/* PLANTÃO PSICOLÓGICO */}

            {podeRegistrar && (

              <PlantaoPsicologico
                key={usuario.uid}
                uid={usuario.uid}
                visivel={secao === "painel"}
              />

            )}

          </section>

          {/* AVISO DA BETA */}

          {contaTeste && (

            <div
              className="ps-aviso-teste"
              role="status"
            >

              <Icone
                nome="info"
                tamanho={18}
              />

              <span>

                <strong>
                  Modo de teste:
                </strong>{" "}

                Solicitações, acompanhamentos
                e agenda utilizam dados do Firebase.
                Não utilize dados clínicos reais
                nesta fase.

              </span>

            </div>

          )}

          {/* AVISO DE VERIFICAÇÃO */}

          {!contaTeste &&
            !["aprovado", "verificado"].includes(
              verificacao
            ) && (

              <div className="ps-aviso-pendente">

                <Icone
                  nome="shield"
                  tamanho={17}
                />

                <span>
                  CRP com verificação pendente.
                  O acesso ao painel não representa
                  aprovação profissional.
                </span>

              </div>

            )}

          {erroAgenda && (

            <p
              className="ps-feedback"
              role="alert"
            >
              {erroAgenda}
            </p>

          )}

          {mensagemAcao && (

            <div
              className="ps-feedback"
              role="status"
            >

              <Icone
                nome="info"
                tamanho={18}
              />

              {mensagemAcao}

            </div>

          )}

          {/* ===========================================
              PAINEL PRINCIPAL
              =========================================== */}

          {secao === "painel" ? (

            <>

              {/* INDICADORES */}

              <div className="ps-metricas">

                <CardMetrica
                  icone="calendar"
                  valor={
                    carregandoAgenda || erroAgenda

                      ? "—"

                      : String(
                          atendimentosResumo.length
                        )
                  }
                  titulo="Atendimentos na semana"
                />

                <CardMetrica
                  icone="star"
                  valor={notaProfissional}
                  titulo="Avaliação média"
                  detalhe={detalheAvaliacao}
                />

                {podeRegistrar && (

                  <>

                    <CardMetrica
                      icone="file"
                      valor={
                        carregandoAgenda || erroAgenda

                          ? "—"

                          : String(
                              avaliacoes.pendentes
                            )
                      }
                      titulo="Registros pendentes"
                      detalhe={
                        avaliacoes.naoVerificados

                          ? `${avaliacoes.naoVerificados} ainda não verificados`

                          : "Histórico carregado"
                      }
                    />

                    <CardMetrica
                      icone="check"
                      valor={
                        taxaComparecimento === null

                          ? "—"

                          : `${taxaComparecimento}%`
                      }
                      titulo="Taxa de comparecimento"
                      detalhe={`Base: ${comparecimentos.length} registros confirmados`}
                    />

                  </>

                )}

              </div>

              {/* AGENDA E SOLICITAÇÕES */}

              <div className="ps-dois-paineis">

                <section
                  className="ps-card ps-card-agenda"
                  id="ps-agenda"
                >

                  <div className="ps-card-titulo">

                    <h2>

                      <Icone
                        nome="calendar"
                        tamanho={28}
                      />

                      Agenda da Semana

                    </h2>

                    <button
                      type="button"
                      onClick={() =>
                        irPara("agenda")
                      }
                    >

                      Ver agenda completa

                      <Icone
                        nome="arrow"
                        tamanho={17}
                      />

                    </button>

                  </div>

                  <ResumoAgenda
                    atendimentos={
                      atendimentosResumo
                    }
                  />

                </section>

                <section
                  className="ps-card ps-card-solicitacoes"
                  id="ps-solicitacoes"
                >

                  <div className="ps-card-titulo">

                    <h2>

                      <Icone
                        nome="userPlus"
                        tamanho={28}
                      />

                      Solicitações Recentes

                    </h2>

                    <button
                      type="button"
                      onClick={() =>
                        irPara("solicitacoes")
                      }
                    >

                      Ver todas

                      <Icone
                        nome="arrow"
                        tamanho={17}
                      />

                    </button>

                  </div>

                  <ResumoSolicitacoes
                    solicitacoes={
                      solicitacoes.slice(0, 5)
                    }
                    emAcao={acaoId}
                    onDecisao={tratarSolicitacao}
                  />

                </section>

              </div>

              {/* ACOMPANHAMENTOS REAIS */}

              {podeRegistrar && (

                <ResumoAcompanhamentos
                  acompanhamento={acompanhamento}
                  recebidas={acompanhamentosRecebidos}
                  enviadas={acompanhamentosEnviados}
                  onAbrir={() =>
                    irPara("pacientes")
                  }
                />

              )}

              {/* PROGRESSO DO PERFIL */}

              <section className="ps-card ps-perfil-wide">

                <div className="ps-card-titulo">

                  <h2>

                    <Icone
                      nome="user"
                      tamanho={27}
                    />

                    Perfil Profissional

                  </h2>

                </div>

                <div
                  className="ps-perfil-progresso"
                  aria-label={`Perfil profissional ${progressoPerfil}% preenchido`}
                >

                  <div
                    className="ps-barra"
                    role="progressbar"
                    aria-valuenow={progressoPerfil}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >

                    <span
                      style={{
                        width:
                          `${progressoPerfil}%`,
                      }}
                    />

                  </div>

                  <strong>
                    {progressoPerfil}%
                  </strong>

                </div>

                <button
                  type="button"
                  className="ps-texto-acao"
                  onClick={() =>
                    irPara("perfil")
                  }
                >

                  Visualizar meu perfil profissional

                  <Icone
                    nome="right"
                    tamanho={17}
                  />

                </button>

              </section>

              {/* AÇÕES RÁPIDAS */}

              <section className="ps-card ps-acoes-rapidas">

                <div className="ps-card-titulo">

                  <h2>

                    <Icone
                      nome="bolt"
                      tamanho={27}
                    />

                    Ações Rápidas

                  </h2>

                </div>

                <div className="ps-acoes-grade">

                  {[
                    [
                      "agenda",
                      "Visualizar agenda",
                      "calendar",
                    ],

                    [
                      "pacientes",
                      "Buscar paciente",
                      "userPlus",
                    ],

                    [
                      "relatorios",
                      "Criar relatório",
                      "file",
                    ],

                    [
                      "perfil",
                      "Ver perfil profissional",
                      "user",
                    ],
                  ].map(([id, titulo, icone]) => (

                    <button
                      type="button"
                      key={id}
                      onClick={() =>
                        irPara(id)
                      }
                    >

                      <span className="ps-acao-icone">

                        <Icone
                          nome={icone}
                          tamanho={24}
                        />

                      </span>

                      <span className="ps-acao-texto">
                        {titulo}
                      </span>

                      <Icone
                        nome="right"
                        tamanho={17}
                        className="ps-acao-seta"
                      />

                    </button>

                  ))}

                </div>

              </section>

            </>

          ) : secao === "agenda" ? (

            /* =========================================
               MINHA AGENDA
               ========================================= */

            <>

              <div
                id="ps-agenda-atendimentos"
                className="ps-subaba-conteudo"
                hidden={
                  abaAgenda !== "atendimentos"
                }
              >

                {/* PROPOSTAS AGUARDANDO O PACIENTE */}

                {propostasEnviadas.length > 0 && (

                  <section className="ps-card ps-pagina-interna">

                    <div className="ps-card-titulo">

                      <h2>

                        <Icone
                          nome="send"
                          tamanho={23}
                        />

                        Propostas aguardando confirmação

                      </h2>

                    </div>

                    <p className="ps-nota-interna">
                      Estas sessões serão incluídas
                      na agenda principal após a decisão
                      do paciente.
                    </p>

                    <PropostasEnviadas
                      propostas={propostasEnviadas}
                      emAcao={acaoId}
                      onCancelar={cancelarProposta}
                    />

                  </section>

                )}

                <AgendaPsicologo
                  atendimentos={atendimentosAgenda}
                  nomesPacientes={nomesPacientes}
                  aoAceitar={id =>
                    tratarSolicitacao(id, "aceita")
                  }
                  aoRecusar={id =>
                    tratarSolicitacao(id, "recusada")
                  }
                  emAcao={acaoId}
                  carregando={carregandoAgenda}
                />

              </div>

              {/* MEUS HORÁRIOS */}

              <div
                id="ps-agenda-horarios"
                className="ps-subaba-conteudo"
                hidden={
                  abaAgenda !== "horarios"
                }
              >

                {podeRegistrar ? (

                  <DisponibilidadePsicologo
                    psicologoUid={usuario.uid}
                  />

                ) : (

                  <div
                    className="ps-aviso-pendente"
                    role="status"
                  >

                    <Icone
                      nome="info"
                      tamanho={17}
                    />

                    <span>
                      A configuração de horários exige
                      uma conta de teste ativa com
                      e-mail confirmado.
                    </span>

                  </div>

                )}

              </div>

            </>

          ) : secao === "solicitacoes" ? (

            /* =========================================
               SOLICITAÇÕES
               ========================================= */

            <>

              {/* ATENDIMENTOS RECEBIDOS */}

              <section className="ps-card ps-pagina-interna">

                <div className="ps-card-titulo">

                  <h2>

                    <Icone nome="userPlus" />

                    Solicitações de atendimento

                  </h2>

                </div>

                <p className="ps-nota-interna">
                  Atendimentos solicitados por pacientes
                  que aguardam sua confirmação.
                </p>

                {carregandoAgenda && (

                  <p className="ps-nota-interna">
                    Consultando solicitações...
                  </p>

                )}

                <ResumoSolicitacoes
                  solicitacoes={solicitacoes}
                  emAcao={acaoId}
                  onDecisao={tratarSolicitacao}
                />

              </section>

              {/* ATENDIMENTOS ENVIADOS */}

              <section className="ps-card ps-pagina-interna">

                <div className="ps-card-titulo">

                  <h2>

                    <Icone nome="send" />

                    Propostas de atendimento enviadas

                  </h2>

                </div>

                <p className="ps-nota-interna">
                  Sessões propostas por você e que
                  aguardam a confirmação do paciente.
                </p>

                <PropostasEnviadas
                  propostas={propostasEnviadas}
                  emAcao={acaoId}
                  onCancelar={cancelarProposta}
                />

              </section>

              {/* SOLICITAÇÕES DE ACOMPANHAMENTO */}

              {podeRegistrar && (

                <ResumoAcompanhamentos
                  acompanhamento={acompanhamento}
                  recebidas={acompanhamentosRecebidos}
                  enviadas={acompanhamentosEnviados}
                  onAbrir={() =>
                    irPara("pacientes")
                  }
                />

              )}

            </>

          ) : secao === "registros" ? (

            /* =========================================
               PÓS-ATENDIMENTO
               ========================================= */

            <section className="ps-card ps-pagina-interna">

              <div className="ps-card-titulo">

                <h2>

                  <Icone nome="file" />

                  Registros pós-atendimento

                </h2>

              </div>

              <p className="ps-nota-interna">
                Registro de comparecimento, resultado
                e continuidade, sem avaliação por estrelas.
                Utilize somente dados fictícios.
              </p>

              {!podeRegistrar ? (

                <CartaoVazio
                  titulo="Registro indisponível"
                  texto="Disponível para profissionais autorizados da BETA, com e-mail confirmado."
                />

              ) : carregandoAgenda ? (

                <p role="status">
                  Carregando atendimentos...
                </p>

              ) : erroAgenda ? (

                <p role="alert">
                  Não foi possível confirmar o
                  histórico de atendimentos.
                </p>

              ) : !concluidos.length ? (

                <CartaoVazio
                  titulo="Nenhum atendimento concluído"
                  texto="Os registros serão disponibilizados após a conclusão definitiva."
                />

              ) : (

                <>

                  <p
                    className="ps-nota-interna"
                    role="status"
                  >
                    {avaliacoes.enviados} registrados
                    {" · "}
                    {avaliacoes.pendentes} pendentes
                    {" · "}
                    {avaliacoes.naoVerificados} não verificados.
                    {" "}
                    {realizados} realizados normalmente
                    ou parcialmente, entre os registros
                    confirmados.
                  </p>

                  <div className="ps-solicitacoes-lista">

                    {paginacaoRegistros.itens.map(item => {
                      const registro =
                        avaliacoes.porId[item.id];

                      const nome =
                        nomesPacientes[item.pacienteUid] ||
                        "Paciente da Elora";

                      const enviado =
                        registro?.estado === "enviado";

                      const presenca = {
                        presente:
                          "Compareceu no horário",

                        atraso:
                          "Compareceu com atraso",

                        ausente:
                          "Não compareceu",

                      }[registro?.comparecimento];

                      const resultado = {
                        normal:
                          "Realizado normalmente",

                        parcial:
                          "Realizado parcialmente",

                        problema_tecnico:
                          "Problema técnico",

                        nao_realizado_ausencia:
                          "Não realizado por ausência",

                        outro:
                          "Não realizado por outro motivo",

                      }[registro?.resultadoSessao];

                      return (

                        <article
                          className="ps-solicitacao"
                          key={item.id}
                          style={{
                            flexWrap: "wrap",
                          }}
                        >

                          <span className="ps-solicitacao-avatar">
                            {iniciais(nome)}
                          </span>

                          <div className="ps-solicitacao-info">

                            <strong>
                              {nome}
                            </strong>

                            <span>
                              {formatarData(item.data)}
                              {" · "}
                              {item.hora}
                              {" · "}
                              {item.modalidade === "online"
                                ? "Online"
                                : "Presencial"}
                            </span>

                            {enviado && (

                              <span>

                                {[presenca, resultado]
                                  .filter(Boolean)
                                  .join(" · ")}

                              </span>

                            )}

                          </div>

                          <div className="ps-solicitacao-acoes">

                            {enviado ? (

                              <span>
                                Registro concluído
                              </span>

                            ) : (

                              <button
                                type="button"
                                className="ps-aceitar"
                                onClick={() =>
                                  setAvaliacaoId(item.id)
                                }
                              >

                                <Icone
                                  nome="file"
                                  tamanho={16}
                                />

                                {registro?.estado === "pendente"

                                  ? "Preencher registro"

                                  : "Consultar registro"}

                              </button>

                            )}

                          </div>

                        </article>

                      );
                    })}

                  </div>

                  <Paginacao
                    controle={paginacaoRegistros}
                    rotulo="registros"
                  />

                </>

              )}

            </section>

          ) : secao === "pacientes" ? (

            /* =========================================
               MEUS PACIENTES
               ========================================= */

            <PacientesPsicologo
              key={usuario.uid}

              pacientesRelacionados={
                pacientesRelacionados
              }

              onAgendarPaciente={
                podeRegistrar &&
                acompanhamento.pronto

                  ? abrirAgendamentoPaciente

                  : undefined
              }
            />

          ) : secao === "perfil" ? (

            /* =========================================
               PERFIL PROFISSIONAL
               ========================================= */

            <section className="ps-card ps-pagina-interna">

              <div className="ps-card-titulo">

                <h2>

                  <Icone nome="user" />

                  Perfil Profissional

                </h2>

              </div>

              <div className="ps-dados-perfil">

                <div>
                  <span>Nome</span>

                  <strong>
                    {nomeCompleto}
                  </strong>
                </div>

                <div>
                  <span>E-mail</span>

                  <strong>
                    {usuario.email}
                  </strong>
                </div>

                <div>
                  <span>CRP</span>

                  <strong>
                    {crp}
                  </strong>
                </div>

                <div>
                  <span>Verificação</span>

                  <strong>
                    {verificacao}
                  </strong>
                </div>

                <div>
                  <span>Conta de teste</span>

                  <strong>
                    {contaTeste
                      ? "Sim"
                      : "Não"}
                  </strong>
                </div>

                <div>
                  <span>Perfil preenchido</span>

                  <strong>
                    {progressoPerfil}%
                  </strong>
                </div>

              </div>

              <p className="ps-nota-interna">
                Os dados são consultados no Firestore.
                A edição do perfil e a validação
                administrativa do CRP serão tratadas
                separadamente.
              </p>

            </section>

          ) : secao === "configuracoes" ? (

            /* =========================================
               CONFIGURAÇÕES
               ========================================= */

            <section className="ps-card ps-pagina-interna">

              <div className="ps-card-titulo">

                <h2>

                  <Icone nome="settings" />

                  Configurações e Disponibilidade

                </h2>

              </div>

              <p className="ps-nota-interna">

                {podeRegistrar

                  ? "Configure os dias, horários, duração e intervalos na aba Minha Agenda."

                  : "A configuração de disponibilidade exige uma conta de teste ativa com e-mail confirmado."}

              </p>

              {podeRegistrar && (

                <button
                  type="button"
                  className="ps-texto-acao"
                  onClick={() =>
                    irPara("agenda", "horarios")
                  }
                >

                  Gerenciar disponibilidade

                  <Icone
                    nome="right"
                    tamanho={17}
                  />

                </button>

              )}

            </section>

          ) : secao === "relatorios" ? (

            /* =========================================
               RELATÓRIOS
               ========================================= */

            <RelatoriosPsicologo
              psicologoUid={usuario.uid}
              nomeProfissional={nomeCompleto}
              crp={crp}
            />

          ) : (

            /* =========================================
               PRONTUÁRIOS E SUPORTE
               ========================================= */

            <section className="ps-card ps-pagina-interna ps-em-breve">

              <Icone
                nome={
                  secao === "prontuarios"
                    ? "file"
                    : "headset"
                }
                tamanho={44}
              />

              <h2>
                {secao === "prontuarios"
                  ? "Prontuários"
                  : "Suporte"}
              </h2>

              <p>

                {secao === "prontuarios"

                  ? "Área reservada para a futura gestão segura de prontuários. Nenhum dado clínico deve ser criado ou armazenado nesta demonstração."

                  : "O canal de suporte será configurado futuramente."}

              </p>

            </section>

          )}

          {/* ===========================================
              RODAPÉ
              =========================================== */}

          <footer className="ps-rodape">

            <span className="ps-rodape-identidade">

              Elora · Área Profissional

              {contaTeste &&
                " · Ambiente de testes"}

            </span>

            <FeedbackElora />

          </footer>

        </main>

      </div>

      {/* ===============================================
          MODAL DE REGISTRO PÓS-ATENDIMENTO
          =============================================== */}

      {atendimentoAvaliacao &&

        createPortal(

          <AvaliacaoAtendimento
            perfil="psicologo"

            atendimento={{
              ...atendimentoAvaliacao,

              pacienteNome:
                nomesPacientes[
                  atendimentoAvaliacao.pacienteUid
                ] ||
                "Paciente da Elora",
            }}

            onFechar={() =>
              setAvaliacaoId(null)
            }
          />,

          document.body
        )}

      {/* ===============================================
          MODAL DE AGENDAMENTO PELO PSICÓLOGO
          =============================================== */}

      {podeRegistrar &&
        pacienteParaModal &&

        createPortal(

          <AgendamentoPsicologo

            key={
              `${usuario.uid}:${pacienteParaModal.uid}:${pacienteParaModal.acompanhamentoId}`
            }

            paciente={pacienteParaModal}

            psicologoUid={usuario.uid}

            onFechar={() =>
              setPacienteAgendamento(null)
            }

            onSucesso={() => {
              setMensagemAcao(
                "Proposta de atendimento enviada. Aguardando confirmação do paciente."
              );
            }}
          />,

          document.body
        )}

    </div>
  );
}