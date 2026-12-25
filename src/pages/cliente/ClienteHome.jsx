import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Link,
  useLocation,
  useNavigate,
} from "react-router-dom";

import {
  onAuthStateChanged,
  signOut,
} from "firebase/auth";

import {
  doc,
  getDoc,
} from "firebase/firestore";

import { auth, db } from "../../firebase";

import FeedbackElora from "../../components/FeedbackElora";

import useCatalogoBeta from "../../hooks/useCatalogoBeta";
import usePlantaoPaciente from "../../hooks/usePlantaoPaciente";
import Paginacao, { usePaginacao } from "../../components/Paginacao";
import useFotoPerfil from "../../hooks/useFotoPerfil";
import AvatarPerfil from "../../components/AvatarPerfil";

import PlantaoPaciente, {
  tituloPlantao,
} from "./PlantaoPaciente";

import AgendamentoPaciente, {
  ResumoAgendamentosHome,
  usePropostasPaciente,
} from "./AgendamentoPaciente";

import MeuAcompanhamento, {
  useMeuAcompanhamento,
} from "./MeuAcompanhamento";

import "./ClienteHome.css";

// =====================================================
// ELORA — HOME DO PACIENTE
// BETA 0.3 — ACOMPANHAMENTO E AGENDA BILATERAL
// =====================================================

const ESPECIALIDADES = [
  "Ansiedade",
  "Depressão",
  "Relacionamentos",
  "Autoestima",
  "Estresse / Burnout",
  "Autoconhecimento",
  "Outros",
];

const ABORDAGENS = [
  "TCC (Terapia Cognitivo-Comportamental)",
  "Psicanálise",
  "Humanista",
  "Sistêmica",
  "Analítico-Comportamental",
  "Outras",
];

const FORMATOS = [
  "Online",
  "Presencial",
  "Híbrido",
];

const FILTROS_VAZIOS = {
  especialidade: "",
  abordagem: "",
  formatos: [],
  sexo: "",
};

// =====================================================
// ÍCONES
// =====================================================

function Icone({ tipo, tamanho = 20 }) {
  const desenhos = {
    inicio: (
      <>
        <path d="m3 10 9-7 9 7" />
        <path d="M5 9v12h14V9M9 21v-7h6v7" />
      </>
    ),

    busca: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m16 16 5 5" />
      </>
    ),

    calendario: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),

    coracao: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z" />
    ),

    usuario: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),

    usuarios: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-2a6 6 0 0 1 12 0v2" />
        <path d="M16 5a3 3 0 0 1 0 6" />
        <path d="M18 14a5 5 0 0 1 3 5v1" />
      </>
    ),

    sino: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
        <path d="M10 21h4" />
      </>
    ),

    filtro: (
      <path d="M4 6h16M7 12h10M10 18h4" />
    ),

    sair: (
      <>
        <path d="M10 17l5-5-5-5M15 12H3" />
        <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
      </>
    ),

    raio: (
      <path d="m13 2-9 12h7l-1 8 10-12h-7V2Z" />
    ),

    monitor: (
      <>
        <rect x="3" y="4" width="18" height="14" rx="2" />
        <path d="M8 22h8M12 18v4" />
      </>
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    menu: (
      <path d="M4 6h16M4 12h16M4 18h16" />
    ),

    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 7h.01" />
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
      {desenhos[tipo] || desenhos.info}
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
      .filter(Boolean)
      .slice(0, 2)
      .map(parte => parte[0] || "")
      .join("")
      .toUpperCase() || "EL"
  );
}

function normalizar(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function comoLista(valor) {
  return Array.isArray(valor)
    ? valor
    : [];
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function ClienteHome() {
  const navigate = useNavigate();
  const location = useLocation();

  // ===================================================
  // CONTA
  // ===================================================

  const [usuario, setUsuario] = useState(null);

  const [
    carregandoConta,
    setCarregandoConta,
  ] = useState(true);

  const [erroConta, setErroConta] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [atualizacao, setAtualizacao] = useState(0);

  // ===================================================
  // FILTROS
  // ===================================================

  const especialidadeInicial =
    ESPECIALIDADES.includes(location.state?.especialidade)
      ? location.state.especialidade
      : "";

  const [rascunho, setRascunho] = useState({
    ...FILTROS_VAZIOS,
    especialidade: especialidadeInicial,
  });

  const [filtros, setFiltros] = useState({
    ...FILTROS_VAZIOS,
    especialidade: especialidadeInicial,
  });

  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState("relevantes");

  const [
    tipoAtendimento,
    setTipoAtendimento,
  ] = useState("agendamento");

  // ===================================================
  // PLANTÃO PSICOLÓGICO
  // ===================================================

  const plantao = usePlantaoPaciente(usuario?.uid);
  const fotoPerfil = useFotoPerfil(usuario?.uid);

  const [
    profissionalPlantao,
    setProfissionalPlantao,
  ] = useState(null);

  const [
    estadoPlantaoAberto,
    setEstadoPlantaoAberto,
  ] = useState(false);

  // ===================================================
  // CATÁLOGO
  // ===================================================

  const {
    profissionais: profissionaisVisiveis,
    carregandoProfissionais,
    erroProfissionais,
  } = useCatalogoBeta(
    usuario?.uid,
    tipoAtendimento,
    `${atualizacao}:${plantao.pedido?.id || ""}:${plantao.pedido?.status || ""}`
  );

  // ===================================================
  // ACOMPANHAMENTO PSICOLÓGICO
  // ===================================================

  const acompanhamento = useMeuAcompanhamento(
    usuario?.uid
  );

  const [
    profissionalConvite,
    setProfissionalConvite,
  ] = useState(null);

  const possuiAcompanhamento =
    acompanhamento.atual?.status === "ativo";

  const possuiSolicitacaoPendente =
    acompanhamento.atual?.status === "pendente";

  const podeSolicitarAcompanhamento =
    acompanhamento.pronto &&
    !acompanhamento.atual;

  const psicologoReferenciaUid =
    possuiAcompanhamento
      ? acompanhamento.atual.psicologoUid
      : null;

  // ===================================================
  // NOTIFICAÇÕES DE ACOMPANHAMENTO
  // ===================================================

  const conviteRecebido =
    acompanhamento.pronto &&
    acompanhamento.registro?.status === "pendente" &&
    acompanhamento.registro?.destinatarioUid === usuario?.uid;

  // ===================================================
  // NOVO — PROPOSTAS DE ATENDIMENTO RECEBIDAS
  // ===================================================

  const propostasPaciente =
    usePropostasPaciente(usuario?.uid);

  const quantidadePropostas =
    propostasPaciente.pronto
      ? propostasPaciente.quantidade
      : 0;

  const totalNotificacoes =
    Number(Boolean(conviteRecebido)) +
    quantidadePropostas;

  // ===================================================
  // CATÁLOGO E EXCLUSIVIDADE
  // ===================================================

  const exibirCatalogo =
    tipoAtendimento === "espontaneo" ||
    (
      acompanhamento.pronto &&
      !possuiAcompanhamento
    );

  // ===================================================
  // ESTADOS DE MODAIS
  // ===================================================

  const [perfilAberto, setPerfilAberto] = useState(null);

  const [
    profissionalAgendamento,
    setProfissionalAgendamento,
  ] = useState(null);

  const [
    notificacoesAbertas,
    setNotificacoesAbertas,
  ] = useState(false);

  const [
    menuContaAberto,
    setMenuContaAberto,
  ] = useState(false);

  const [
    menuMobileAberto,
    setMenuMobileAberto,
  ] = useState(false);

  // ===================================================
  // PERMISSÕES DE AGENDAMENTO
  // ===================================================

  function podeAgendarCom(profissional) {
    if (
      !acompanhamento.pronto ||
      !profissional ||
      !profissional.aceitaAgendamentos
    ) {
      return false;
    }

    if (
      possuiAcompanhamento &&
      profissional.id !== psicologoReferenciaUid
    ) {
      return false;
    }

    return true;
  }

  const modalAgendamentoAutorizado =
    Boolean(profissionalAgendamento) &&
    podeAgendarCom(profissionalAgendamento);

  useEffect(() => {
    if (
      profissionalAgendamento &&
      !modalAgendamentoAutorizado
    ) {
      setProfissionalAgendamento(null);
    }

  }, [
    profissionalAgendamento,
    modalAgendamentoAutorizado,
  ]);

  useEffect(() => {
    if (
      profissionalConvite &&
      (
        tipoAtendimento !== "agendamento" ||
        !podeSolicitarAcompanhamento
      )
    ) {
      setProfissionalConvite(null);
    }

  }, [
    tipoAtendimento,
    profissionalConvite,
    podeSolicitarAcompanhamento,
  ]);

  // ===================================================
  // AUTENTICAÇÃO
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
        setProfissionalAgendamento(null);
        setProfissionalPlantao(null);
        setProfissionalConvite(null);
        setPerfilAberto(null);
        setEstadoPlantaoAberto(false);
        setNotificacoesAbertas(false);
        setMenuContaAberto(false);
        setMenuMobileAberto(false);
        setCarregandoConta(true);
        setErroAcao("");
        setErroConta("");

        if (!conta) {
          setCarregandoConta(false);

          navigate("/login", {
            replace: true,
          });

          return;
        }

        try {
          if (!conta.emailVerified) {
            throw new Error(
              "Confirme seu e-mail antes de acessar a Elora."
            );
          }

          const registro = await getDoc(
            doc(db, "usuarios", conta.uid)
          );

          if (
            !ativo ||
            atual !== versao ||
            auth.currentUser?.uid !== conta.uid
          ) {
            return;
          }

          if (!registro.exists()) {
            throw new Error(
              "Seu cadastro não foi encontrado na Elora."
            );
          }

          const dados = registro.data();

          if (dados.tipo !== "paciente") {
            navigate("/login/psicologo", {
              replace: true,
            });

            return;
          }

          setUsuario({
            uid: conta.uid,

            nome:
              dados.nomeSocial ||
              dados.nome ||
              "",

            email:
              dados.email ||
              conta.email ||
              "",
          });

        } catch (erro) {
          if (
            ativo &&
            atual === versao
          ) {
            setErroConta(
              erro.message ||
              "Não foi possível carregar sua conta."
            );
          }

        } finally {
          if (
            ativo &&
            atual === versao
          ) {
            setCarregandoConta(false);
          }
        }
      },

      () => {
        if (!ativo) return;

        setUsuario(null);

        setErroConta(
          "Não foi possível confirmar sua sessão."
        );

        setCarregandoConta(false);
      }
    );

    return () => {
      ativo = false;
      versao++;
      cancelar();
    };

  }, [navigate]);

  // ===================================================
  // FILTRAGEM DOS PROFISSIONAIS
  // ===================================================

  const resultados = useMemo(() => {
    const termo = normalizar(busca);

    const lista = comoLista(
      profissionaisVisiveis
    ).filter(profissional => {

      if (
        tipoAtendimento === "espontaneo" &&
        !profissional.disponivelAgora
      ) {
        return false;
      }

      if (
        tipoAtendimento === "agendamento" &&
        possuiAcompanhamento &&
        profissional.id !== psicologoReferenciaUid
      ) {
        return false;
      }

      if (
        filtros.sexo &&
        profissional.sexo !== filtros.sexo
      ) {
        return false;
      }

      if (
        filtros.especialidade &&
        !comoLista(profissional.especialidades).some(
          item =>
            normalizar(item).includes(
              normalizar(filtros.especialidade)
            )
        )
      ) {
        return false;
      }

      if (
        filtros.abordagem &&
        !comoLista(profissional.abordagens).some(
          item =>
            normalizar(item).includes(
              normalizar(filtros.abordagem)
            )
        )
      ) {
        return false;
      }

      if (
        filtros.formatos.length &&
        !filtros.formatos.some(
          formato =>
            comoLista(profissional.formatos).some(
              item =>
                normalizar(item).includes(
                  normalizar(formato)
                )
            )
        )
      ) {
        return false;
      }

      if (termo) {
        const textoBusca = normalizar([
          profissional.nome,
          profissional.crp,
          profissional.biografia,
          ...comoLista(profissional.especialidades),
          ...comoLista(profissional.abordagens),
        ].join(" "));

        if (!textoBusca.includes(termo)) {
          return false;
        }
      }

      return true;
    });

    if (ordenacao === "nome") {
      lista.sort(
        (a, b) =>
          String(a.nome || "").localeCompare(
            String(b.nome || ""),
            "pt-BR"
          )
      );
    }

    if (ordenacao === "online") {
      lista.sort(
        (a, b) =>
          Number(Boolean(b.disponivelAgora)) -
          Number(Boolean(a.disponivelAgora))
      );
    }

    return lista;

  }, [
    profissionaisVisiveis,
    busca,
    filtros,
    ordenacao,
    tipoAtendimento,
    possuiAcompanhamento,
    psicologoReferenciaUid,
  ]);

  const paginacaoProfissionais = usePaginacao(
    resultados,
    `${tipoAtendimento}|${busca}|${ordenacao}|${JSON.stringify(filtros)}`
  );


  // ===================================================
  // GERENCIAMENTO DOS FILTROS
  // ===================================================

  function alternarFormato(formato) {
    setRascunho(atual => ({
      ...atual,

      formatos:
        atual.formatos.includes(formato)
          ? atual.formatos.filter(item => item !== formato)
          : [...atual.formatos, formato],
    }));
  }

  function aplicarFiltros(evento) {
    evento.preventDefault();

    setFiltros({
      ...rascunho,
      formatos: [...rascunho.formatos],
    });
  }

  function limparFiltros() {
    const vazios = {
      ...FILTROS_VAZIOS,
      formatos: [],
    };

    setRascunho(vazios);
    setFiltros(vazios);
    setBusca("");
    setOrdenacao("relevantes");
    setPerfilAberto(null);
  }

  // ===================================================
  // NAVEGAÇÃO
  // ===================================================

  function alterarTipoAtendimento(tipo) {
    if (
      !["agendamento", "espontaneo"].includes(tipo)
    ) {
      return;
    }

    setTipoAtendimento(tipo);
    setPerfilAberto(null);
    setProfissionalConvite(null);
  }

  function abrirAcompanhamento() {
    alterarTipoAtendimento("agendamento");

    setNotificacoesAbertas(false);
    setMenuMobileAberto(false);
  }

  function abrirPropostas() {
    setNotificacoesAbertas(false);

    navigate("/cliente/atendimentos", {
      state: {
        aba: "recebidos",
      },
    });
  }

  // ===================================================
  // SOLICITAR ACOMPANHAMENTO
  // ===================================================

  function solicitarAcompanhamento(profissional) {
    if (
      tipoAtendimento !== "agendamento" ||
      !podeSolicitarAcompanhamento ||
      !profissional?.contaTeste
    ) {
      return;
    }

    setErroAcao("");
    setProfissionalConvite(profissional);
  }

  // ===================================================
  // AGENDAMENTO NORMAL
  // ===================================================

  function abrirAgendamento(profissional) {
    if (!podeAgendarCom(profissional)) {
      return;
    }

    setErroAcao("");
    setProfissionalConvite(null);
    setProfissionalAgendamento(profissional);
  }

  // ===================================================
  // PLANTÃO PSICOLÓGICO
  // ===================================================

  function abrirPlantao(profissional) {
    if (
      !profissional?.disponivelAgora ||
      !plantao.verificado ||
      plantao.ocupado
    ) {
      return;
    }

    plantao.limparErro();

    setProfissionalPlantao(profissional);
  }

  // ===================================================
  // SAIR
  // ===================================================

  async function sair() {
    setErroAcao("");

    try {
      await signOut(auth);

      navigate("/login", {
        replace: true,
      });

    } catch {
      setErroAcao(
        "Não foi possível sair da conta. Tente novamente."
      );
    }
  }

  // ===================================================
  // ESTADOS DA PÁGINA
  // ===================================================

  if (carregandoConta) {
    return (
      <main className="eh-pagina-estado" role="status">
        Preparando seu espaço na Elora...
      </main>
    );
  }

  if (erroConta || !usuario) {
    return (
      <main className="eh-pagina-estado">

        <h1>Não conseguimos abrir sua conta.</h1>

        <p>
          {erroConta || "Faça login para continuar."}
        </p>

        <Link
          to="/login"
          className="eh-botao-roxo"
        >
          Voltar ao login
        </Link>

      </main>
    );
  }

  const primeiroNome =
    usuario.nome.trim().split(/\s+/)[0] ||
    "Paciente";

  // ===================================================
  // INTERFACE PRINCIPAL
  // ===================================================

  return (
    <div className="eh-page eh-cliente">

      <div className="eh-topo">

        {/* CABEÇALHO */}

        <header className="eh-header">

          <div className="eh-header-inner">

            <Link
              className="eh-brand"
              to="/cliente"
              aria-label="Elora — início"
            >

              <img
                src="/images/logo-elora.png"
                alt=""
              />

              <span>elora</span>

            </Link>

            {/* MENU MOBILE */}

            <button
              type="button"
              className="eh-menu-mobile"
              aria-label={
                menuMobileAberto
                  ? "Fechar menu"
                  : "Abrir menu"
              }
              aria-expanded={menuMobileAberto}
              onClick={() =>
                setMenuMobileAberto(atual => !atual)
              }
            >
              <Icone tipo="menu" />
            </button>

            {/* NAVEGAÇÃO PRINCIPAL */}

            <nav
              className={`eh-nav ${
                menuMobileAberto ? "eh-nav-aberto" : ""
              }`}
              aria-label="Área do paciente"
            >

              <Link
                to="/cliente"
                className="eh-nav-ativo"
                onClick={() => setMenuMobileAberto(false)}
              >
                <Icone tipo="inicio" />
                Início
              </Link>

              {(possuiAcompanhamento ||
                possuiSolicitacaoPendente) && (
              <a
                href="#eh-profissionais"
                onClick={() => {
                  setMenuMobileAberto(false);
                  abrirAcompanhamento();
                }}
              >

                <Icone
                  tipo={
                    possuiAcompanhamento
                      ? "usuarios"
                      : "busca"
                  }
                />

                {possuiAcompanhamento
                  ? "Meu acompanhamento"
                  : possuiSolicitacaoPendente
                    ? "Acompanhamento"
                    : "Acompanhamento"}

              </a>
              )}

              <Link
                to="/cliente/atendimentos"
                onClick={() => setMenuMobileAberto(false)}
              >

                <Icone tipo="calendario" />

                Meus Atendimentos

                {quantidadePropostas > 0 && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      minWidth: 19,
                      height: 19,
                      padding: "0 5px",
                      borderRadius: 20,
                      background: "#f0a85e",
                      color: "#4d2d11",
                      fontSize: 10,
                      fontWeight: 800,
                    }}
                  >
                    {quantidadePropostas >= 100
                      ? "100+"
                      : quantidadePropostas}
                  </span>
                )}

              </Link>

              <Link
                to="/triagem"
                onClick={() => setMenuMobileAberto(false)}
              >
                <Icone tipo="coracao" />
                Triagem
              </Link>

              <Link
                to="/minha-conta"
                onClick={() => setMenuMobileAberto(false)}
              >
                <Icone tipo="usuario" />
                Minha Conta
              </Link>

            </nav>

            {/* AÇÕES DO CABEÇALHO */}

            <div className="eh-header-actions">

              {/* NOTIFICAÇÕES */}

              <div className="eh-popover-wrap">

                <button
                  className="eh-icon-button"
                  type="button"
                  aria-label={`Notificações: ${totalNotificacoes} pendentes`}
                  aria-expanded={notificacoesAbertas}
                  style={{ position: "relative" }}
                  onClick={() => {
                    setNotificacoesAbertas(atual => !atual);
                    setMenuContaAberto(false);
                  }}
                >

                  <Icone tipo="sino" />

                  {(totalNotificacoes > 0 || plantao.notificacao) && (

                    <span
                      aria-hidden="true"
                      style={{
                        position: "absolute",
                        top: 3,
                        right: 3,
                        minWidth: 10,
                        height: 10,
                        border: "2px solid #fff",
                        borderRadius: "50%",
                        background: "#f0a85e",
                      }}
                    />

                  )}

                </button>

                {notificacoesAbertas && (

                  <div className="eh-popover">

                    <strong>Notificações</strong>

                    {/* ACOMPANHAMENTO RECEBIDO */}

                    {conviteRecebido && (

                      <div
                        style={{
                          paddingBottom: 12,
                          marginBottom: 12,
                          borderBottom: "1px solid #eaddef",
                        }}
                      >

                        <p>
                          Você recebeu uma solicitação
                          de acompanhamento psicológico.
                        </p>

                        <a
                          href="#eh-profissionais"
                          className="eh-botao-contorno"
                          onClick={abrirAcompanhamento}
                        >
                          Ver acompanhamento
                        </a>

                      </div>

                    )}

                    {/* PROPOSTAS DE ATENDIMENTO */}

                    {quantidadePropostas > 0 && (

                      <div
                        style={{
                          paddingBottom: 12,
                          marginBottom: 12,
                          borderBottom: "1px solid #eaddef",
                        }}
                      >

                        <p>

                          <strong>
                            {quantidadePropostas === 1
                              ? "Nova proposta de atendimento"
                              : `${quantidadePropostas} propostas de atendimento`}
                          </strong>

                        </p>

                        <p>
                          Seu psicólogo propôs uma sessão
                          e aguarda sua confirmação.
                        </p>

                        <button
                          type="button"
                          className="eh-botao-contorno"
                          onClick={abrirPropostas}
                        >

                          <Icone
                            tipo="calendario"
                            tamanho={16}
                          />

                          Ver propostas

                        </button>

                      </div>

                    )}

                    {propostasPaciente.erro && (
                      <p role="alert">
                        Não foi possível consultar
                        as propostas de atendimento.
                      </p>
                    )}

                    {/* PLANTÃO */}

                    {plantao.notificacao ? (

                      <>

                        <p>
                          {tituloPlantao(plantao.notificacao)}
                          {" · "}
                          {plantao.notificacao.psicologoNome ||
                            "Plantão"}
                        </p>

                        <button
                          type="button"
                          className="eh-botao-contorno"
                          onClick={() => {
                            setProfissionalPlantao(null);
                            setEstadoPlantaoAberto(true);
                            setNotificacoesAbertas(false);
                          }}
                        >
                          Ver solicitação
                        </button>

                      </>

                    ) : plantao.erro ? (

                      <p>{plantao.erro}</p>

                    ) : null}

                    {totalNotificacoes === 0 &&
                      !plantao.notificacao &&
                      !plantao.erro &&
                      !propostasPaciente.erro && (

                        <p>
                          {!propostasPaciente.pronto ||
                            !acompanhamento.pronto
                            ? "Consultando notificações..."
                            : "Nenhuma notificação no momento."}
                        </p>

                      )}

                  </div>

                )}

              </div>

              {/* MENU DA CONTA */}

              <div className="eh-popover-wrap">

                <button
                  className="eh-avatar-button"
                  type="button"
                  aria-label="Abrir menu da conta"
                  aria-expanded={menuContaAberto}
                  onClick={() => {
                    setMenuContaAberto(atual => !atual);
                    setNotificacoesAbertas(false);
                  }}
                >

                  <AvatarPerfil
                    foto={fotoPerfil}
                    iniciais={iniciais(usuario.nome || usuario.email)}
                  />

                  <span aria-hidden="true">⌄</span>

                </button>

                {menuContaAberto && (

                  <div className="eh-popover eh-menu-perfil">

                    <strong>{primeiroNome}</strong>

                    <small>{usuario.email}</small>

                    <Link to="/minha-conta">
                      <Icone tipo="usuario" />
                      Minha conta
                    </Link>

                    <button type="button" onClick={sair}>
                      <Icone tipo="sair" />
                      Sair da conta
                    </button>

                  </div>

                )}

              </div>

            </div>

          </div>

        </header>

        {/* BANNER PRINCIPAL */}

        <section
          className="eh-hero"
          aria-labelledby="eh-hero-titulo"
        >

          <div className="eh-hero-conteudo">

            <p className="eh-eyebrow">
              SEU ESPAÇO DE ACOLHIMENTO
            </p>

            {possuiAcompanhamento ? (

              <>

                <h1 id="eh-hero-titulo">

                  Continue sua jornada

                  <br />

                  de <em>cuidado.</em>

                </h1>

                <p>
                  Seu acompanhamento psicológico,
                  seus próximos atendimentos e um
                  espaço dedicado ao seu bem-estar.
                </p>

              </>

            ) : (

              <>

                <h1 id="eh-hero-titulo">

                  Encontre o profissional ideal

                  <br />

                  para a sua <em>jornada.</em>

                </h1>

                <p>
                  Encontre profissionais participantes
                  da BETA da Elora e conheça suas
                  disponibilidades de atendimento.
                </p>

              </>

            )}

          </div>

          <div
            className="eh-hero-foto"
            aria-hidden="true"
          />

        </section>

      </div>

      {/* CONTEÚDO PRINCIPAL */}

      <main className="eh-container">

        <div
          className="eh-discovery-layout"
          style={
            !exibirCatalogo
              ? {
                  gridTemplateColumns: "minmax(0, 1fr)",
                }
              : undefined
          }
        >

          {/* FILTROS */}

          {exibirCatalogo && (

            <aside className="eh-sidebar">

              <form onSubmit={aplicarFiltros}>

                <div className="eh-sidebar-top">

                  <h2>
                    <Icone tipo="filtro" />
                    Filtros
                  </h2>

                  <button
                    type="button"
                    className="eh-limpar"
                    onClick={limparFiltros}
                  >
                    Limpar filtros
                  </button>

                </div>

                {/* SEXO */}

                <fieldset className="eh-filtro-grupo">

                  <legend>Sexo do profissional</legend>

                  <div className="eh-sexo-opcoes">

                    {["Homem", "Mulher"].map(sexo => (

                      <button
                        type="button"
                        key={sexo}

                        className={`eh-sexo-opcao ${
                          rascunho.sexo === sexo
                            ? "eh-sexo-ativo"
                            : ""
                        }`}
                        aria-pressed={
                          rascunho.sexo === sexo
                        }
                        onClick={() =>
                          setRascunho(atual => ({
                            ...atual,

                            sexo:
                              atual.sexo === sexo
                                ? ""
                                : sexo,
                          }))
                        }
                      >

                        <Icone tipo="usuario" />

                        {sexo}

                      </button>

                    ))}

                  </div>

                  {!comoLista(profissionaisVisiveis)
                    .some(p => p.sexo) && (

                      <small>
                        Não informado no catálogo atual.
                      </small>

                    )}

                </fieldset>

                {/* ESPECIALIDADE */}

                <label className="eh-filtro-select">

                  Especialidade

                  <select
                    value={rascunho.especialidade}
                    onChange={evento =>
                      setRascunho(atual => ({
                        ...atual,
                        especialidade: evento.target.value,
                      }))
                    }
                  >

                    <option value="">
                      Todas as especialidades
                    </option>

                    {ESPECIALIDADES.map(especialidade => (

                      <option
                        key={especialidade}
                        value={especialidade}
                      >
                        {especialidade}
                      </option>

                    ))}

                  </select>

                </label>

                {/* ABORDAGEM */}

                <label className="eh-filtro-select">

                  Abordagem

                  <select
                    value={rascunho.abordagem}
                    onChange={evento =>
                      setRascunho(atual => ({
                        ...atual,
                        abordagem: evento.target.value,
                      }))
                    }
                  >

                    <option value="">
                      Todas as abordagens
                    </option>

                    {ABORDAGENS.map(abordagem => (

                      <option
                        key={abordagem}
                        value={abordagem}
                      >
                        {abordagem}
                      </option>

                    ))}

                  </select>

                </label>

                {/* FORMATO */}

                <fieldset className="eh-filtro-grupo">

                  <legend>Formato de atendimento</legend>

                  <div className="eh-checks">

                    {FORMATOS.map(formato => (

                      <label key={formato}>

                        <input
                          type="checkbox"
                          checked={
                            rascunho.formatos.includes(formato)
                          }
                          onChange={() => alternarFormato(formato)}
                        />

                        {formato}

                      </label>

                    ))}

                  </div>

                </fieldset>

                <button
                  className="eh-botao-roxo eh-aplicar"
                  type="submit"
                >

                  <Icone tipo="filtro" />

                  Aplicar filtros

                </button>

              </form>

            </aside>

          )}

          {/* RESULTADOS E ACOMPANHAMENTO */}

          <section
            className="eh-resultados"
            id="eh-profissionais"
            aria-label={
              possuiAcompanhamento &&
              tipoAtendimento === "agendamento"
                ? "Meu acompanhamento psicológico"
                : "Profissionais disponíveis"
            }
          >

            {/* BUSCA */}

            {exibirCatalogo && (

              <div className="eh-busca-linha">

                <label className="eh-busca">

                  <Icone tipo="busca" />

                  <span className="eh-visualmente-oculto">
                    Buscar psicólogos
                  </span>

                  <input
                    type="search"
                    value={busca}
                    onChange={evento =>
                      setBusca(evento.target.value)
                    }
                    placeholder="Buscar por nome, abordagem, especialidade..."
                  />

                </label>

                <label className="eh-ordenar">

                  Ordenar por:

                  <select
                    value={ordenacao}
                    onChange={evento =>
                      setOrdenacao(evento.target.value)
                    }
                  >

                    <option value="relevantes">
                      Mais relevantes
                    </option>

                    <option value="nome">
                      Nome A-Z
                    </option>

                    <option value="online">
                      Disponíveis agora
                    </option>

                  </select>

                </label>

              </div>

            )}

            {/* MODALIDADES */}

            <div
              className="eh-abas"
              role="group"
              aria-label="Tipo de atendimento"
            >

              <button
                type="button"
                className={
                  tipoAtendimento === "agendamento"
                    ? "eh-aba-ativa"
                    : ""
                }
                aria-pressed={
                  tipoAtendimento === "agendamento"
                }
                onClick={() =>
                  alterarTipoAtendimento("agendamento")
                }
              >

                <Icone
                  tipo={
                    possuiAcompanhamento
                      ? "usuarios"
                      : "calendario"
                  }
                />

                {possuiAcompanhamento
                  ? "Meu acompanhamento"
                  : "Agendamento"}

              </button>

              <button
                type="button"
                className={
                  tipoAtendimento === "espontaneo"
                    ? "eh-aba-ativa"
                    : ""
                }
                aria-pressed={
                  tipoAtendimento === "espontaneo"
                }
                onClick={() =>
                  alterarTipoAtendimento("espontaneo")
                }
              >

                <Icone tipo="raio" />

                Plantão Psicológico

              </button>

            </div>

            {/* ACOMPANHAMENTO */}

            {tipoAtendimento === "agendamento" && (

              <MeuAcompanhamento
                key={usuario.uid}
                uid={usuario.uid}
                acompanhamento={acompanhamento}
                profissionais={profissionaisVisiveis}
                carregandoProfissionais={
                  carregandoProfissionais
                }
                erroProfissionais={erroProfissionais}
                profissionalConvite={profissionalConvite}
                onFecharConvite={() =>
                  setProfissionalConvite(null)
                }
                onAgendar={abrirAgendamento}
                onAtualizarProfissionais={() =>
                  setAtualizacao(valor => valor + 1)
                }
              />

            )}

            {/* PROPOSTAS DE SESSÃO */}

            {tipoAtendimento === "agendamento" &&
              quantidadePropostas > 0 && (

                <div
                  role="status"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 12,
                    padding: "14px 16px",
                    marginBottom: 16,
                    border: "1px solid #eddbb6",
                    borderRadius: 12,
                    background: "#fff6e6",
                    color: "#93671f",
                    fontSize: 13,
                    lineHeight: 1.6,
                  }}
                >

                  <Icone tipo="sino" tamanho={22} />

                  <div style={{ flex: 1 }}>

                    <strong>
                      {quantidadePropostas === 1
                        ? "Nova proposta de sessão"
                        : `${quantidadePropostas} novas propostas de sessão`}
                    </strong>

                    <p style={{ margin: "4px 0 0" }}>
                      Você possui atendimentos aguardando
                      sua confirmação.
                    </p>

                  </div>

                  <button
                    type="button"
                    className="eh-botao-roxo"
                    onClick={abrirPropostas}
                  >
                    Ver propostas
                  </button>

                </div>

              )}

            {/* SOLICITAÇÃO PENDENTE DE VÍNCULO */}

            {tipoAtendimento === "agendamento" &&
              acompanhamento.pronto &&
              possuiSolicitacaoPendente && (

                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    padding: "12px 16px",
                    marginBottom: 16,
                    border: "1px solid #e6d6ee",
                    borderRadius: 12,
                    background: "#faf5fd",
                    color: "#796682",
                    fontSize: 13,
                    lineHeight: 1.6,
                  }}
                >

                  <Icone tipo="info" tamanho={19} />

                  <span>
                    Existe uma solicitação de acompanhamento
                    pendente. Você ainda pode solicitar
                    atendimentos agendados enquanto
                    o vínculo não for estabelecido.
                  </span>

                </div>

              )}

            {/* CATÁLOGO */}

            {exibirCatalogo && (

              <>

                <div className="eh-lista-topo">

                  <h2 id="eh-titulo-profissionais">
                    Psicólogos(as)
                  </h2>

                  <p role="status">
                    {carregandoProfissionais
                      ? "Buscando profissionais..."
                      : `${resultados.length} profissional(is) encontrado(s)`}
                  </p>

                </div>

                {erroProfissionais ? (

                  <div
                    className="eh-feedback-busca"
                    role="alert"
                  >

                    <h3>
                      Não foi possível consultar a rede da Elora.
                    </h3>

                    <p>{erroProfissionais}</p>

                    <button
                      type="button"
                      className="eh-botao-roxo"
                      onClick={() =>
                        setAtualizacao(valor => valor + 1)
                      }
                    >
                      Tentar novamente
                    </button>

                  </div>

                ) : carregandoProfissionais ? (

                  <div
                    className="eh-feedback-busca"
                    role="status"
                  >

                    <h3>Buscando profissionais...</h3>

                    <p>
                      Estamos consultando os perfis
                      disponíveis na Elora.
                    </p>

                  </div>

                ) : resultados.length === 0 ? (

                  <div className="eh-empty">

                    <div
                      className="eh-empty-ilustracao"
                      aria-hidden="true"
                    >

                      <img
                        src="/images/login-paciente.png"
                        alt=""
                      />

                    </div>

                    <div className="eh-empty-conteudo">

                      <span className="eh-empty-etiqueta">
                        SEU ESPAÇO DE CUIDADO
                      </span>

                      <h3>
                        Nenhum profissional encontrado
                        nesta seleção.
                      </h3>

                      <p>

                        Experimente outros filtros
                        ou volte mais tarde.

                        {" "}

                        {tipoAtendimento === "espontaneo"
                          ? "São exibidos apenas profissionais disponíveis para atendimento imediato."
                          : "São exibidos perfis cadastrados na BETA com e-mail confirmado."}

                      </p>

                      <button
                        type="button"
                        className="eh-botao-contorno"
                        onClick={limparFiltros}
                      >
                        Limpar filtros
                      </button>

                    </div>

                  </div>

                ) : (

                  <div className="eh-lista">

                    {paginacaoProfissionais.itens.map(profissional => {
                      const aberto =
                        perfilAberto === profissional.id;

                      const agendaPermitida =
                        podeAgendarCom(profissional);

                      const plantaoPermitido =
                        profissional.disponivelAgora &&
                        plantao.verificado &&
                        !plantao.ocupado;

                      const acompanhamentoPermitido =
                        podeSolicitarAcompanhamento &&
                        profissional.contaTeste === true;

                      const especialidades =
                        comoLista(profissional.especialidades);

                      const abordagens =
                        comoLista(profissional.abordagens);

                      const formatos =
                        comoLista(profissional.formatos);

                      const proximosHorarios =
                        comoLista(profissional.proximosHorarios);

                      return (

                        <article
                          className="eh-profissional"
                          key={profissional.id}
                        >

                          {/* PERFIL BÁSICO */}

                          <div className="eh-perfil-basico">

                            <div className="eh-avatar-profissional">

                              {typeof profissional.fotoURL === "string" &&
                                profissional.fotoURL.startsWith("https://") ? (

                                  <img
                                    src={profissional.fotoURL}
                                    alt={`Foto de ${profissional.nome}`}
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                  />

                                ) : (

                                  <span>
                                    {iniciais(profissional.nome)}
                                  </span>

                                )}

                            </div>

                            <div className="eh-profissional-info">

                              <div className="eh-nome-linha">

                                <h3>{profissional.nome}</h3>

                                {profissional.contaTeste ? (

                                  <span className="ap-tag">
                                    Participante da BETA
                                  </span>

                                ) : ["aprovado", "verificado"].includes(
                                  profissional.statusVerificacao
                                ) ? (

                                  <span
                                    className="eh-verificado"
                                    title="Perfil verificado"
                                  >

                                    <Icone
                                      tipo="check"
                                      tamanho={14}
                                    />

                                  </span>

                                ) : null}

                              </div>

                              <p className="eh-crp">

                                {profissional.contaTeste
                                  ? `CRP ${profissional.crp || "não informado"} · não verificado na BETA`
                                  : `CRP ${profissional.crp || "não informado"}`}

                              </p>

                              {profissional.disponivelAgora && (

                                <span className="eh-online">
                                  <i />
                                  Disponível agora
                                </span>

                              )}

                              {abordagens.length > 0 && (

                                <p className="eh-abordagem">
                                  Abordagem: {abordagens.join(", ")}
                                </p>

                              )}

                              <div className="eh-tags">

                                {especialidades
                                  .slice(0, 4)
                                  .map(tema => (

                                    <span key={tema}>
                                      {tema}
                                    </span>

                                  ))}

                              </div>

                            </div>

                          </div>

                          {/* DISPONIBILIDADE */}

                          <div className="eh-perfil-agenda">

                            <strong>

                              <Icone
                                tipo={
                                  tipoAtendimento === "agendamento"
                                    ? "calendario"
                                    : "raio"
                                }
                              />

                              {tipoAtendimento === "agendamento"
                                ? "Próximas disponibilidades"
                                : "Atendimento espontâneo"}

                            </strong>

                            {tipoAtendimento === "agendamento" ? (

                              !profissional.aceitaAgendamentos ? (

                                <p>
                                  Agendamento indisponível
                                  no momento.
                                </p>

                              ) : proximosHorarios.length > 0 ? (

                                <div className="eh-horarios">

                                  {proximosHorarios.map((horario, i) => (

                                    <span key={i}>

                                      {typeof horario === "string"
                                        ? horario
                                        : horario?.hora || "—"}

                                    </span>

                                  ))}

                                </div>

                              ) : (

                                <p>

                                  {profissional.contaTeste
                                    ? "Selecione uma data e um horário para solicitar a sessão de teste."
                                    : "Horários ainda não divulgados."}

                                </p>

                              )

                            ) : (

                              <p>

                                {profissional.disponivelAgora
                                  ? "Profissional disponível agora."
                                  : "Sem disponibilidade imediata confirmada."}

                              </p>

                            )}

                            {formatos.length > 0 && (

                              <p className="eh-formatos">

                                <Icone
                                  tipo="monitor"
                                  tamanho={16}
                                />

                                {formatos.join(" · ")}

                              </p>

                            )}

                          </div>

                          {/* AÇÕES DO PROFISSIONAL */}

                          <div
                            className="eh-perfil-acoes"
                            style={{ flexWrap: "wrap" }}
                          >

                            <button
                              type="button"
                              className="eh-botao-roxo"
                              aria-expanded={aberto}
                              onClick={() =>
                                setPerfilAberto(
                                  aberto ? null : profissional.id
                                )
                              }
                            >
                              {aberto ? "Fechar perfil" : "Ver perfil"}
                            </button>

                            <button
                              type="button"
                              className="eh-botao-contorno"
                              disabled={
                                tipoAtendimento === "agendamento"
                                  ? !agendaPermitida
                                  : !plantaoPermitido
                              }
                              onClick={() => {
                                if (
                                  tipoAtendimento === "agendamento"
                                ) {
                                  abrirAgendamento(profissional);

                                } else {
                                  abrirPlantao(profissional);
                                }
                              }}
                            >

                              {tipoAtendimento === "agendamento"
                                ? agendaPermitida
                                  ? "Agendar sessão"
                                  : "Agenda indisponível"
                                : "Solicitar atendimento"}

                            </button>

                            {/* SOLICITAR ACOMPANHAMENTO */}

                            {tipoAtendimento === "agendamento" && (

                              <button
                                type="button"
                                className="eh-botao-contorno"
                                disabled={!acompanhamentoPermitido}
                                title={
                                  possuiSolicitacaoPendente
                                    ? "Você já possui uma solicitação pendente."
                                    : !profissional.contaTeste
                                      ? "Profissional indisponível para acompanhamento na BETA."
                                      : "Solicitar acompanhamento psicológico."
                                }
                                onClick={() =>
                                  solicitarAcompanhamento(profissional)
                                }
                              >

                                <Icone
                                  tipo="coracao"
                                  tamanho={16}
                                />

                                {" "}Solicitar acompanhamento

                              </button>

                            )}

                          </div>

                          {/* DETALHES DO PERFIL */}

                          {aberto && (

                            <div className="eh-detalhe">

                              <p>

                                <strong>Sobre:</strong>{" "}

                                {profissional.biografia ||
                                  "Descrição profissional ainda não informada."}

                              </p>

                              <p>

                                <strong>Especialidades:</strong>{" "}

                                {especialidades.join(", ") ||
                                  "Não informadas"}

                              </p>

                              <p>

                                <strong>Abordagens:</strong>{" "}

                                {abordagens.join(", ") ||
                                  "Não informadas"}

                              </p>

                              <p>

                                <strong>CRP:</strong>{" "}

                                {profissional.crp || "Não informado"}

                                {profissional.contaTeste
                                  ? " · não verificado na BETA."
                                  : ""}

                              </p>

                              <p>

                                <strong>Modalidades:</strong>{" "}

                                {formatos.join(", ") ||
                                  "Não informadas"}

                              </p>

                            </div>

                          )}

                        </article>

                      );
                    })}

                  </div>

                )}

                <Paginacao
                  controle={paginacaoProfissionais}
                  rotulo="profissionais"
                  aoMudar={() =>
                    document
                      .getElementById("eh-profissionais")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                />

              </>

            )}

          </section>

        </div>

        {/* MEUS ATENDIMENTOS */}

        <section
          id="eh-atendimentos"
          className="eh-atendimentos"
        >

          <div className="eh-atendimentos-topo">

            <div>

              <p className="eh-eyebrow">
                SUA JORNADA
              </p>

              <h2>Meus atendimentos</h2>

              <p>
                Acompanhe suas consultas,
                propostas e compromissos.
              </p>

            </div>

            <Icone
              tipo="calendario"
              tamanho={28}
            />

          </div>

          <ResumoAgendamentosHome
            key={usuario.uid}
          />

        </section>

        {erroAcao && (

          <p
            className="eh-erro-acao"
            role="alert"
          >
            {erroAcao}
          </p>

        )}

      </main>

      {/* RODAPÉ */}

      <footer className="eh-footer">

        <span>elora</span>

        <FeedbackElora />

        <p>
          Seu espaço de cuidado e bem-estar.
        </p>

      </footer>

      {/* MODAL DE PLANTÃO */}

      <PlantaoPaciente
        key={usuario.uid}
        uid={usuario.uid}
        controle={plantao}
        profissional={profissionalPlantao}
        abrirEstado={estadoPlantaoAberto}
        bloqueado={
          modalAgendamentoAutorizado ||
          Boolean(profissionalConvite)
        }
        onFechar={() => {
          setProfissionalPlantao(null);
          setEstadoPlantaoAberto(false);
        }}
      />

      {/* MODAL DE AGENDAMENTO */}

      {modalAgendamentoAutorizado && (

        <AgendamentoPaciente
          profissional={profissionalAgendamento}
          onFechar={() =>
            setProfissionalAgendamento(null)
          }
        />

      )}

    </div>
  );
}