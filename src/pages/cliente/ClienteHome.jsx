import { useEffect, useMemo, useState } from "react";

import {
  Link,
  useLocation,
  useNavigate,
} from "react-router-dom";

import {
  onAuthStateChanged,
  signOut,
} from "firebase/auth";

import { doc, getDoc } from "firebase/firestore";

import { auth, db } from "../../firebase";

import FeedbackElora from "../../components/FeedbackElora";

import "./ClienteHome.css";

import useCatalogoBeta from "../../hooks/useCatalogoBeta";
import usePlantaoPaciente from "../../hooks/usePlantaoPaciente";

import PlantaoPaciente, {
  tituloPlantao,
} from "./PlantaoPaciente";

import AgendamentoPaciente, {
  ResumoAgendamentosHome,
} from "./AgendamentoPaciente";

// =====================================================
// OPÇÕES DE FILTROS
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

    coracao: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8Z" />
    ),

    usuario: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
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
        <rect
          x="3"
          y="4"
          width="18"
          height="14"
          rx="2"
        />
        <path d="M8 22h8M12 18v4" />
      </>
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    menu: (
      <path d="M4 6h16M4 12h16M4 18h16" />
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
      {desenhos[tipo]}
    </svg>
  );
}

// =====================================================
// FUNÇÕES AUXILIARES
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

function normalizar(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// =====================================================
// HOME DO PACIENTE
// =====================================================

export default function ClienteHome() {
  const navigate = useNavigate();
  const location = useLocation();

  // ===================================================
  // ESTADOS DA CONTA
  // ===================================================

  const [usuario, setUsuario] = useState(null);

  const [carregandoConta, setCarregandoConta] =
    useState(true);

  const [erroConta, setErroConta] =
    useState("");

  const [erroAcao, setErroAcao] =
    useState("");

  // ===================================================
  // ESTADOS DOS PROFISSIONAIS
  // ===================================================

  const [atualizacao, setAtualizacao] =
    useState(0);

  // ===================================================
  // FILTROS INICIAIS
  // ===================================================

  const especialidadeInicial =
    ESPECIALIDADES.includes(
      location.state?.especialidade
    )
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

  // ===================================================
  // BUSCA E ORDENAÇÃO
  // ===================================================

  const [busca, setBusca] = useState("");

  const [ordenacao, setOrdenacao] =
    useState("relevantes");

  const [tipoAtendimento, setTipoAtendimento] =
    useState("agendamento");

  // ===================================================
  // PLANTÃO PSICOLÓGICO
  // ===================================================

  const plantao = usePlantaoPaciente(
    usuario?.uid
  );

  const [profissionalPlantao, setProfissionalPlantao] =
    useState(null);

  const [estadoPlantaoAberto, setEstadoPlantaoAberto] =
    useState(false);

  // ===================================================
  // CATÁLOGO REAL DA API PROFISSIONAL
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

  const [perfilAberto, setPerfilAberto] =
    useState(null);

  const [
    profissionalAgendamento,
    setProfissionalAgendamento,
  ] = useState(null);

  // ===================================================
  // NAVEGAÇÃO
  // ===================================================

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
  // AUTENTICAÇÃO DO PACIENTE
  // ===================================================

  useEffect(() => {
    let ativo = true;
    let versao = 0;

    const cancelar = onAuthStateChanged(
      auth,

      async (conta) => {
        const atual = ++versao;

        if (!ativo) return;

        setUsuario(null);
        setProfissionalAgendamento(null);
        setProfissionalPlantao(null);
        setEstadoPlantaoAberto(false);
        setCarregandoConta(true);

        if (!conta) {
          if (ativo) {
            setCarregandoConta(false);

            navigate("/login", {
              replace: true,
            });
          }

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

          if (!ativo || atual !== versao) return;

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

            nome: dados.nome || "",

            email:
              dados.email ||
              conta.email ||
              "",
          });

          setErroConta("");

        } catch (erro) {
          if (ativo && atual === versao) {
            setErroConta(
              erro.message ||
              "Não foi possível carregar sua conta."
            );
          }

        } finally {
          if (ativo && atual === versao) {
            setCarregandoConta(false);
          }
        }
      },

      () => {
        if (ativo) {
          setErroConta(
            "Não foi possível confirmar sua sessão."
          );

          setCarregandoConta(false);
        }
      }
    );

    return () => {
      ativo = false;
      cancelar();
    };

  }, [navigate]);

  // ===================================================
  // FILTRAGEM DOS PROFISSIONAIS
  //
  // ATUALIZAÇÃO:
  // - Agendamento: exibir todos os profissionais
  //   elegíveis retornados pela API.
  // - Profissionais sem agenda continuam visíveis.
  // - Plantão: somente profissionais disponíveis.
  // ===================================================

  const resultados = useMemo(() => {
    const termo = normalizar(busca);

    const lista = profissionaisVisiveis.filter(
      (profissional) => {

        // =============================================
        // TIPO DE ATENDIMENTO
        // =============================================

        if (
          tipoAtendimento === "espontaneo" &&
          !profissional.disponivelAgora
        ) {
          return false;
        }

        // IMPORTANTE:
        // Não excluir profissionais do agendamento
        // somente porque ainda não configuraram
        // sua disponibilidade.
        //
        // O botão de agendamento será controlado
        // individualmente no card do profissional.

        // =============================================
        // SEXO DO PROFISSIONAL
        // =============================================

        if (
          filtros.sexo &&
          profissional.sexo !== filtros.sexo
        ) {
          return false;
        }

        // =============================================
        // ESPECIALIDADES
        // =============================================

        if (
          filtros.especialidade &&
          !profissional.especialidades.some(
            (item) =>
              normalizar(item).includes(
                normalizar(filtros.especialidade)
              )
          )
        ) {
          return false;
        }

        // =============================================
        // ABORDAGEM
        // =============================================

        if (
          filtros.abordagem &&
          !profissional.abordagens.some(
            (item) =>
              normalizar(item).includes(
                normalizar(filtros.abordagem)
              )
          )
        ) {
          return false;
        }

        // =============================================
        // FORMATOS DE ATENDIMENTO
        // =============================================

        if (
          filtros.formatos.length &&
          !filtros.formatos.some(
            (formato) =>
              profissional.formatos.some(
                (item) =>
                  normalizar(item).includes(
                    normalizar(formato)
                  )
              )
          )
        ) {
          return false;
        }

        // =============================================
        // BUSCA TEXTUAL
        // =============================================

        if (termo) {
          const textoBusca = normalizar(
            [
              profissional.nome,
              profissional.crp,
              profissional.biografia,
              ...profissional.especialidades,
              ...profissional.abordagens,
            ].join(" ")
          );

          if (!textoBusca.includes(termo)) {
            return false;
          }
        }

        return true;
      }
    );

    // =================================================
    // ORDENAÇÃO POR NOME
    // =================================================

    if (ordenacao === "nome") {
      lista.sort((a, b) =>
        a.nome.localeCompare(
          b.nome,
          "pt-BR"
        )
      );
    }

    // =================================================
    // ORDENAÇÃO POR DISPONIBILIDADE
    // =================================================

    if (ordenacao === "online") {
      lista.sort(
        (a, b) =>
          Number(b.disponivelAgora) -
          Number(a.disponivelAgora)
      );
    }

    return lista;

  }, [
    profissionaisVisiveis,
    busca,
    filtros,
    ordenacao,
    tipoAtendimento,
  ]);

  // ===================================================
  // FILTROS
  // ===================================================

  function alternarFormato(formato) {
    setRascunho((atual) => ({
      ...atual,

      formatos: atual.formatos.includes(formato)
        ? atual.formatos.filter(
            (item) => item !== formato
          )
        : [
            ...atual.formatos,
            formato,
          ],
    }));
  }

  function aplicarFiltros(evento) {
    evento.preventDefault();

    setFiltros({
      ...rascunho,

      formatos: [
        ...rascunho.formatos,
      ],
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
  // SAIR DA CONTA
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
  // CARREGAMENTO
  // ===================================================

  if (carregandoConta) {
    return (
      <main className="eh-pagina-estado">
        Preparando seu espaço na Elora...
      </main>
    );
  }

  if (erroConta || !usuario) {
    return (
      <main className="eh-pagina-estado">

        <h1>
          Não conseguimos abrir sua conta.
        </h1>

        <p>
          {erroConta ||
            "Faça login para continuar."}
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
  // INTERFACE
  // ===================================================

  return (
    <div className="eh-page eh-cliente">

      {/* ===============================================
          CABEÇALHO E BANNER
          =============================================== */}

      <div className="eh-topo">

        <header className="eh-header">

          <div className="eh-header-inner">

            {/* LOGO */}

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
                setMenuMobileAberto(
                  (atual) => !atual
                )
              }
            >
              <Icone tipo="menu" />
            </button>

            {/* NAVEGAÇÃO PRINCIPAL */}

            <nav
              className={`eh-nav ${
                menuMobileAberto
                  ? "eh-nav-aberto"
                  : ""
              }`}

              aria-label="Área do paciente"
            >

              {/* INÍCIO */}

              <Link
                to="/cliente"
                className="eh-nav-ativo"

                onClick={() =>
                  setMenuMobileAberto(false)
                }
              >
                <Icone tipo="inicio" />
                Início
              </Link>

              {/* BUSCAR PSICÓLOGO */}

              <a
                href="#eh-profissionais"

                onClick={() =>
                  setMenuMobileAberto(false)
                }
              >
                <Icone tipo="busca" />
                Buscar Psicólogo(a)
              </a>

              {/* MEUS ATENDIMENTOS */}

              <Link
                to="/cliente/atendimentos"

                onClick={() =>
                  setMenuMobileAberto(false)
                }
              >
                <Icone tipo="calendario" />
                Meus Atendimentos
              </Link>

              {/* TRIAGEM */}

              <Link
                to="/triagem"

                onClick={() =>
                  setMenuMobileAberto(false)
                }
              >
                <Icone tipo="coracao" />
                Triagem
              </Link>

              {/* MINHA CONTA */}

              <Link
                to="/minha-conta"

                onClick={() =>
                  setMenuMobileAberto(false)
                }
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
                  aria-label="Notificações"

                  aria-expanded={
                    notificacoesAbertas
                  }

                  onClick={() => {
                    setNotificacoesAbertas(
                      (atual) => !atual
                    );

                    setMenuContaAberto(false);
                  }}
                >
                  <Icone tipo="sino" />
                </button>

                {notificacoesAbertas && (

                  <div className="eh-popover">

                    <strong>
                      Notificações
                    </strong>

                    {plantao.pedido ? (
                      <>
                        <p>
                          {tituloPlantao(plantao.pedido)} ·{" "}
                          {plantao.pedido.psicologoNome || "Plantão"}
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
                    ) : (
                      <p>
                        {plantao.erro ||
                          "Nenhuma notificação de plantão no momento."}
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

                  aria-expanded={
                    menuContaAberto
                  }

                  onClick={() => {
                    setMenuContaAberto(
                      (atual) => !atual
                    );

                    setNotificacoesAbertas(false);
                  }}
                >

                  <span className="eh-avatar-header">
                    {iniciais(
                      usuario.nome ||
                      usuario.email
                    )}
                  </span>

                  <span aria-hidden="true">
                    ⌄
                  </span>

                </button>

                {menuContaAberto && (

                  <div className="eh-popover eh-menu-perfil">

                    <strong>
                      {primeiroNome}
                    </strong>

                    <small>
                      {usuario.email}
                    </small>

                    <Link to="/minha-conta">
                      <Icone tipo="usuario" />
                      Minha conta
                    </Link>

                    <button
                      type="button"
                      onClick={sair}
                    >
                      <Icone tipo="sair" />
                      Sair da conta
                    </button>

                  </div>
                )}

              </div>

            </div>

          </div>

        </header>

        {/* =============================================
            BANNER PRINCIPAL
            ============================================= */}

        <section
          className="eh-hero"
          aria-labelledby="eh-hero-titulo"
        >

          <div className="eh-hero-conteudo">

            <p className="eh-eyebrow">
              SEU ESPAÇO DE ACOLHIMENTO
            </p>

            <h1 id="eh-hero-titulo">

              Encontre o profissional ideal

              <br />

              para a sua{" "}

              <em>jornada.</em>

            </h1>

            <p>
              Psicólogos qualificados,
              verificados e prontos para
              caminhar com você, no seu
              tempo e com acolhimento.
            </p>

          </div>

          <div
            className="eh-hero-foto"
            aria-hidden="true"
          />

        </section>

      </div>

      {/* ===============================================
          CONTEÚDO PRINCIPAL
          =============================================== */}

      <main className="eh-container">

        <div className="eh-discovery-layout">

          {/* ===========================================
              FILTROS
              =========================================== */}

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

              {/* SEXO DO PROFISSIONAL */}

              <fieldset className="eh-filtro-grupo">

                <legend>
                  Sexo do profissional
                </legend>

                <div className="eh-sexo-opcoes">

                  {["Homem", "Mulher"].map(
                    (sexo) => (

                      <button
                        type="button"
                        key={sexo}

                        disabled={
                          !profissionaisVisiveis.some(
                            (p) => p.sexo
                          )
                        }

                        className={`eh-sexo-opcao ${
                          rascunho.sexo === sexo
                            ? "eh-sexo-ativo"
                            : ""
                        }`}

                        aria-pressed={
                          rascunho.sexo === sexo
                        }

                        onClick={() =>
                          setRascunho(
                            (atual) => ({
                              ...atual,

                              sexo:
                                atual.sexo === sexo
                                  ? ""
                                  : sexo,
                            })
                          )
                        }
                      >
                        <Icone tipo="usuario" />

                        {sexo}

                      </button>
                    )
                  )}

                </div>

                {!profissionaisVisiveis.some(
                  (p) => p.sexo
                ) && (
                  <small>
                    Não informado no catálogo atual.
                  </small>
                )}

              </fieldset>

              {/* ESPECIALIDADES */}

              <label className="eh-filtro-select">

                Especialidade

                <select
                  value={rascunho.especialidade}

                  onChange={(evento) =>
                    setRascunho(
                      (atual) => ({
                        ...atual,

                        especialidade:
                          evento.target.value,
                      })
                    )
                  }
                >

                  <option value="">
                    Todas as especialidades
                  </option>

                  {ESPECIALIDADES.map(
                    (especialidade) => (

                      <option
                        key={especialidade}
                        value={especialidade}
                      >
                        {especialidade}
                      </option>
                    )
                  )}

                </select>

              </label>

              {/* ABORDAGEM */}

              <label className="eh-filtro-select">

                Abordagem

                <select
                  value={rascunho.abordagem}

                  onChange={(evento) =>
                    setRascunho(
                      (atual) => ({
                        ...atual,

                        abordagem:
                          evento.target.value,
                      })
                    )
                  }
                >

                  <option value="">
                    Todas as abordagens
                  </option>

                  {ABORDAGENS.map(
                    (abordagem) => (

                      <option
                        key={abordagem}
                        value={abordagem}
                      >
                        {abordagem}
                      </option>
                    )
                  )}

                </select>

              </label>

              {/* FORMATO DE ATENDIMENTO */}

              <fieldset className="eh-filtro-grupo">

                <legend>
                  Formato de atendimento
                </legend>

                <div className="eh-checks">

                  {FORMATOS.map((formato) => (

                    <label key={formato}>

                      <input
                        type="checkbox"

                        checked={
                          rascunho.formatos.includes(
                            formato
                          )
                        }

                        onChange={() =>
                          alternarFormato(formato)
                        }
                      />

                      {formato}

                    </label>
                  ))}

                </div>

              </fieldset>

              {/* APLICAR FILTROS */}

              <button
                className="eh-botao-roxo eh-aplicar"
                type="submit"
              >
                <Icone tipo="filtro" />

                Aplicar filtros

              </button>

            </form>

          </aside>

          {/* ===========================================
              RESULTADOS
              =========================================== */}

          <section
            className="eh-resultados"
            id="eh-profissionais"
            aria-labelledby="eh-titulo-profissionais"
          >

            {/* BUSCA E ORDENAÇÃO */}

            <div className="eh-busca-linha">

              <label className="eh-busca">

                <Icone tipo="busca" />

                <span className="eh-visualmente-oculto">
                  Buscar psicólogos
                </span>

                <input
                  type="search"
                  value={busca}

                  onChange={(evento) =>
                    setBusca(evento.target.value)
                  }

                  placeholder="Buscar por nome, abordagem, especialidade..."
                />

              </label>

              <label className="eh-ordenar">

                Ordenar por:

                <select
                  value={ordenacao}

                  onChange={(evento) =>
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

            {/* TIPO DE ATENDIMENTO */}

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
                  setTipoAtendimento("agendamento")
                }
              >
                <Icone tipo="calendario" />

                Agendamento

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
                  setTipoAtendimento("espontaneo")
                }
              >
                <Icone tipo="raio" />

                Plantão Psicológico

              </button>

            </div>

            {/* CONTADOR DE PROFISSIONAIS */}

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

            {/* =========================================
                ESTADOS DA BUSCA
                ========================================= */}

            {erroProfissionais ? (

              <div
                className="eh-feedback-busca"
                role="alert"
              >

                <h3>
                  Não foi possível consultar
                  a rede da Elora.
                </h3>

                <p>
                  {erroProfissionais}
                </p>

                <button
                  type="button"
                  className="eh-botao-roxo"

                  onClick={() =>
                    setAtualizacao(
                      (valor) => valor + 1
                    )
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

                <h3>
                  Buscando profissionais
                  verificados...
                </h3>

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

              /* =======================================
                 LISTA DE PROFISSIONAIS
                 ======================================= */

              <div className="eh-lista">

                {resultados.map((profissional) => {

                  const aberto =
                    perfilAberto === profissional.id;

                  return (

                    <article
                      className="eh-profissional"
                      key={profissional.id}
                    >

                      {/* PERFIL BÁSICO */}

                      <div className="eh-perfil-basico">

                        {/* FOTO DO PROFISSIONAL */}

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
                              {iniciais(
                                profissional.nome
                              )}
                            </span>

                          )}

                        </div>

                        {/* INFORMAÇÕES DO PROFISSIONAL */}

                        <div className="eh-profissional-info">

                          <div className="eh-nome-linha">

                            <h3>
                              {profissional.nome}
                            </h3>

                            {profissional.contaTeste ? (

                              <span className="ap-tag">
                                Participante da BETA
                              </span>

                            ) : (

                              <span
                                className="eh-verificado"
                                title="Perfil verificado"
                              >

                                <Icone
                                  tipo="check"
                                  tamanho={14}
                                />

                              </span>

                            )}

                          </div>

                          {/* CRP */}

                          <p className="eh-crp">

                            {profissional.contaTeste
                              ? `CRP ${profissional.crp || "não informado"} · não verificado na BETA`
                              : `CRP ${profissional.crp}`}

                          </p>

                          {/* DISPONIBILIDADE */}

                          {profissional.disponivelAgora && (

                            <span className="eh-online">

                              <i />

                              Disponível agora

                            </span>

                          )}

                          {/* ABORDAGENS */}

                          {profissional.abordagens.length > 0 && (

                            <p className="eh-abordagem">

                              Abordagem:{" "}

                              {profissional.abordagens.join(", ")}

                            </p>

                          )}

                          {/* ESPECIALIDADES */}

                          <div className="eh-tags">

                            {profissional.especialidades
                              .slice(0, 4)
                              .map((tema) => (

                                <span key={tema}>
                                  {tema}
                                </span>

                              ))}

                          </div>

                        </div>

                      </div>

                      {/* =================================
                          DISPONIBILIDADE E AGENDA

                          ATUALIZADO:
                          Profissionais sem agenda ativa
                          continuam visíveis no catálogo.
                          ================================= */}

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
                              Agendamento indisponível no momento.
                            </p>

                          ) : profissional.proximosHorarios.length > 0 ? (

                            <div className="eh-horarios">

                              {profissional.proximosHorarios.map(
                                (horario) => (

                                  <span key={horario}>
                                    {horario}
                                  </span>

                                )
                              )}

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

                        {/* FORMATOS */}

                        {profissional.formatos.length > 0 && (

                          <p className="eh-formatos">

                            <Icone
                              tipo="monitor"
                              tamanho={16}
                            />

                            {profissional.formatos.join(" · ")}

                          </p>

                        )}

                      </div>

                      {/* =================================
                          AÇÕES DO PERFIL
                          ================================= */}

                      <div className="eh-perfil-acoes">

                        {/* VISUALIZAR PERFIL */}

                        <button
                          type="button"
                          className="eh-botao-roxo"
                          aria-expanded={aberto}

                          onClick={() =>
                            setPerfilAberto(
                              aberto
                                ? null
                                : profissional.id
                            )
                          }
                        >

                          {aberto
                            ? "Fechar perfil"
                            : "Ver perfil"}

                        </button>

                        {/* ===============================
                            AGENDAR SESSÃO

                            ATUALIZADO:
                            Bloquear o agendamento quando
                            a agenda não estiver habilitada.

                            Preservar todas as condições
                            de segurança do plantão.
                            =============================== */}

                        <button
                          type="button"
                          className="eh-botao-contorno"

                          disabled={
                            tipoAtendimento === "agendamento"

                              ? !profissional.aceitaAgendamentos

                              : !profissional.disponivelAgora ||
                                !plantao.verificado ||
                                plantao.ocupado
                          }

                          title={
                            tipoAtendimento === "agendamento"

                              ? profissional.aceitaAgendamentos

                                ? "Solicitar horário com este profissional"

                                : "Agendamento indisponível no momento"

                              : "Solicitar atendimento espontâneo"
                          }

                          onClick={() => {

                            if (
                              tipoAtendimento === "agendamento"
                            ) {

                              if (
                                !profissional.aceitaAgendamentos
                              ) {
                                return;
                              }

                              setProfissionalAgendamento(
                                profissional
                              );

                            } else {

                              plantao.limparErro();

                              setProfissionalPlantao(
                                profissional
                              );

                            }

                          }}
                        >

                          {tipoAtendimento === "agendamento"

                            ? profissional.aceitaAgendamentos

                              ? "Agendar sessão"

                              : "Agenda indisponível"

                            : "Solicitar atendimento"}

                        </button>

                      </div>

                      {/* =================================
                          DETALHES DO PERFIL
                          ================================= */}

                      {aberto && (

                        <div className="eh-detalhe">

                          <p>

                            <strong>Sobre:</strong>{" "}

                            {profissional.biografia ||
                              "Descrição profissional ainda não informada."}

                          </p>

                          <p>

                            <strong>Especialidades:</strong>{" "}

                            {profissional.especialidades.join(", ") ||
                              "Não informadas"}

                          </p>

                          <p>

                            <strong>Abordagens:</strong>{" "}

                            {profissional.abordagens.join(", ") ||
                              "Não informadas"}

                          </p>

                          <p>

                            <strong>CRP:</strong>{" "}

                            {profissional.crp || "Não informado"} · não verificado na BETA.

                          </p>

                          <p>

                            <strong>Modalidades:</strong>{" "}

                            {profissional.formatos.join(", ") ||
                              "Não informadas"}

                          </p>

                        </div>

                      )}

                    </article>

                  );

                })}

              </div>

            )}

          </section>

        </div>

        {/* =============================================
            MEUS ATENDIMENTOS
            ============================================= */}

        <section
          id="eh-atendimentos"
          className="eh-atendimentos"
        >

          <div className="eh-atendimentos-topo">

            <div>

              <p className="eh-eyebrow">
                SUA JORNADA
              </p>

              <h2>
                Meus atendimentos
              </h2>

              <p>
                Acompanhe suas consultas
                e compromissos.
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

        {/* ERROS DE AÇÕES */}

        {erroAcao && (

          <p
            className="eh-erro-acao"
            role="alert"
          >
            {erroAcao}
          </p>

        )}

      </main>

      {/* ===============================================
          RODAPÉ — CENTRAL DE FEEDBACK ELORA BETA
          =============================================== */}

      <footer className="eh-footer">

        {/* MARCA ELORA */}

        <span>elora</span>

        {/* CENTRAL DE SUGESTÕES E FEEDBACKS */}

        <FeedbackElora />

        {/* FRASE INSTITUCIONAL */}

        <p>
          Seu espaço de cuidado
          e bem-estar.
        </p>

      </footer>

      {/* ===============================================
          MODAL DE PLANTÃO PSICOLÓGICO
          =============================================== */}

      <PlantaoPaciente
        key={usuario.uid}
        uid={usuario.uid}
        controle={plantao}

        profissional={profissionalPlantao}

        abrirEstado={estadoPlantaoAberto}

        bloqueado={
          Boolean(profissionalAgendamento)
        }

        onFechar={() => {
          setProfissionalPlantao(null);
          setEstadoPlantaoAberto(false);
        }}
      />

      {/* ===============================================
          MODAL DE AGENDAMENTO
          =============================================== */}

      {profissionalAgendamento && (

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