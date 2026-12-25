import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  createPortal,
} from "react-dom";

import {
  doc,
  onSnapshot,
} from "firebase/firestore";

import {
  auth,
  db,
} from "../firebase";

import usePlantaoSessao from "../hooks/usePlantaoSessao";

import usePlantaoPsicologo from "../hooks/usePlantaoPsicologo";

import BotaoEntrarSessao from "../pages/atendimento/BotaoEntrarSessao";

import "./PlantaoPsicologico.css";

// =====================================================
// ELORA — PLANTÃO PSICOLÓGICO
// BETA 0.1
//
// Solicitações reais.
// Nenhum paciente ou atendimento mockado.
// =====================================================

// =====================================================
// ÍCONES
// =====================================================

function Icone({
  nome,
  tamanho = 22,
}) {
  const desenhos = {
    coracao: (
      <>
        <path d="M12 20.4s-7.6-4.5-9.3-9.5C1.6 7.5 3.8 4.4 7 4.4c2 0 3.6 1 5 2.9 1.4-1.9 3-2.9 5-2.9 3.2 0 5.4 3.1 4.3 6.5-1.7 5-9.3 9.5-9.3 9.5Z" />

        <path d="M3.2 12.6h4.3l1.8-3.4 2.7 6.4 2.1-4.2 1.1 1.2h5.6" />
      </>
    ),

    video: (
      <>
        <rect
          x="2"
          y="5"
          width="14"
          height="14"
          rx="3"
        />

        <path d="m16 9 6-4v14l-6-4" />
      </>
    ),

    mensagem: (
      <path d="M4 4h16v13H8l-4 4z" />
    ),

    relogio: (
      <>
        <circle
          cx="12"
          cy="12"
          r="9"
        />

        <path d="M12 7v5l4 3" />
      </>
    ),

    triagem: (
      <>
        <rect
          x="5"
          y="4"
          width="14"
          height="18"
          rx="2"
        />

        <rect
          x="9"
          y="2"
          width="6"
          height="5"
          rx="1"
        />

        <path d="M8 12h8M8 16h8" />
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

        <path d="M8 3v4M16 3v4M3 10h18" />
      </>
    ),

    escudo: (
      <>
        <path d="m12 2 9 4v6c0 6-4.5 9-9 10-4.5-1-9-4-9-10V6z" />

        <path d="m8 12 3 3 5-6" />
      </>
    ),

    info: (
      <>
        <circle
          cx="12"
          cy="12"
          r="9"
        />

        <path d="M12 11v6M12 7h.01" />
      </>
    ),

    voltar: (
      <path d="m15 18-6-6 6-6" />
    ),

    avancar: (
      <path d="m9 18 6-6-6-6" />
    ),

    check: (
      <path d="m4 12 5 5L20 6" />
    ),

    fechar: (
      <path d="m6 6 12 12M18 6 6 18" />
    ),

    expandir: (
      <path d="m6 9 6 6 6-6" />
    ),

    recolher: (
      <path d="m6 15 6-6 6 6" />
    ),

    atualizar: (
      <>
        <path d="M20 11a8 8 0 1 0-2 6" />

        <path d="M20 4v7h-7" />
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
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {desenhos[nome] || desenhos.info}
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
      .filter(Boolean)
      .slice(0, 2)
      .map(parte => parte[0])
      .join("")
      .toUpperCase() || "EL"
  );
}

function tempoRestante(
  expiraEm,
  agora
) {
  const segundos = Math.max(
    0,

    Math.ceil(
      (expiraEm - agora) / 1000
    )
  );

  return (
    `${Math.floor(segundos / 60)}:` +

    String(
      segundos % 60
    ).padStart(2, "0")
  );
}

function lerSolicitacaoFechada(uid) {
  try {
    return sessionStorage.getItem(
      `elora:plantao:profissional:fechado:${uid}`
    ) || "";

  } catch {
    return "";
  }
}

function registrarSolicitacaoFechada(
  uid,
  id
) {
  try {
    sessionStorage.setItem(
      `elora:plantao:profissional:fechado:${uid}`,
      id
    );

  } catch {
    // O estado local continua funcionando.
  }
}

// =====================================================
// CONSULTAR ATENDIMENTO ACEITO
//
// Confirma o registro diretamente no Firestore.
// Não libera a sala com base somente na resposta da API.
// =====================================================

function useAtendimentoPlantao(
  uid,
  pedido
) {
  const [estado, setEstado] =
    useState(null);

  const agendamentoId =
    pedido?.status === "aceito"

      ? pedido.agendamentoId

      : null;

  const solicitacaoId =
    pedido?.id;

  const pacienteUid =
    pedido?.pacienteUid;

  useEffect(() => {
    setEstado(null);

    if (
      !uid ||
      !agendamentoId ||
      !solicitacaoId ||
      !pacienteUid
    ) {
      return;
    }

    let vivo = true;

    const referencia = doc(
      db,

      "agendamentos",

      agendamentoId
    );

    const cancelar = onSnapshot(
      referencia,

      {
        includeMetadataChanges: true,
      },

      snapshot => {
        if (
          !vivo ||
          auth.currentUser?.uid !== uid
        ) {
          return;
        }

        // Não confiar somente no cache local.

        if (
          snapshot.metadata.fromCache ||

          snapshot.metadata.hasPendingWrites
        ) {
          setEstado(null);

          return;
        }

        const atendimento =
          snapshot.data();

        if (
          !snapshot.exists() ||

          atendimento.psicologoUid !== uid ||

          atendimento.pacienteUid !== pacienteUid ||

          atendimento.tipoAtendimento !== "espontaneo" ||

          atendimento.solicitacaoPlantaoId !==
            solicitacaoId
        ) {
          setEstado({
            uid,

            agendamentoId,

            atendimento: null,

            erro:
              "Não foi possível confirmar o atendimento.",
          });

          return;
        }

        setEstado({
          uid,

          agendamentoId,

          atendimento: {
            ...atendimento,

            id: snapshot.id,
          },

          erro: "",
        });
      },

      () => {
        if (vivo) {
          setEstado({
            uid,

            agendamentoId,

            atendimento: null,

            erro:
              "Não foi possível confirmar a sala. Consulte Minha Agenda.",
          });
        }
      }
    );

    return () => {
      vivo = false;

      cancelar();
    };

  }, [
    uid,
    agendamentoId,
    solicitacaoId,
    pacienteUid,
  ]);

  const atual =
    uid &&
    agendamentoId &&
    estado &&
    estado.uid === uid &&
    estado.agendamentoId === agendamentoId

      ? estado

      : null;

  return {
    atendimento:
      atual?.atendimento ?? null,

    erro:
      atual?.erro || "",

    carregando:
      Boolean(
        uid &&
        agendamentoId &&
        !atual
      ),
  };
}

// =====================================================
// POP-UP CENTRALIZADO
// =====================================================

function ModalSolicitacao({
  pedido,
  agora,
  controle,
  sala,
  fechar,
}) {
  const [detalhes, setDetalhes] =
    useState(false);

  const [triagemAberta, setTriagemAberta] =
    useState(false);

  const modal =
    useRef(null);

  const fecharRef =
    useRef(fechar);

  fecharRef.current =
    fechar;

  const aceito =
    pedido.status === "aceito";

  const nomePaciente =
    pedido.pacienteNome ||
    "Paciente da Elora";

  const prazoEncerrado =
    agora >= pedido.expiraEm;

  const bloqueado =
    controle.ocupado ||

    !controle.verificado ||

    prazoEncerrado;

  const mensagemErro =
    controle.erroAcao ||
    controle.erro;

  // ===================================================
  // CONTROLE DE FOCO E TECLADO
  // ===================================================

  useEffect(() => {
    const elementoAnterior =
      document.activeElement;

    const overflowAnterior =
      document.body.style.overflow;

    document.body.style.overflow =
      "hidden";

    modal.current?.focus();

    function controlarTeclado(evento) {
      if (evento.key === "Escape") {
        evento.preventDefault();

        // Não interpretar Escape como recusa.

        fecharRef.current?.();

        return;
      }

      if (evento.key !== "Tab") {
        return;
      }

      const botoes = Array.from(
        modal.current?.querySelectorAll(
          "button:not(:disabled)"
        ) || []
      );

      if (!botoes.length) {
        evento.preventDefault();

        modal.current?.focus();

        return;
      }

      const primeiro =
        botoes[0];

      const ultimo =
        botoes.at(-1);

      if (
        evento.shiftKey &&

        (
          document.activeElement === primeiro ||

          document.activeElement === modal.current
        )
      ) {
        evento.preventDefault();

        ultimo.focus();

      } else if (
        !evento.shiftKey &&

        document.activeElement === ultimo
      ) {
        evento.preventDefault();

        primeiro.focus();
      }
    }

    document.addEventListener(
      "keydown",
      controlarTeclado
    );

    return () => {
      document.removeEventListener(
        "keydown",
        controlarTeclado
      );

      document.body.style.overflow =
        overflowAnterior;

      elementoAnterior?.focus();
    };

  }, []);

  useEffect(() => {
    modal.current?.focus();

  }, [
    detalhes,
    pedido.status,
  ]);

  // ===================================================
  // INTERFACE
  // ===================================================

  return createPortal(
    <div className="pp-overlay">

      <section
        ref={modal}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pp-titulo"
        className={`pp-modal ${
          detalhes || aceito

            ? "pp-modal-detalhes"

            : ""
        }`}
      >

        {/* ===========================================
            CABEÇALHO
        =========================================== */}

        <header className="pp-cabecalho">

          <span className="pp-icone">
            <Icone
              nome={aceito ? "check" : "coracao"}
              tamanho={35}
            />
          </span>

          <div className="pp-cabecalho-texto">

            <small>
              ELORA · PLANTÃO PSICOLÓGICO
            </small>

            <h2 id="pp-titulo">

              {aceito

                ? "Atendimento confirmado"

                : detalhes

                  ? "Detalhes da solicitação"

                  : "Nova solicitação de atendimento"}

            </h2>

            <p>
              {aceito

                ? "O paciente foi informado sobre o aceite."

                : detalhes

                  ? "Informações iniciais para o atendimento imediato."

                  : "Um paciente solicitou atendimento imediato."}
            </p>

          </div>

          {aceito && (
            <button
              type="button"
              className="pp-fechar"
              aria-label="Fechar solicitação"
              onClick={fechar}
            >
              <Icone
                nome="fechar"
                tamanho={21}
              />
            </button>
          )}

        </header>

        {/* ===========================================
            CONTEÚDO
        =========================================== */}

        <div className="pp-corpo">

          <div className="pp-teste">

            <Icone
              nome="info"
              tamanho={16}
            />

            BETA 0.1 · Atendimento de homologação

          </div>

          {/* =========================================
              IDENTIFICAÇÃO REAL DO PACIENTE
          ========================================= */}

          <div className="pp-paciente">

            <span className="pp-avatar">

              {iniciais(nomePaciente)}

            </span>

            <div>

              <strong>
                {nomePaciente}
              </strong>

              <p>
                Atendimento espontâneo · Online
              </p>

              <span className="pp-status-paciente">

                <span className="pp-bolinha-online" />

                {aceito

                  ? "Solicitação aceita"

                  : "Solicitação recebida"}

              </span>

            </div>

          </div>

          {/* =========================================
              MOTIVO REAL DA SOLICITAÇÃO
          ========================================= */}

          <div className="pp-motivo">

            <div className="pp-motivo-titulo">

              <Icone
                nome={
                  aceito
                    ? "video"
                    : "mensagem"
                }
                tamanho={23}
              />

              <strong>

                {aceito

                  ? "Atendimento confirmado"

                  : "Motivo da solicitação"}

              </strong>

              {!aceito && (
                <span className="pp-tempo">

                  <Icone
                    nome="relogio"
                    tamanho={16}
                  />

                  {tempoRestante(
                    pedido.expiraEm,
                    agora
                  )}

                </span>
              )}

            </div>

            <p>

              {pedido.motivo ||

                "O paciente não informou um motivo para a solicitação."}

            </p>

          </div>

          {/* =========================================
              METADADOS DO ATENDIMENTO
          ========================================= */}

          <div className="pp-metadados">

            <span>

              <Icone
                nome="video"
                tamanho={22}
              />

              Atendimento imediato

            </span>

            <span>

              <Icone
                nome="relogio"
                tamanho={20}
              />

              {pedido.duracao} minutos

            </span>

            {!aceito && (
              <span>

                Prazo restante:{" "}

                <strong>
                  {tempoRestante(
                    pedido.expiraEm,
                    agora
                  )}
                </strong>

              </span>
            )}

          </div>

          {/* =========================================
              DETALHES DA SOLICITAÇÃO
          ========================================= */}

          {detalhes && !aceito && (
            <>

              <section className="pp-triagem">

                <button
                  type="button"
                  className="pp-triagem-topo"
                  aria-expanded={triagemAberta}
                  aria-controls="pp-triagem-conteudo"
                  onClick={() =>
                    setTriagemAberta(v => !v)
                  }
                >

                  <Icone
                    nome="triagem"
                    tamanho={29}
                  />

                  <div>

                    <strong>
                      Triagem inicial Elora
                    </strong>

                    <small>
                      Nenhuma triagem compartilhada
                    </small>

                  </div>

                  <Icone
                    nome={
                      triagemAberta

                        ? "recolher"

                        : "expandir"
                    }
                  />

                </button>

                <div
                  id="pp-triagem-conteudo"
                  hidden={!triagemAberta}
                  className="pp-triagem-conteudo"
                >

                  <h3>
                    Informações da triagem
                  </h3>

                  <p>
                    Nenhuma triagem foi disponibilizada
                    para esta solicitação.
                  </p>

                  <div className="pp-aviso-ia">

                    <Icone
                      nome="info"
                      tamanho={19}
                    />

                    <span>
                      O compartilhamento depende da
                      autorização específica do paciente.
                    </span>

                  </div>

                </div>

              </section>

              <div className="pp-privacidade">

                <Icone
                  nome="escudo"
                  tamanho={25}
                />

                <span>
                  Informações confidenciais.
                  Relatórios e prontuários anteriores
                  não estão disponíveis nesta solicitação.
                </span>

              </div>

            </>
          )}

          {/* =========================================
              CONFIRMAÇÃO DO ACEITE
          ========================================= */}

          {aceito && (
            <div className="pp-privacidade">

              <Icone
                nome="check"
                tamanho={25}
              />

              <span>

                {sala.carregando

                  ? "Confirmando a sala de atendimento no Firebase..."

                  : sala.erro

                    ? sala.erro

                    : sala.atendimento?.status ===
                        "confirmado"

                      ? "O atendimento foi registrado. Você já pode acessar a sala."

                      : "Consulte a situação do atendimento em Minha Agenda."}

              </span>

            </div>
          )}

          {/* =========================================
              ERROS DE COMUNICAÇÃO
          ========================================= */}

          {!aceito && mensagemErro && (
            <div
              className="pp-motivo"
              role="alert"
            >

              <strong>
                Atenção
              </strong>

              <p>
                {mensagemErro}
              </p>

              {!controle.verificado && (
                <div
                  className="pp-acoes"
                  style={{
                    marginTop: 12,
                  }}
                >

                  <button
                    type="button"
                    className="pp-secundario"
                    disabled={controle.ocupado}
                    onClick={controle.atualizar}
                  >

                    <Icone
                      nome="atualizar"
                      tamanho={16}
                    />

                    Atualizar solicitação

                  </button>

                </div>
              )}

            </div>
          )}

        </div>

        {/* ===========================================
            RODAPÉ
        =========================================== */}

        <footer className="pp-rodape-modal">

          <div className="pp-acoes">

            {aceito ? (

              <>

                <button
                  type="button"
                  className="pp-secundario"
                  onClick={fechar}
                >
                  Fechar
                </button>

                {sala.atendimento?.status ===
                  "confirmado" && (

                  <BotaoEntrarSessao
                    agendamento={sala.atendimento}
                    className="pp-primario"
                  />

                )}

              </>

            ) : (

              <>

                {detalhes && (
                  <button
                    type="button"
                    className="pp-secundario pp-voltar"
                    disabled={controle.ocupado}
                    onClick={() =>
                      setDetalhes(false)
                    }
                  >

                    <Icone
                      nome="voltar"
                      tamanho={18}
                    />

                    Voltar

                  </button>
                )}

                <button
                  type="button"
                  className="pp-secundario"
                  disabled={bloqueado}
                  onClick={() =>
                    void controle.recusar()
                  }
                >

                  {controle.ocupado

                    ? "Processando..."

                    : "Recusar"}

                </button>

                {detalhes ? (

                  <button
                    type="button"
                    className="pp-primario"
                    disabled={bloqueado}
                    onClick={() =>
                      void controle.aceitar()
                    }
                  >

                    <Icone
                      nome="check"
                      tamanho={19}
                    />

                    {controle.ocupado

                      ? "Processando..."

                      : "Aceitar atendimento"}

                  </button>

                ) : (

                  <button
                    type="button"
                    className="pp-primario"
                    disabled={controle.ocupado}
                    onClick={() =>
                      setDetalhes(true)
                    }
                  >

                    Ver detalhes

                    <Icone
                      nome="avancar"
                      tamanho={19}
                    />

                  </button>

                )}

              </>

            )}

          </div>

          <small className="pp-aviso">

            {aceito

              ? "O paciente poderá acessar a mesma sala de atendimento."

              : prazoEncerrado

                ? "Prazo encerrado. Verificando a situação da solicitação."

                : "Ambiente de homologação. Não utilize dados clínicos reais."}

          </small>

        </footer>

      </section>

    </div>,

    document.body
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function PlantaoPsicologico({
  uid,
  visivel,
}) {
  // ===================================================
  // CONTROLE DE PRESENÇA
  // ===================================================

  const {
    ativo,

    ocupado,

    erro,

    alternar,
  } = usePlantaoSessao(uid);

  // ===================================================
  // SOLICITAÇÕES REAIS
  // ===================================================

  const controle =
    usePlantaoPsicologo(
      uid,
      ativo
    );

  const pedido =
    controle.pedido;

  const sala =
    useAtendimentoPlantao(
      uid,
      pedido
    );

  const [agora, setAgora] =
    useState(Date.now);

  const [solicitacaoFechada, setSolicitacaoFechada] =
    useState("");

  // ===================================================
  // RECUPERAR ESTADO DA ABA
  // ===================================================

  useEffect(() => {
    setSolicitacaoFechada(
      lerSolicitacaoFechada(uid)
    );

  }, [uid]);

  // ===================================================
  // CONTAGEM REGRESSIVA
  // ===================================================

  useEffect(() => {
    if (
      !pedido ||

      !["pendente", "aceito"].includes(
        pedido.status
      )
    ) {
      return;
    }

    setAgora(Date.now());

    const timer = setInterval(
      () => setAgora(Date.now()),

      1000
    );

    return () => {
      clearInterval(timer);
    };

  }, [
    pedido?.id,
    pedido?.status,
  ]);

  // ===================================================
  // IDENTIFICAR SOLICITAÇÃO PENDENTE
  // ===================================================

  const pendente =
    ativo &&

    pedido?.status === "pendente" &&

    (
      pedido.expiraEm > agora ||

      controle.ocupado
    );

  // ===================================================
  // IDENTIFICAR ATENDIMENTO RECÉM-ACEITO
  //
  // Evita reabrir pop-ups de solicitações antigas.
  // ===================================================

  const aceitoRecente =
    pedido?.status === "aceito" &&

    pedido.id !== solicitacaoFechada &&

    agora <
      pedido.expiraEm +
      pedido.duracao * 60000;

  const atendimentoEncerrado =
    sala.atendimento &&

    sala.atendimento.status !== "confirmado";

  const inicioAtendimento =
    sala.atendimento?.inicioEm?.toMillis?.();

  const fimAtendimento =
    Number.isFinite(inicioAtendimento)

      ? inicioAtendimento +
        sala.atendimento.duracao * 60000

      : null;

  const horarioEncerrado =
    Number.isFinite(fimAtendimento) &&

    agora >= fimAtendimento;

  const mostrarAceite =
    aceitoRecente &&

    !atendimentoEncerrado &&

    !horarioEncerrado;

  const mostrarModal =
    Boolean(
      pendente ||
      mostrarAceite
    );

  // ===================================================
  // FECHAR CONFIRMAÇÃO DO ACEITE
  // ===================================================

  function fecharModal() {
    // Uma solicitação pendente só termina
    // mediante decisão, cancelamento ou expiração.

    if (
      controle.ocupado ||

      pedido?.status !== "aceito"
    ) {
      return;
    }

    setSolicitacaoFechada(
      pedido.id
    );

    registrarSolicitacaoFechada(
      uid,
      pedido.id
    );
  }

  // ===================================================
  // INTERFACE DO PLANTÃO
  // ===================================================

  return (
    <>

      <div
        className={`pp-painel ${
          ativo

            ? "pp-painel-ativo"

            : ""
        }`}
        hidden={!visivel}
      >

        <div className="pp-linha">

          <span className="pp-painel-icone">

            <Icone
              nome="coracao"
              tamanho={34}
            />

          </span>

          <div className="pp-identidade">

            <strong>
              Pronto Socorro Psicológico
            </strong>

            <div
              className="pp-status"
              role="status"
            >

              <span
                className={`pp-indicador ${
                  ativo

                    ? "pp-indicador-ativo"

                    : ""
                }`}
              />

              <span>

                {ocupado

                  ? "Verificando disponibilidade..."

                  : pendente

                    ? "Nova solicitação recebida"

                    : ativo

                      ? "Plantão ativado"

                      : "Indisponível"}

              </span>

            </div>

          </div>

          {/* =========================================
              SELETOR ONLINE / OFFLINE
          ========================================= */}

          <button
            type="button"
            role="switch"
            className="pp-switch"
            aria-checked={ativo}
            aria-label="Disponibilidade para atendimento imediato"
            disabled={
              ocupado ||
              controle.ocupado ||
              pendente
            }
            onClick={alternar}
          >
            <span />
          </button>

        </div>

        <small className="pp-painel-aviso">

          {ativo

            ? "Recebendo solicitações reais de homologação."

            : "Ative o plantão para receber solicitações."}

        </small>

        {/* ===========================================
            CONSULTA DE SOLICITAÇÕES
        =========================================== */}

        {ativo && controle.carregando && (
          <small
            className="pp-painel-aviso"
            role="status"
          >
            Consultando solicitações...
          </small>
        )}

        {ativo && !controle.carregando && (
          <button
            type="button"
            className="pp-simular"
            disabled={controle.ocupado}
            onClick={controle.atualizar}
          >

            Atualizar solicitações

            <Icone
              nome="atualizar"
              tamanho={15}
            />

          </button>
        )}

        {/* ===========================================
            ERROS
        =========================================== */}

        {(erro || controle.erro) && (
          <p
            className="pp-erro"
            role="alert"
          >

            {erro || controle.erro}

          </p>
        )}

      </div>

      {/* =============================================
          POP-UP REAL

          Não depende de visivel.
          Permanece disponível nas demais abas.
      ============================================= */}

      {mostrarModal && pedido && (
        <ModalSolicitacao
          key={pedido.id}
          pedido={pedido}
          agora={agora}
          controle={controle}
          sala={sala}
          fechar={fecharModal}
        />
      )}

    </>
  );
}