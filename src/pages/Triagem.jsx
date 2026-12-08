import {
  Link,
  useNavigate,
} from "react-router-dom";

import CabecalhoPacienteTriagem
  from "../components/CabecalhoPacienteTriagem";

import {
  useAcessoTriagem,
  listarTriagensTemporarias,
  formatarDataTriagem,
} from "../services/triagemTemporaria";

import "./Triagem.css";

// =====================================================
// ELORA — CENTRAL DE TRIAGENS
// BETA 0.4
// =====================================================

// =====================================================
// ÍCONES COMPARTILHADOS
// =====================================================

export function IconeTriagem({
  nome,
  tamanho = 22,
}) {
  const desenhos = {
    voltar: (
      <path d="M20 12H4m6-6-6 6 6 6" />
    ),

    seta: (
      <path d="M4 12h16m-6-6 6 6-6 6" />
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    documento: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6M8 13h8M8 17h6" />
      </>
    ),

    conversa: (
      <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l2-5a8.5 8.5 0 1 1 15-3.5Z" />
    ),

    historico: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5M12 7v5l3 2" />
      </>
    ),

    coracao: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l7.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
    ),

    escudo: (
      <>
        <path d="M12 2 3 6v6c0 5 4 8 9 10 5-2 9-5 9-10V6l-9-4Z" />
        <path d="m8 12 3 3 5-6" />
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
        <path d="m22 2-7 20-4-9-9-4 20-7Z" />
        <path d="M22 2 11 13" />
      </>
    ),

    adicionar: (
      <path d="M12 5v14M5 12h14" />
    ),

    baixar: (
      <>
        <path d="M12 3v12m-5-5 5 5 5-5" />
        <path d="M4 16v5h16v-5" />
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
// ESTRUTURA COMPARTILHADA
// =====================================================

export function EstruturaTriagem({
  children,

  usuario = null,

  onVoltar,
  onSair,

  voltarPara = "/cliente",
  voltarTexto = "Voltar ao início",

  ocupado = false,
  modoInicial = false,
}) {
  const navigate = useNavigate();

  function voltar() {
    if (ocupado) return;

    if (onVoltar) {
      void onVoltar(voltarPara);
      return;
    }

    navigate(voltarPara);
  }

  const navegacaoNormal =
    Boolean(usuario) &&
    !modoInicial;

  return (
    <div className="el-triagem">

      {navegacaoNormal ? (

        <CabecalhoPacienteTriagem
          usuario={usuario}
          ocupado={ocupado}
          onNavegar={onVoltar}
          onSair={onSair}
        />

      ) : (

        <header className="el-triagem-header">

          <button
            type="button"
            className="el-triagem-brand"
            disabled={ocupado}
            onClick={voltar}
            aria-label="Elora — voltar"
          >

            <img
              src="/images/logo-elora.png"
              alt=""
            />

            <span>elora</span>

          </button>

          <button
            type="button"
            className="el-triagem-voltar"
            disabled={ocupado}
            onClick={voltar}
          >

            <IconeTriagem
              nome="voltar"
              tamanho={18}
            />

            {voltarTexto}

          </button>

        </header>

      )}

      {children}

    </div>
  );
}

// =====================================================
// PROTEÇÃO DE ACESSO À TRIAGEM
//
// carregarHistorico=true:
// consulta as triagens salvas no backend.
//
// carregarHistorico=false:
// valida somente o acesso do paciente.
// Utilizado na página de conversa.
// =====================================================

export function AcessoTriagem({
  children,

  carregarHistorico = true,
}) {
  const acesso =
    useAcessoTriagem(
      carregarHistorico
    );

  if (
    acesso.status === "autorizado"
  ) {
    return children(
      acesso.usuario
    );
  }

  const mensagens = {
    verificando: {
      titulo:
        "Preparando seu espaço",

      descricao:
        carregarHistorico

          ? "Estamos verificando seu acesso e consultando suas triagens."

          : "Estamos verificando seu acesso à triagem.",
    },

    login: {
      titulo:
        "Acesse sua conta",

      descricao:
        "Entre na área do paciente para realizar sua triagem.",
    },

    email: {
      titulo:
        "Confirme seu e-mail",

      descricao:
        "A confirmação do e-mail é necessária para acessar esta funcionalidade.",
    },

    negado: {
      titulo:
        "Acesso indisponível",

      descricao:
        "Esta página é destinada à área do paciente.",
    },

    erro: {
      titulo:
        "Não foi possível continuar",

      descricao:
        acesso.erro ||
        "Não foi possível consultar o serviço de triagem.",
    },
  };

  const mensagem =
    mensagens[acesso.status] ||
    mensagens.erro;

  return (
    <EstruturaTriagem
      voltarPara={
        acesso.status === "negado" ||
        acesso.status === "login"

          ? "/"

          : "/cliente"
      }
    >

      <main className="el-triagem-acesso">

        <div className="el-triagem-card">

          {acesso.status === "verificando" ? (

            <div
              className="el-triagem-spinner"
              role="status"
              aria-label="Carregando"
            />

          ) : (

            <span className="el-triagem-icone-grande">

              <IconeTriagem
                nome="escudo"
                tamanho={34}
              />

            </span>

          )}

          <h1>
            {mensagem.titulo}
          </h1>

          <p role={
            acesso.status === "erro"
              ? "alert"
              : undefined
          }>
            {mensagem.descricao}
          </p>

          {acesso.status === "erro" && (

            <>

              <button
                type="button"
                className="el-triagem-btn el-triagem-btn-primary"
                onClick={() =>
                  window.location.reload()
                }
              >
                Tentar novamente
              </button>

              <Link
                to="/cliente"
                className="el-triagem-text-link"
              >
                Voltar à área do paciente
              </Link>

            </>

          )}

          {["login", "email"].includes(
            acesso.status
          ) && (

            <Link
              to="/login"
              className="el-triagem-btn el-triagem-btn-primary"
            >
              Acessar minha conta
            </Link>

          )}

          {acesso.status === "negado" && (

            <Link
              to="/"
              className="el-triagem-btn el-triagem-btn-primary"
            >
              Voltar ao início
            </Link>

          )}

        </div>

      </main>

    </EstruturaTriagem>
  );
}

// =====================================================
// CENTRAL DE TRIAGENS
// =====================================================

function CentralTriagem({
  usuario,
}) {
  const registros =
    listarTriagensTemporarias(
      usuario.uid
    );

  const ultimaTriagem =
    registros[0] || null;

  return (
    <EstruturaTriagem
      usuario={usuario}
    >

      <main className="el-triagem-container">

        {/* BANNER */}

        <section className="el-triagem-hero">

          <div
            className="el-triagem-hero-watermark"
            aria-hidden="true"
          />

          <div className="el-triagem-hero-content">

            <p className="el-triagem-eyebrow">
              SEU ESPAÇO DE CUIDADO
            </p>

            <h1>
              Minha <em>triagem.</em>
            </h1>

            <p className="el-triagem-hero-description">
              Compartilhe o que está vivendo e
              prepare sua conversa com um profissional.
            </p>

          </div>

          <div className="el-triagem-hero-symbol">

            <IconeTriagem
              nome="coracao"
              tamanho={44}
            />

          </div>

        </section>

        <div className="el-triagem-dashboard">

          {/* COLUNA PRINCIPAL */}

          <section className="el-triagem-main">

            {/* ESTADO SEM TRIAGEM */}

            {!ultimaTriagem ? (

              <div className="el-triagem-card el-triagem-empty">

                <span className="el-triagem-icone-grande">

                  <IconeTriagem
                    nome="conversa"
                    tamanho={30}
                  />

                </span>

                <span className="el-triagem-status el-triagem-status-pendente">
                  Triagem não realizada
                </span>

                <h2>
                  Vamos conversar um pouco?
                </h2>

                <p>
                  A triagem ajuda a organizar seu
                  relato antes do atendimento.
                  Realize quando desejar.
                </p>

                <Link
                  to="/triagem/perguntas"
                  className="el-triagem-btn el-triagem-btn-primary"
                >
                  Realizar minha triagem

                  <IconeTriagem
                    nome="seta"
                    tamanho={19}
                  />

                </Link>

                <Link
                  to="/cliente"
                  className="el-triagem-text-link"
                >
                  Pular por enquanto
                </Link>

              </div>

            ) : (

              /* ÚLTIMA TRIAGEM CONCLUÍDA */

              <div className="el-triagem-card el-triagem-latest">

                <div className="el-triagem-card-top">

                  <span className="el-triagem-icone-grande el-triagem-icone-success">

                    <IconeTriagem
                      nome="check"
                      tamanho={30}
                    />

                  </span>

                  <span className="el-triagem-status el-triagem-status-concluida">
                    Concluída
                  </span>

                </div>

                <p className="el-triagem-eyebrow">
                  ÚLTIMA TRIAGEM
                </p>

                <h2>
                  Sua triagem está concluída.
                </h2>

                <p>
                  Realizada em{" "}

                  {formatarDataTriagem(
                    ultimaTriagem.criadoEm
                  )}.
                </p>

                <p>
                  Seu resumo está registrado
                  na sua conta.
                </p>

                <div className="el-triagem-latest-actions">

                  <Link
                    to={`/triagem/resumo?id=${ultimaTriagem.id}`}
                    className="el-triagem-btn el-triagem-btn-primary"
                  >
                    Visualizar resumo

                    <IconeTriagem
                      nome="documento"
                      tamanho={18}
                    />

                  </Link>

                  <Link
                    to="/triagem/perguntas"
                    className="el-triagem-btn el-triagem-btn-outline"
                  >

                    <IconeTriagem
                      nome="adicionar"
                      tamanho={18}
                    />

                    Nova triagem

                  </Link>

                </div>

              </div>

            )}

            {/* HISTÓRICO PERMANENTE */}

            <div className="el-triagem-card el-triagem-historico">

              <div className="el-triagem-section-heading">

                <div>

                  <p className="el-triagem-eyebrow">
                    SUA JORNADA
                  </p>

                  <h2>
                    Histórico de triagens
                  </h2>

                </div>

                <span className="el-triagem-count">
                  {registros.length}
                </span>

              </div>

              {registros.length === 0 ? (

                <div className="el-triagem-history-empty">

                  <IconeTriagem
                    nome="historico"
                    tamanho={27}
                  />

                  <div>

                    <strong>
                      Nenhuma triagem realizada
                    </strong>

                    <p>
                      Suas triagens concluídas
                      aparecerão aqui.
                    </p>

                  </div>

                </div>

              ) : (

                <div className="el-triagem-history-list">

                  {registros.map(
                    (registro, indice) => (

                      <Link
                        key={registro.id}
                        to={`/triagem/resumo?id=${registro.id}`}
                        className="el-triagem-history-item"
                      >

                        <span className="el-triagem-history-icon">

                          <IconeTriagem
                            nome="documento"
                            tamanho={21}
                          />

                        </span>

                        <div className="el-triagem-history-info">

                          <strong>
                            Triagem #
                            {String(
                              registros.length - indice
                            ).padStart(2, "0")}
                          </strong>

                          <small>

                            {formatarDataTriagem(
                              registro.criadoEm
                            )}

                            {" · "}Concluída

                          </small>

                          {indice === 0 && (

                            <span>
                              Mais recente
                            </span>

                          )}

                        </div>

                        <IconeTriagem
                          nome="seta"
                          tamanho={19}
                        />

                      </Link>

                    )
                  )}

                  {registros.length >= 100 && (

                    <p>
                      Exibindo as 100 triagens
                      mais recentes.
                    </p>

                  )}

                </div>

              )}

            </div>

          </section>

          {/* COLUNA AUXILIAR */}

          <aside className="el-triagem-sidebar">

            <div className="el-triagem-card">

              <p className="el-triagem-eyebrow">
                COMO FUNCIONA
              </p>

              <h2>
                No seu ritmo.
              </h2>

              <div className="el-triagem-step">

                <span>01</span>

                <div>

                  <strong>
                    Compartilhe
                  </strong>

                  <p>
                    Conte o que traz você à Elora.
                  </p>

                </div>

              </div>

              <div className="el-triagem-step">

                <span>02</span>

                <div>

                  <strong>
                    Converse
                  </strong>

                  <p>
                    Responda às perguntas relacionadas
                    ao seu relato.
                  </p>

                </div>

              </div>

              <div className="el-triagem-step">

                <span>03</span>

                <div>

                  <strong>
                    Receba seu resumo
                  </strong>

                  <p>
                    Consulte as informações
                    organizadas durante a conversa.
                  </p>

                </div>

              </div>

            </div>

            <div className="el-triagem-notice">

              <IconeTriagem
                nome="escudo"
                tamanho={23}
              />

              <div>

                <strong>
                  Seu histórico
                </strong>

                <p>
                  Suas triagens concluídas ficam
                  registradas na sua conta e podem
                  ser consultadas posteriormente.
                </p>

                <p>
                  Realizar uma nova triagem não
                  substitui seus registros anteriores.
                </p>

              </div>

            </div>

            <div className="el-triagem-notice">

              <IconeTriagem
                nome="info"
                tamanho={23}
              />

              <div>

                <strong>
                  Ambiente experimental
                </strong>

                <p>
                  Utilize somente relatos fictícios.
                  A triagem não constitui diagnóstico
                  psicológico nem substitui atendimento
                  profissional ou de emergência.
                </p>

              </div>

            </div>

          </aside>

        </div>

      </main>

    </EstruturaTriagem>
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function Triagem() {
  return (
    <AcessoTriagem
      carregarHistorico={true}
    >

      {usuario => (

        <CentralTriagem
          key={usuario.uid}
          usuario={usuario}
        />

      )}

    </AcessoTriagem>
  );
}