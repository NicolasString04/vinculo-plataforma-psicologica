/**
 * ELORA — CONTROLADOR DA SALA DE ATENDIMENTO
 * BETA 0.2.1
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Link,
  useNavigate,
  useParams,
} from "react-router-dom";

import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../../firebase";

import {
  iniciarConexaoSala,
  escutarMensagensSala,
  enviarMensagemSala,
} from "../../services/salasFirebase";

import {
  carregarRascunhoAtendimento,
  salvarRascunhoAtendimento,
  finalizarAtendimento,
  mensagemErroFinalizacao,
} from "../../services/finalizacaoAtendimentoFirebase";

import {
  avaliarJanelaAtendimento,
  avaliarFinalizacaoAtendimento,
  formatarInicioSessao,
} from "../../utils/janelaAtendimento";

import { SalaAtendimento } from "./SalaAtendimento";

import "./AtendimentoAgendado.css";

const STATUS_TERMINAIS = [
  "concluido",
  "cancelado",
  "recusado",
];

// =====================================================
// TELA DE ACESSO
// =====================================================

function TelaAcesso({
  titulo,
  descricao,
  carregando = false,
  voltar,
  tentarNovamente,
}) {
  return (
    <main className="ea-fundo">
      <section className="ea-cartao" aria-live="polite">
        <img
          src="/images/logo-elora.png"
          alt=""
          className="ea-logo"
        />

        <span className="ea-sobretitulo">
          ELORA · ATENDIMENTO ONLINE
        </span>

        <h1>{titulo}</h1>
        <p>{descricao}</p>

        {!carregando && (
          <div className="ea-acoes">
            {tentarNovamente && (
              <button
                type="button"
                onClick={tentarNovamente}
              >
                Tentar novamente
              </button>
            )}

            {voltar ? (
              <button
                type="button"
                onClick={voltar}
              >
                Voltar aos atendimentos
              </button>
            ) : (
              <>
                <Link to="/login">
                  Entrar como paciente
                </Link>

                <Link to="/login/psicologo">
                  Entrar como psicólogo
                </Link>
              </>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

export default function AtendimentoAgendado() {
  const { id } = useParams();

  return (
    <AtendimentoConteudo
      key={id || "sem-atendimento"}
      id={id}
    />
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

function AtendimentoConteudo({ id }) {
  const navigate = useNavigate();

  const [conta, setConta] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [agendamento, setAgendamento] = useState(null);
  const [erro, setErro] = useState("");
  const [agora, setAgora] = useState(Date.now());

  const [servidorConfirmado, setServidorConfirmado] =
    useState(false);

  const [streamRemoto, setStreamRemoto] =
    useState(null);

  const [midiaRemota, setMidiaRemota] = useState(null);

  const [estadoConexao, setEstadoConexao] =
    useState("aguardando");

  const [erroConexao, setErroConexao] =
    useState("");

  const [mensagens, setMensagens] =
    useState([]);

  const [erroChat, setErroChat] =
    useState("");

  const [rascunhoInicial, setRascunhoInicial] =
    useState(null);

  const [erroRascunho, setErroRascunho] =
    useState("");

  const [tentativaRascunho, setTentativaRascunho] =
    useState(0);

  const [salaAdmitida, setSalaAdmitida] =
    useState(null);

  const [conclusaoLocal, setConclusaoLocal] =
    useState(null);

  const conexaoRef = useRef(null);
  const geracaoConexaoRef = useRef(0);
  const finalizandoRef = useRef(false);
  const montadoRef = useRef(true);

  useEffect(() => {
    montadoRef.current = true;

    return () => {
      montadoRef.current = false;
    };
  }, []);

  // ===================================================
  // ENCERRAR CONEXÃO WEBRTC
  // ===================================================

  const encerrarConexao = useCallback(
    (atualizarInterface = true) => {
      geracaoConexaoRef.current += 1;

      const conexao = conexaoRef.current;

      conexaoRef.current = null;

      try {
        conexao?.encerrar();

      } catch {
        // Evitar que callbacks antigos atualizem a tela.
      }

      if (
        atualizarInterface &&
        montadoRef.current
      ) {
        setStreamRemoto(null);
        setMidiaRemota(null);
        setEstadoConexao("desconectado");
      }
    },
    []
  );

  // ===================================================
  // ATUALIZAÇÃO DO HORÁRIO
  // ===================================================

  useEffect(() => {
    function atualizarHorario() {
      setAgora(Date.now());
    }

    atualizarHorario();

    const timer = window.setInterval(
      atualizarHorario,
      1000
    );

    window.addEventListener(
      "focus",
      atualizarHorario
    );

    return () => {
      window.clearInterval(timer);

      window.removeEventListener(
        "focus",
        atualizarHorario
      );
    };
  }, []);

  // ===================================================
  // AUTENTICAÇÃO E AGENDAMENTO
  // ===================================================

  useEffect(() => {
    let ativo = true;
    let versaoAuth = 0;
    let pararDocumento = () => {};

    const pararAuth = onAuthStateChanged(
      auth,

      (usuario) => {
        pararDocumento();

        pararDocumento = () => {};

        const versao = ++versaoAuth;

        if (!ativo) return;

        encerrarConexao();

        setConta(usuario);
        setAgendamento(null);
        setSalaAdmitida(null);
        setRascunhoInicial(null);
        setConclusaoLocal(null);
        setErroRascunho("");
        setErroConexao("");
        setErroChat("");
        setMensagens([]);
        setErro("");
        setServidorConfirmado(false);
        setCarregando(true);

        if (!usuario) {
          setCarregando(false);

          return;
        }

        if (!usuario.emailVerified) {
          setErro(
            "Confirme seu e-mail antes de acessar o atendimento."
          );

          setCarregando(false);

          return;
        }

        if (
          !id ||
          id.includes("/") ||
          id.length > 128 ||
          id === "demo" ||
          id.startsWith("demo-")
        ) {
          setErro(
            "Identificador de atendimento inválido."
          );

          setCarregando(false);

          return;
        }

        pararDocumento = onSnapshot(
          doc(db, "agendamentos", id),

          {
            includeMetadataChanges: true,
          },

          (snapshot) => {
            if (
              !ativo ||
              versao !== versaoAuth
            ) {
              return;
            }

            if (
              snapshot.metadata.hasPendingWrites
            ) {
              return;
            }

            if (snapshot.metadata.fromCache) {
              setServidorConfirmado(false);

              return;
            }

            setCarregando(false);

            if (!snapshot.exists()) {
              setAgendamento(null);
              setServidorConfirmado(false);

              setErro(
                "Atendimento não encontrado."
              );

              return;
            }

            const dados = {
              ...snapshot.data(),
              id: snapshot.id,
            };

            const participante = [
              dados.pacienteUid,
              dados.psicologoUid,
            ].includes(usuario.uid);

            if (!participante) {
              setAgendamento(null);
              setServidorConfirmado(false);

              setErro(
                "Sua conta não participa desta sessão."
              );

              return;
            }

            setErro("");
            setServidorConfirmado(true);
            setAgendamento(dados);
          },

          (falha) => {
            if (
              !ativo ||
              versao !== versaoAuth
            ) {
              return;
            }

            setCarregando(false);
            setServidorConfirmado(false);

            if (
              falha.code === "permission-denied"
            ) {
              setAgendamento(null);

              setErro(
                "As regras do Firestore negaram acesso ao atendimento."
              );

              return;
            }

            setErro(
              "Não foi possível consultar o atendimento."
            );
          }
        );
      },

      () => {
        if (!ativo) return;

        setServidorConfirmado(false);
        setCarregando(false);

        setErro(
          "Não foi possível verificar sua autenticação."
        );
      }
    );

    return () => {
      ativo = false;

      versaoAuth += 1;

      pararDocumento();

      pararAuth();

      encerrarConexao(false);
    };
  }, [id, encerrarConexao]);

  // ===================================================
  // IDENTIFICAR PARTICIPANTE
  // ===================================================

  const perfil =
    conta && agendamento?.id === id

      ? conta.uid === agendamento.psicologoUid

        ? "psicologo"

        : conta.uid === agendamento.pacienteUid

          ? "paciente"

          : null

      : null;

  const profissional =
    perfil === "psicologo";

  const destino = profissional

    ? "/psicologo"

    : "/cliente/atendimentos";

  const chaveSala = conta && id

    ? `${id}-${conta.uid}`

    : null;

  const statusAtual =
    conclusaoLocal === chaveSala && chaveSala

      ? "concluido"

      : agendamento?.status || null;

  const statusTerminal =
    STATUS_TERMINAIS.includes(statusAtual);

  const jaEstavaNaSala = Boolean(
    chaveSala &&
    salaAdmitida === chaveSala
  );

  // ===================================================
  // DISPONIBILIDADE DA VIDEOCHAMADA
  // ===================================================

  const janela = avaliarJanelaAtendimento(
    agendamento,
    agora
  );

  const acessoValido = Boolean(
    conta?.emailVerified &&

    conta.uid === auth.currentUser?.uid &&

    perfil &&

    agendamento &&

    !carregando
  );

  const podeEntrar = Boolean(
    acessoValido &&

    servidorConfirmado &&

    !erro &&

    statusAtual === "confirmado" &&
    agendamento.modalidade === "online" &&
    janela.liberado
  );

  // ===================================================
  // FINALIZAÇÃO INDEPENDENTE DA VIDEOCHAMADA
  // ===================================================

  const permissaoFinalizacao =
    avaliarFinalizacaoAtendimento(
      agendamento,
      conta?.uid,
      agora
    );

  const podeFinalizar = Boolean(
    acessoValido &&

    servidorConfirmado &&

    profissional &&

    !erro &&

    statusAtual === "confirmado" &&

    permissaoFinalizacao.liberado
  );

  const podeRevisar = Boolean(
    podeFinalizar &&

    permissaoFinalizacao.horarioEncerrado
  );

  const preservarEditor = Boolean(
    acessoValido &&

    profissional &&

    jaEstavaNaSala &&

    statusAtual === "confirmado"
  );

  const mostrarSalaEncerrada = Boolean(
    acessoValido &&

    jaEstavaNaSala &&

    statusTerminal
  );

  // ===================================================
  // RECUPERAR RASCUNHO
  // ===================================================

  const precisaRascunho = Boolean(
    profissional &&
    (podeEntrar || podeRevisar)
  );

  const rascunhoCarregado = Boolean(
    rascunhoInicial?.chave === chaveSala
  );

  useEffect(() => {
    if (
      !precisaRascunho ||

      !chaveSala ||

      rascunhoCarregado
    ) {
      return;
    }

    let ativo = true;

    setErroRascunho("");

    async function carregar() {
      try {
        const dados =
          await carregarRascunhoAtendimento(id);

        if (!ativo) return;

        setRascunhoInicial({
          ...dados,

          chave: chaveSala,
        });

      } catch (falha) {
        if (!ativo) return;

        setErroRascunho(
          mensagemErroFinalizacao(falha)
        );
      }
    }

    void carregar();

    return () => {
      ativo = false;
    };
  }, [
    precisaRascunho,
    chaveSala,
    rascunhoCarregado,
    id,
    tentativaRascunho,
  ]);

  const editorPronto =
    !profissional || rascunhoCarregado;

  const acessoInicial = Boolean(
    editorPronto &&
    (podeEntrar || podeRevisar)
  );

  useEffect(() => {
    if (acessoInicial && chaveSala) {
      setSalaAdmitida(chaveSala);
    }
  }, [acessoInicial, chaveSala]);

  // ===================================================
  // ENCERRAR MÍDIA FORA DO HORÁRIO
  // ===================================================

  useEffect(() => {
    if (podeEntrar) return;

    encerrarConexao();

    setMensagens([]);
    setErroConexao("");
    setErroChat("");

  }, [podeEntrar, encerrarConexao]);

  // ===================================================
  // CHAT EM TEMPO REAL
  // ===================================================

  useEffect(() => {
    if (!podeEntrar || !editorPronto) return;

    let ativo = true;

    let parar = () => {};

    const pacienteUid =
      agendamento.pacienteUid;

    try {
      parar = escutarMensagensSala(
        id,

        (lista) => {
          if (!ativo) return;

          setMensagens(
            lista.map((item) => ({
              ...item,

              autorNome:
                item.autorUid === pacienteUid

                  ? "Paciente"

                  : "Psicólogo(a)",
            }))
          );

          setErroChat("");
        },

        (falha) => {
          if (!ativo) return;

          setErroChat(
            falha?.message ||
            "Não foi possível carregar o chat."
          );
        }
      );

    } catch (falha) {
      setErroChat(
        falha?.message ||
        "Não foi possível iniciar o chat."
      );
    }

    return () => {
      ativo = false;

      parar?.();
    };
  }, [
    podeEntrar,
    editorPronto,
    id,
    agendamento?.pacienteUid,
  ]);

  // ===================================================
  // CONECTAR E RECONECTAR WEBRTC
  // ===================================================

  const conectarMidia = useCallback(
    async (
      stream = null,
      { reconectar = false } = {}
    ) => {
      const janelaAtual =
        avaliarJanelaAtendimento(
          agendamento,
          Date.now()
        );

      if (
        (stream !== null &&
          typeof stream?.getTracks !== "function") ||
        !podeEntrar ||
        !janelaAtual.liberado ||
        finalizandoRef.current ||
        auth.currentUser?.uid !== conta?.uid
      ) {
        throw new Error(
          "A sala não está disponível para conexão."
        );
      }

      // A conexão já existe: atualizar somente as faixas.
      // Isso permite ligar/desligar câmera e microfone sem
      // reiniciar a negociação SDP/ICE.
      const existente = conexaoRef.current;

      if (
        !reconectar &&
        existente &&
        !existente.estaEncerrada()
      ) {
        try {
          await existente.definirMidiaLocal(stream);
        } catch (falha) {
          setErroConexao(
            falha?.message || "Não foi possível atualizar a mídia local."
          );
          throw falha;
        }

        return true;
      }

      // Uma reconexão explícita cria um novo PeerConnection.
      // A mídia local pode ser null: a chamada não depende
      // da ativação da câmera ou do microfone.
      encerrarConexao();

      setErroConexao("");
      setEstadoConexao("aguardando");

      const geracao =
        ++geracaoConexaoRef.current;

      function conexaoAtual() {
        return (
          montadoRef.current &&
          geracaoConexaoRef.current === geracao &&
          auth.currentUser?.uid === conta?.uid
        );
      }

      try {
        const controlador = iniciarConexaoSala({
          agendamentoId: id,
          perfil,
          streamLocal: stream,
          reconectar,

          aoRemoto: (novoStream) => {
            if (conexaoAtual()) {
              setStreamRemoto(novoStream);
            }
          },

          aoMidiaRemota: (estado) => {
            if (conexaoAtual()) setMidiaRemota(estado);
          },

          aoEstado: (estado) => {
            if (conexaoAtual()) {
              setEstadoConexao(estado);

              if (
                [
                  "aguardando",
                  "conectando",
                  "conectado",
                ].includes(estado)
              ) {
                setErroConexao("");
              }
            }
          },

          aoErro: (falha) => {
            if (conexaoAtual()) {
              setErroConexao(
                falha?.message ||
                String(
                  falha || "Falha na conexão."
                )
              );
            }
          },
        });

        conexaoRef.current = controlador;

        return true;

      } catch (falha) {
        encerrarConexao();

        setErroConexao(
          falha?.message ||
          "Não foi possível iniciar a chamada."
        );

        throw falha;
      }
    },
    [
      agendamento,
      podeEntrar,
      conta?.uid,
      id,
      perfil,
      encerrarConexao,
    ]
  );

  // ===================================================
  // INICIAR WEBRTC AO ENTRAR NA SALA
  //
  // A negociação SDP/ICE começa assim que o participante
  // autorizado entra na sala. Câmera e microfone são
  // opcionais e podem ser ativados posteriormente.
  // ===================================================

  useEffect(() => {
    if (!podeEntrar || !editorPronto) {
      return;
    }

    const existente = conexaoRef.current;

    if (
      existente &&
      !existente.estaEncerrada()
    ) {
      return;
    }

    void conectarMidia(null).catch((falha) => {
      if (montadoRef.current) {
        setErroConexao(
          falha?.message ||
          "Não foi possível iniciar a conexão da sala."
        );
      }
    });
  }, [
    podeEntrar,
    editorPronto,
    conectarMidia,
  ]);

  // ===================================================
  // ENVIAR MENSAGEM
  // ===================================================

  const enviar = useCallback(
    async (texto) => {
      if (
        !podeEntrar ||

        finalizandoRef.current ||

        auth.currentUser?.uid !== conta?.uid ||

        !avaliarJanelaAtendimento(
          agendamento,
          Date.now()
        ).liberado
      ) {
        throw new Error(
          "O chat desta sessão não está disponível."
        );
      }

      return enviarMensagemSala(
        id,
        texto
      );
    },
    [
      podeEntrar,
      id,
      conta?.uid,
      agendamento,
    ]
  );

  // ===================================================
  // SALVAR ANOTAÇÕES TEMPORÁRIAS
  // ===================================================

  const salvarNotas = useCallback(
    async (notas) => {
      if (
        !profissional ||

        statusAtual !== "confirmado" ||

        !rascunhoCarregado ||

        finalizandoRef.current ||

        auth.currentUser?.uid !== conta?.uid
      ) {
        throw new Error(
          "O salvamento não está autorizado."
        );
      }

      try {
        return await salvarRascunhoAtendimento(
          id,
          notas
        );

      } catch (falha) {
        throw new Error(
          mensagemErroFinalizacao(falha)
        );
      }
    },
    [
      profissional,
      statusAtual,
      rascunhoCarregado,
      conta?.uid,
      id,
    ]
  );

  // ===================================================
  // FINALIZAR ATENDIMENTO
  // ===================================================

  const finalizar = useCallback(
    async (notas) => {
      if (
        !profissional ||

        !rascunhoCarregado ||

        !podeFinalizar ||

        auth.currentUser?.uid !== conta?.uid
      ) {
        throw new Error(
          "O atendimento não pode ser finalizado neste momento."
        );
      }

      if (finalizandoRef.current) {
        throw new Error(
          "A finalização já está em andamento."
        );
      }

      finalizandoRef.current = true;

      try {
        const resultado =
          await finalizarAtendimento(
            id,
            notas
          );

        if (resultado?.sucesso !== true) {
          throw new Error(
            "O Firebase não confirmou a finalização."
          );
        }

        if (
          montadoRef.current &&

          auth.currentUser?.uid === conta.uid
        ) {
          setConclusaoLocal(chaveSala);

          encerrarConexao();
        }

        return resultado;

      } catch (falha) {
        throw new Error(
          mensagemErroFinalizacao(falha)
        );

      } finally {
        finalizandoRef.current = false;
      }
    },
    [
      profissional,
      rascunhoCarregado,
      podeFinalizar,
      conta?.uid,
      id,
      chaveSala,
      encerrarConexao,
    ]
  );

  // ===================================================
  // FECHAR SALA
  // ===================================================

  const fechar = useCallback(() => {
    if (finalizandoRef.current) return;

    encerrarConexao();

    navigate(
      destino,
      { replace: true }
    );

  }, [
    navigate,
    destino,
    encerrarConexao,
  ]);

  // ===================================================
  // ESTADOS DE ACESSO
  // ===================================================

  if (carregando) {
    return (
      <TelaAcesso
        titulo="Verificando sessão"
        descricao="Consultando agendamento e permissões no servidor..."
        carregando
      />
    );
  }

  if (!conta) {
    return (
      <TelaAcesso
        titulo="Entre na sua conta"
        descricao="Somente os participantes autorizados podem acessar o atendimento."
      />
    );
  }

  if (
    !agendamento ||
    !perfil ||
    !acessoValido
  ) {
    return (
      <TelaAcesso
        titulo="Sala indisponível"
        descricao={
          erro || "Acesso não autorizado."
        }
        voltar={fechar}
      />
    );
  }

  if (
    statusTerminal &&
    !mostrarSalaEncerrada
  ) {
    const titulos = {
      concluido: "Atendimento concluído",

      cancelado: "Atendimento cancelado",

      recusado: "Atendimento recusado",
    };

    return (
      <TelaAcesso
        titulo={titulos[statusAtual]}
        descricao={
          profissional &&
          statusAtual === "concluido"

            ? "Consulte o registro disponível na área de relatórios."

            : "Esta sala não permite novos acessos."
        }
        voltar={fechar}
      />
    );
  }

  if (agendamento.modalidade !== "online") {
    return (
      <TelaAcesso
        titulo="Atendimento presencial"
        descricao="Este agendamento não possui uma sala de videochamada."
        voltar={fechar}
      />
    );
  }

  if (
    statusAtual !== "confirmado" &&

    !mostrarSalaEncerrada
  ) {
    return (
      <TelaAcesso
        titulo="Aguardando confirmação"
        descricao="O atendimento precisa estar confirmado pelo profissional."
        voltar={fechar}
      />
    );
  }

  if (
    precisaRascunho &&
    !rascunhoCarregado
  ) {
    return (
      <TelaAcesso
        titulo={
          erroRascunho

            ? "Não foi possível recuperar as anotações"

            : "Preparando seu rascunho"
        }
        descricao={
          erroRascunho ||

          "Recuperando as últimas anotações salvas no Firebase."
        }
        carregando={!erroRascunho}
        voltar={fechar}
        tentarNovamente={
          erroRascunho

            ? () => {
                setErroRascunho("");

                setTentativaRascunho(
                  (valor) => valor + 1
                );
              }

            : undefined
        }
      />
    );
  }

  if (
    !acessoInicial &&

    !preservarEditor &&

    !mostrarSalaEncerrada
  ) {
    return (
      <TelaAcesso
        titulo="Sala indisponível"
        descricao={
          erro ||

          (!servidorConfirmado

            ? "Não foi possível confirmar a disponibilidade da sala com o servidor."

            : `${janela.motivo} Horário: ${formatarInicioSessao(agendamento)}.`)
        }
        voltar={fechar}
      />
    );
  }

  const mensagemAcesso =
    !servidorConfirmado

      ? "Conexão com o servidor interrompida. Mantenha suas anotações nesta tela."

      : !podeEntrar &&
        statusAtual === "confirmado"

        ? "O horário da videochamada terminou. Revise suas anotações e finalize o atendimento."

        : "";

  // ===================================================
  // INTERFACE DA SALA E AUTORIZAÇÃO DA AVALIAÇÃO
  // ===================================================

  return (
    <>
      {podeEntrar &&
        (erroConexao || erroChat) && (
          <div
            role="alert"
            style={{
              position: "fixed",
              zIndex: 10020,
              top: 10,
              left: "10%",
              right: "10%",
              padding: 10,
              borderRadius: 10,
              background: "#fff0f2",
              color: "#84243a",
            }}
          >
            {erroConexao || erroChat}
          </div>
        )}

      <SalaAtendimento
        key={chaveSala}

        perfil={perfil}

        atendimento={{
          ...agendamento,

          usuarioUid: conta.uid,

          pacienteNome:
            agendamento.pacienteNome ||
            "Paciente da Elora",

          psicologoNome:
            agendamento.psicologoNome ||
            "Profissional da Elora",
        }}

        statusAtendimento={statusAtual}

        avaliacaoDisponivel={Boolean(
          acessoValido &&

          jaEstavaNaSala &&

          statusAtual === "concluido" &&

          (
            (
              servidorConfirmado &&

              agendamento.status === "concluido"
            ) ||

            conclusaoLocal === chaveSala
          )
        )}

        midiaPermitida={podeEntrar}

        mensagemAcesso={mensagemAcesso}

        streamRemoto={
          podeEntrar
            ? streamRemoto
            : null
        }

        estadoConexao={estadoConexao}
        midiaRemota={midiaRemota}
        onDiagnostico={() => conexaoRef.current?.obterDiagnostico()}

        onMidiaLocal={conectarMidia}

        onEncerrarConexao={encerrarConexao}

        mensagensExternas={
          podeEntrar
            ? mensagens
            : []
        }

        onEnviarMensagem={enviar}

        notasIniciais={
          profissional
            ? rascunhoInicial
            : null
        }

        onSalvarNotas={
          profissional && rascunhoCarregado

            ? salvarNotas

            : null
        }

        onFinalizarAtendimento={
          podeFinalizar

            ? finalizar

            : null
        }

        onFechar={fechar}
      />
    </>
  );
}