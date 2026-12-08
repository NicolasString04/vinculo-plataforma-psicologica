import {
  useEffect,
  useRef,
  useState,
} from "react";

import { Link } from "react-router-dom";

import {
  doc,
  onSnapshot,
} from "firebase/firestore";

import {
  auth,
  db,
} from "../../firebase";

import {
  solicitarAcompanhamentoPaciente,
  aceitarAcompanhamento,
  recusarAcompanhamento,
  cancelarAcompanhamento,
  encerrarAcompanhamento,
  permissoesAcompanhamento,
} from "../../services/acompanhamentosFirebase";

import "./MeuAcompanhamento.css";

// =====================================================
// ELORA — MEU ACOMPANHAMENTO
// BETA 0.3
// =====================================================

// =====================================================
// UTILITÁRIOS
// =====================================================

function iniciais(nome = "") {
  return nome
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(parte => parte[0].toUpperCase())
    .join("") || "PS";
}

function formatarData(valor) {
  try {
    const data = valor?.toDate?.();

    if (!data) return "—";

    return new Intl.DateTimeFormat(
      "pt-BR",
      {
        timeZone: "America/Sao_Paulo",

        day: "2-digit",

        month: "2-digit",

        year: "numeric",
      }
    ).format(data);

  } catch {
    return "—";
  }
}

// =====================================================
// ÍCONES
// =====================================================

function Icone({
  nome,
  tamanho = 22,
}) {
  const desenhos = {
    usuario: (
      <>
        <circle cx="12" cy="8" r="4" />

        <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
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
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z" />
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    relogio: (
      <>
        <circle cx="12" cy="12" r="9" />

        <path d="M12 7v5l3 2" />
      </>
    ),

    historico: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7" />

        <path d="M3 4v6h6M12 7v5l3 2" />
      </>
    ),

    info: (
      <>
        <circle cx="12" cy="12" r="9" />

        <path d="M12 11v5M12 7h.01" />
      </>
    ),

    fechar: (
      <path d="m6 6 12 12M18 6 6 18" />
    ),

    sair: (
      <>
        <path d="M10 17l5-5-5-5M15 12H3" />

        <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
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
// HOOK — ACOMPANHAMENTO ATUAL
//
// A leitura do vínculo precisa ser confirmada
// pelo servidor.
//
// Em caso de erro ou indisponibilidade,
// os agendamentos não são liberados
// indevidamente pelo frontend.
// =====================================================

export function useMeuAcompanhamento(uid) {
  const [estadoAtual, setEstadoAtual] =
    useState(null);

  const [estadoRegistro, setEstadoRegistro] =
    useState(null);

  const [versao, setVersao] =
    useState(0);

  // ===================================================
  // OBSERVAR CONTROLE DE EXCLUSIVIDADE
  // ===================================================

  useEffect(() => {
    if (!uid) return;

    let vivo = true;

    setEstadoAtual(null);

    const referencia = doc(
      db,

      "acompanhamentosAtuais",

      uid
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

        if (snapshot.metadata.fromCache) {
          setEstadoAtual({
            uid,

            pronto: false,

            dados: null,

            erro: "",
          });

          return;
        }

        setEstadoAtual({
          uid,

          pronto: true,

          dados: snapshot.exists()
            ? snapshot.data()
            : null,

          erro: "",
        });
      },

      erro => {
        if (!vivo) return;

        setEstadoAtual({
          uid,

          pronto: false,

          dados: null,

          erro:
            erro.message ||
            "Não foi possível consultar seu acompanhamento.",
        });
      }
    );

    return () => {
      vivo = false;

      cancelar();
    };

  }, [uid, versao]);

  const estado =
    estadoAtual?.uid === uid
      ? estadoAtual
      : null;

  const atual =
    estado?.dados || null;

  const acompanhamentoId =
    atual?.acompanhamentoId || null;

  // ===================================================
  // OBSERVAR DOCUMENTO COMPLETO
  // ===================================================

  useEffect(() => {
    if (
      !uid ||
      !acompanhamentoId
    ) {
      return;
    }

    let vivo = true;

    setEstadoRegistro(null);

    const referencia = doc(
      db,

      "acompanhamentos",

      acompanhamentoId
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

        if (snapshot.metadata.fromCache) {
          setEstadoRegistro(null);

          return;
        }

        if (!snapshot.exists()) {
          setEstadoRegistro({
            uid,

            id: acompanhamentoId,

            dados: null,

            erro:
              "O registro de acompanhamento não foi encontrado.",
          });

          return;
        }

        const dados = snapshot.data();

        if (
          dados.pacienteUid !== uid
        ) {
          setEstadoRegistro({
            uid,

            id: acompanhamentoId,

            dados: null,

            erro:
              "Registro de acompanhamento incompatível.",
          });

          return;
        }

        setEstadoRegistro({
          uid,

          id: acompanhamentoId,

          dados: {
            ...dados,

            id: snapshot.id,
          },

          erro: "",
        });
      },

      erro => {
        if (!vivo) return;

        setEstadoRegistro({
          uid,

          id: acompanhamentoId,

          dados: null,

          erro:
            erro.message ||
            "Não foi possível carregar o acompanhamento.",
        });
      }
    );

    return () => {
      vivo = false;

      cancelar();
    };

  }, [
    uid,

    acompanhamentoId,

    versao,
  ]);

  const detalhe =
    estadoRegistro?.uid === uid &&
    estadoRegistro?.id === acompanhamentoId
      ? estadoRegistro
      : null;

  const registro =
    detalhe?.dados || null;

  const estadoValido =
    !atual ||
    (
      ["pendente", "ativo"].includes(
        atual.status
      ) &&

      atual.pacienteUid === uid &&

      typeof atual.psicologoUid ===
        "string" &&

      Boolean(acompanhamentoId)
    );

  const registrosConsistentes =
    Boolean(registro) &&

    registro.status === atual?.status &&

    registro.psicologoUid ===
      atual?.psicologoUid;

  const pronto =
    Boolean(estado?.pronto) &&

    estadoValido &&

    (
      !atual ||
      registrosConsistentes
    );

  const erro =
    estado?.erro ||

    detalhe?.erro ||

    (
      !estadoValido
        ? "O estado do acompanhamento precisa ser revisado."
        : ""
    );

  return {
    atual,

    registro,

    pronto,

    erro,

    recarregar() {
      setEstadoAtual(null);

      setEstadoRegistro(null);

      setVersao(valor => valor + 1);
    },
  };
}

// =====================================================
// AVATAR DO PROFISSIONAL
// =====================================================

function AvatarProfissional({
  profissional,
}) {
  const foto =
    typeof profissional?.fotoURL === "string" &&
    profissional.fotoURL.startsWith("https://")
      ? profissional.fotoURL
      : null;

  return (
    <div className="ma-avatar">
      {foto ? (
        <img
          src={foto}

          alt={`Foto de ${profissional.nome}`}

          referrerPolicy="no-referrer"
        />
      ) : (
        <span>
          {iniciais(profissional?.nome)}
        </span>
      )}
    </div>
  );
}

// =====================================================
// MODAL DE CONFIRMAÇÃO
// =====================================================

function ModalConfirmacao({
  titulo,

  texto,

  rotulo,

  perigoso = false,

  ocupado,

  erro,

  onConfirmar,

  onFechar,
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (
      dialog &&
      !dialog.open
    ) {
      dialog.showModal();
    }

    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };

  }, []);

  return (
    <dialog
      ref={dialogRef}

      className="ma-dialog"

      aria-labelledby="ma-dialog-titulo"

      onCancel={evento => {
        evento.preventDefault();

        if (!ocupado) {
          onFechar();
        }
      }}
    >
      <div className="ma-dialog-conteudo">

        <button
          type="button"

          className="ma-fechar"

          disabled={ocupado}

          aria-label="Fechar confirmação"

          onClick={onFechar}
        >
          <Icone nome="fechar" />
        </button>

        <div className="ma-dialog-icone">
          <Icone
            nome={perigoso ? "info" : "coracao"}

            tamanho={30}
          />
        </div>

        <h2 id="ma-dialog-titulo">
          {titulo}
        </h2>

        <p>
          {texto}
        </p>

        {erro && (
          <p
            className="ma-erro"

            role="alert"
          >
            {erro}
          </p>
        )}

        <div className="ma-dialog-acoes">

          <button
            type="button"

            className="ma-btn ma-btn-secundario"

            disabled={ocupado}

            onClick={onFechar}
          >
            Voltar
          </button>

          <button
            type="button"

            className={`ma-btn ${
              perigoso
                ? "ma-btn-perigo"
                : "ma-btn-primario"
            }`}

            disabled={ocupado}

            onClick={onConfirmar}
          >
            {ocupado
              ? "Processando..."
              : rotulo}
          </button>

        </div>

      </div>
    </dialog>
  );
}

// =====================================================
// CONFIGURAÇÕES DAS AÇÕES
// =====================================================

const CONFIRMACOES = {
  aceitar: {
    titulo: "Aceitar acompanhamento",

    texto:
      "Ao aceitar, este profissional será seu psicólogo de referência na Elora. Seus novos atendimentos agendados serão exclusivos com ele. O pronto-socorro psicológico continuará disponível.",

    rotulo: "Aceitar acompanhamento",

    executar: aceitarAcompanhamento,
  },

  recusar: {
    titulo: "Recusar acompanhamento",

    texto:
      "Você deseja recusar esta solicitação? Nenhum vínculo de acompanhamento será estabelecido.",

    rotulo: "Recusar",

    perigoso: true,

    executar: recusarAcompanhamento,
  },

  cancelar: {
    titulo: "Cancelar solicitação",

    texto:
      "Deseja retirar sua solicitação de acompanhamento antes que o profissional responda?",

    rotulo: "Cancelar solicitação",

    perigoso: true,

    executar: cancelarAcompanhamento,
  },

  encerrar: {
    titulo: "Encerrar acompanhamento",

    texto:
      "Ao encerrar, você poderá escolher outro profissional. Seu histórico será preservado e os atendimentos já confirmados não serão cancelados automaticamente. Confira seus próximos atendimentos.",

    rotulo: "Encerrar acompanhamento",

    perigoso: true,

    executar: encerrarAcompanhamento,
  },
};

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function MeuAcompanhamento({
  uid,

  acompanhamento,

  profissionais = [],

  carregandoProfissionais = false,

  erroProfissionais = "",

  profissionalConvite = null,

  onFecharConvite,

  onAgendar,

  onAtualizarProfissionais,
}) {
  const [confirmacao, setConfirmacao] =
    useState(null);

  const [ocupado, setOcupado] =
    useState(false);

  const [erroAcao, setErroAcao] =
    useState("");

  const [mensagem, setMensagem] =
    useState("");

  const executando = useRef(false);

  const atual =
    acompanhamento?.atual;

  const registro =
    acompanhamento?.registro;

  const pronto =
    acompanhamento?.pronto;

  const profissional =
    profissionais.find(
      item =>
        item.id === atual?.psicologoUid
    ) || null;

  const nomeProfissional =
    profissional?.nome ||
    "Seu profissional de acompanhamento";

  const permissoes =
    permissoesAcompanhamento(
      registro,

      uid
    );

  const pendente =
    atual?.status === "pendente";

  const ativo =
    atual?.status === "ativo";

  const conviteRecebido =
    registro?.destinatarioUid === uid;

  const podeSolicitar =
    pronto &&
    !atual &&
    Boolean(profissionalConvite);

  const podeAgendar =
    pronto &&
    ativo &&
    permissoes.podeAgendar &&
    Boolean(profissional) &&
    profissional.aceitaAgendamentos === true;

  // ===================================================
  // ABRIR CONFIRMAÇÃO
  // ===================================================

  function abrirConfirmacao(acao) {
    setErroAcao("");

    setMensagem("");

    setConfirmacao(acao);
  }

  function fecharConfirmacao() {
    if (executando.current) return;

    setConfirmacao(null);

    setErroAcao("");

    onFecharConvite?.();
  }

  // ===================================================
  // EXECUTAR OPERAÇÕES
  // ===================================================

  async function executarAcao(acao) {
    if (
      executando.current ||
      !pronto
    ) {
      return;
    }

    if (
      acao === "solicitar" &&
      !podeSolicitar
    ) {
      return;
    }

    const autorizada = {
      aceitar: permissoes.podeAceitar,

      recusar: permissoes.podeRecusar,

      cancelar: permissoes.podeCancelar,

      encerrar: permissoes.podeEncerrar,
    };

    if (
      acao !== "solicitar" &&
      !autorizada[acao]
    ) {
      return;
    }

    executando.current = true;

    setOcupado(true);

    setErroAcao("");

    setMensagem("");

    try {
      if (acao === "solicitar") {
        await solicitarAcompanhamentoPaciente(
          profissionalConvite.id
        );

      } else {
        await CONFIRMACOES[acao].executar(
          registro.id
        );
      }

      if (auth.currentUser?.uid !== uid) {
        return;
      }

      const mensagens = {
        solicitar:
          "Solicitação enviada com sucesso.",

        aceitar:
          "Acompanhamento iniciado com sucesso.",

        recusar:
          "Solicitação recusada.",

        cancelar:
          "Solicitação cancelada.",

        encerrar:
          "Acompanhamento encerrado.",
      };

      setMensagem(
        mensagens[acao] ||
        "Operação concluída."
      );

      setConfirmacao(null);

      onFecharConvite?.();

    } catch (erro) {
      if (auth.currentUser?.uid === uid) {
        setErroAcao(
          erro.message ||
          "Não foi possível concluir a operação."
        );
      }

    } finally {
      executando.current = false;

      setOcupado(false);
    }
  }

  // ===================================================
  // CONFIGURAÇÃO DO MODAL
  // ===================================================

  const modal =
    podeSolicitar
      ? {
          titulo:
            "Solicitar acompanhamento",

          texto:
            `Deseja solicitar acompanhamento psicológico com ${profissionalConvite.nome}? O vínculo será iniciado somente após o aceite do profissional.`,

          rotulo:
            "Enviar solicitação",

          acao:
            "solicitar",
        }

      : confirmacao &&
        CONFIRMACOES[confirmacao]
          ? {
              ...CONFIRMACOES[confirmacao],

              acao: confirmacao,
            }
          : null;

  // ===================================================
  // RENDERIZAÇÃO
  // ===================================================

  return (
    <>

      {/* ESTADO DE CARREGAMENTO */}

      {!pronto && (
        <section
          className="ma-card ma-estado"

          aria-labelledby="eh-titulo-acompanhamento"
        >
          <div className="ma-estado-icone">
            <Icone
              nome={
                acompanhamento?.erro
                  ? "info"
                  : "relogio"
              }

              tamanho={30}
            />
          </div>

          <h2 id="eh-titulo-acompanhamento">
            {acompanhamento?.erro
              ? "Não foi possível verificar seu acompanhamento"
              : "Verificando seu acompanhamento"}
          </h2>

          <p>
            {acompanhamento?.erro ||
              "Estamos confirmando seus vínculos com segurança."}
          </p>

          {acompanhamento?.erro && (
            <button
              type="button"

              className="ma-btn ma-btn-secundario"

              onClick={
                acompanhamento.recarregar
              }
            >
              Tentar novamente
            </button>
          )}
        </section>
      )}

      {/* MENSAGEM DE OPERAÇÃO */}

      {mensagem && (
        <div
          className="ma-sucesso"

          role="status"
        >
          <Icone
            nome="check"

            tamanho={18}
          />

          <span>
            {mensagem}
          </span>
        </div>
      )}

      {/* SOLICITAÇÃO PENDENTE */}

      {pronto && pendente && registro && (
        <section
          className="ma-card ma-pendente"

          id="meu-acompanhamento"

          aria-labelledby="ma-pendente-titulo"
        >
          <header className="ma-topo">

            <div>
              <span className="ma-eyebrow">
                SUA JORNADA DE CUIDADO
              </span>

              <h2 id="ma-pendente-titulo">
                {conviteRecebido
                  ? "Convite de acompanhamento"
                  : "Solicitação de acompanhamento"}
              </h2>
            </div>

            <span className="ma-status ma-status-pendente">
              <Icone
                nome="relogio"

                tamanho={15}
              />

              Aguardando resposta
            </span>

          </header>

          <div className="ma-profissional">

            <AvatarProfissional
              profissional={profissional}
            />

            <div className="ma-identidade">

              <h3>
                {nomeProfissional}
              </h3>

              <p>
                {conviteRecebido
                  ? "Solicitou iniciar seu acompanhamento psicológico."
                  : "Aguardando o aceite do profissional."}
              </p>

              <small>
                Solicitação enviada em{" "}
                {formatarData(
                  registro.criadoEm
                )}
              </small>

            </div>

          </div>

          <div className="ma-informacao">
            <Icone nome="info" />

            <p>
              O acompanhamento somente será
              iniciado após a confirmação da
              outra parte.
            </p>
          </div>

          <div className="ma-acoes">

            {permissoes.podeAceitar && (
              <button
                type="button"

                className="ma-btn ma-btn-primario"

                disabled={ocupado}

                onClick={() =>
                  abrirConfirmacao("aceitar")
                }
              >
                <Icone
                  nome="check"

                  tamanho={18}
                />

                Aceitar acompanhamento
              </button>
            )}

            {permissoes.podeRecusar && (
              <button
                type="button"

                className="ma-btn ma-btn-secundario"

                disabled={ocupado}

                onClick={() =>
                  abrirConfirmacao("recusar")
                }
              >
                Recusar
              </button>
            )}

            {permissoes.podeCancelar && (
              <button
                type="button"

                className="ma-btn ma-btn-contorno-perigo"

                disabled={ocupado}

                onClick={() =>
                  abrirConfirmacao("cancelar")
                }
              >
                Cancelar solicitação
              </button>
            )}

          </div>
        </section>
      )}

      {/* ACOMPANHAMENTO ATIVO */}

      {pronto && ativo && registro && (
        <section
          className="ma-card ma-ativo"

          id="meu-acompanhamento"

          aria-labelledby="eh-titulo-acompanhamento"
        >

          <header className="ma-topo">

            <div>

              <span className="ma-eyebrow">
                SUA JORNADA DE CUIDADO
              </span>

              <h2 id="eh-titulo-acompanhamento">
                Meu acompanhamento
              </h2>

              <p>
                Um espaço de cuidado,
                continuidade e conexão.
              </p>

            </div>

            <span className="ma-status ma-status-ativo">
              <i />

              Acompanhamento ativo
            </span>

          </header>

          {/* PROFISSIONAL DE REFERÊNCIA */}

          <div className="ma-profissional ma-profissional-destaque">

            <AvatarProfissional
              profissional={profissional}
            />

            <div className="ma-identidade">

              <span className="ma-rotulo">
                MEU PSICÓLOGO DE REFERÊNCIA
              </span>

              <h3>
                {nomeProfissional}
              </h3>

              {profissional?.crp && (
                <p>
                  CRP {profissional.crp}

                  {profissional.contaTeste
                    ? " · Não verificado na BETA"
                    : ""}
                </p>
              )}

              {profissional?.especialidades
                ?.length > 0 && (
                <div className="ma-tags">
                  {profissional.especialidades
                    .slice(0, 4)
                    .map(item => (
                      <span key={item}>
                        {item}
                      </span>
                    ))}
                </div>
              )}

            </div>

          </div>

          {/* INFORMAÇÕES DO VÍNCULO */}

          <div className="ma-informacoes-grid">

            <article className="ma-indicador">

              <span className="ma-indicador-icone">
                <Icone nome="calendario" />
              </span>

              <div>
                <small>
                  Início do acompanhamento
                </small>

                <strong>
                  {formatarData(
                    registro.aceitoEm
                  )}
                </strong>
              </div>

            </article>

            <article className="ma-indicador">

              <span className="ma-indicador-icone">
                <Icone nome="coracao" />
              </span>

              <div>
                <small>
                  Modalidade de cuidado
                </small>

                <strong>
                  Acompanhamento psicológico
                </strong>
              </div>

            </article>

          </div>

          {/* SOBRE O PROFISSIONAL */}

          {profissional?.biografia && (
            <div className="ma-biografia">

              <h3>
                Sobre meu profissional
              </h3>

              <p>
                {profissional.biografia}
              </p>

              {profissional.abordagens
                ?.length > 0 && (
                <p>
                  <strong>
                    Abordagem:
                  </strong>{" "}

                  {profissional.abordagens.join(
                    ", "
                  )}
                </p>
              )}

            </div>
          )}

          {/* ESTADO DA DISPONIBILIDADE */}

          {carregandoProfissionais ? (
            <div
              className="ma-informacao"

              role="status"
            >
              <Icone nome="relogio" />

              <p>
                Consultando a disponibilidade
                do seu profissional.
              </p>
            </div>

          ) : erroProfissionais ? (
            <div className="ma-informacao">

              <Icone nome="info" />

              <div>
                <p>
                  Não foi possível consultar
                  o perfil profissional.
                </p>

                <button
                  type="button"

                  className="ma-link"

                  onClick={
                    onAtualizarProfissionais
                  }
                >
                  Tentar novamente
                </button>
              </div>

            </div>

          ) : !podeAgendar && (
            <div className="ma-informacao">

              <Icone nome="info" />

              <p>
                Seu profissional não está
                disponível para novos
                agendamentos no momento.
                Seu acompanhamento permanece
                ativo.
              </p>

            </div>
          )}

          {/* AÇÕES PRINCIPAIS */}

          <div className="ma-acoes ma-acoes-ativo">

            <button
              type="button"

              className="ma-btn ma-btn-primario"

              disabled={!podeAgendar}

              onClick={() => {
                if (podeAgendar) {
                  onAgendar?.(
                    profissional
                  );
                }
              }}
            >
              <Icone
                nome="calendario"

                tamanho={19}
              />

              Agendar próxima sessão
            </button>

            <Link
              className="ma-btn ma-btn-secundario"

              to="/cliente/atendimentos"
            >
              <Icone
                nome="historico"

                tamanho={19}
              />

              Meus atendimentos
            </Link>

          </div>

          {/* REGRAS DO ACOMPANHAMENTO */}

          <div className="ma-informacao ma-informacao-vinculo">

            <Icone nome="info" />

            <p>
              Durante o acompanhamento, seus
              novos atendimentos agendados
              são realizados exclusivamente
              com seu psicólogo de referência.

              O pronto-socorro psicológico
              continua disponível normalmente.
            </p>

          </div>

          {/* ENCERRAMENTO */}

          {permissoes.podeEncerrar && (
            <footer className="ma-rodape">

              <button
                type="button"

                className="ma-encerrar"

                disabled={ocupado}

                onClick={() =>
                  abrirConfirmacao("encerrar")
                }
              >
                <Icone
                  nome="sair"

                  tamanho={18}
                />

                Encerrar acompanhamento
              </button>

            </footer>
          )}

        </section>
      )}

      {/* CONFIRMAÇÃO DAS OPERAÇÕES */}

      {modal && (
        <ModalConfirmacao
          titulo={modal.titulo}

          texto={modal.texto}

          rotulo={modal.rotulo}

          perigoso={modal.perigoso}

          ocupado={ocupado}

          erro={erroAcao}

          onFechar={fecharConfirmacao}

          onConfirmar={() =>
            executarAcao(modal.acao)
          }
        />
      )}

    </>
  );
}