import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  useNavigate,
} from "react-router-dom";

import {
  signOut,
} from "firebase/auth";

import {
  auth,
} from "../firebase";

import {
  AcessoTriagem,
  EstruturaTriagem,
  IconeTriagem,
} from "./Triagem";

import {
  registrarTriagemTemporaria,
  requisitarTriagem,
} from "../services/triagemTemporaria";

import "./Triagem.css";
import "./TriagemConversa.css";

// =====================================================
// ELORA — TRIAGEM CONVERSACIONAL
// BETA 0.4
// =====================================================

const LIMITE_PADRAO = 5;

const PRIMEIRA_MENSAGEM =
  "Olá! Sou a Elora, assistente virtual de triagem. " +
  "O que traz você até aqui hoje?";

// =====================================================
// COMUNICAÇÃO AUTENTICADA COM O BACKEND
// =====================================================

async function requisitar(
  rota,
  dados,
  signal
) {
  return requisitarTriagem(
    rota,
    dados,
    signal
  );
}

// =====================================================
// COMPONENTE DA CONVERSA
// =====================================================

function ConversaTriagem({
  usuario,
}) {
  const navigate = useNavigate();

  const campoRef = useRef(null);

  const chatRef = useRef(null);

  const operacaoRef = useRef(false);

  const contadorRef = useRef(0);

  const controleRef = useRef(null);

  const ativoRef = useRef(true);

  const [aceite, setAceite] =
    useState(false);

  const [sessao, setSessao] =
    useState(null);

  const [mensagens, setMensagens] =
    useState([]);

  const [texto, setTexto] =
    useState("");

  const [erro, setErro] =
    useState("");

  const [modo, setModo] =
    useState("");

  const [operacao, setOperacao] =
    useState("");

  const [risco, setRisco] =
    useState(false);

  const [estadoIncerto, setEstadoIncerto] =
    useState(false);

  const [numeroRespostas, setNumeroRespostas] =
    useState(0);

  const [limiteRespostas, setLimiteRespostas] =
    useState(LIMITE_PADRAO);

  const [tempoResposta, setTempoResposta] =
    useState(0);

  const [ultimaOrigem, setUltimaOrigem] =
    useState("");

  const [ultimoTempo, setUltimoTempo] =
    useState(null);

  const [disponibilidade, setDisponibilidade] =
    useState({
      verificada: false,
      habilitada: false,
    });

  const ocupado =
    Boolean(operacao);

  const aguardandoIA =
    operacao === "mensagem";

  const limiteAtingido =
    numeroRespostas >= limiteRespostas;

  // ===================================================
  // CICLO DE VIDA
  // ===================================================

  useEffect(() => {
    ativoRef.current = true;

    return () => {
      ativoRef.current = false;

      controleRef.current?.abort();
    };

  }, []);

  // ===================================================
  // PROTEGER ATUALIZAÇÃO E FECHAMENTO
  // ===================================================

  useEffect(() => {
    if (!sessao) return;

    function antesDeSair(evento) {
      evento.preventDefault();

      evento.returnValue = "";
    }

    window.addEventListener(
      "beforeunload",
      antesDeSair
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        antesDeSair
      );
    };

  }, [sessao]);

  // ===================================================
  // VERIFICAR BACKEND
  // ===================================================

  useEffect(() => {
    const controle =
      new AbortController();

    fetch(
      "/api/triagem/saude",

      {
        cache: "no-store",

        signal:
          controle.signal,
      }
    )
      .then(resposta => {
        if (!resposta.ok) {
          throw new Error(
            "Backend indisponível."
          );
        }

        return resposta.json();
      })

      .then(dados => {
        if (controle.signal.aborted) {
          return;
        }

        setModo(
          dados.modo || ""
        );

        setDisponibilidade({
          verificada: true,

          habilitada:
            dados.triagemHabilitada === true,
        });
      })

      .catch(() => {
        if (controle.signal.aborted) {
          return;
        }

        setDisponibilidade({
          verificada: true,
          habilitada: false,
        });
      });

    return () => {
      controle.abort();
    };

  }, []);

  // ===================================================
  // ROLAGEM AUTOMÁTICA
  // ===================================================

  useLayoutEffect(() => {
    const chat =
      chatRef.current;

    if (!chat) return;

    chat.scrollTop =
      chat.scrollHeight;

  }, [
    mensagens,
    aguardandoIA,
    sessao,
    risco,
  ]);

  // ===================================================
  // MEDIR TEMPO DE PROCESSAMENTO
  // ===================================================

  useEffect(() => {
    if (
      operacao !== "mensagem" &&
      operacao !== "finalizar"
    ) {
      setTempoResposta(0);
      return;
    }

    const inicio =
      Date.now();

    const intervalo =
      window.setInterval(() => {

        setTempoResposta(
          Math.floor(
            (Date.now() - inicio) / 1000
          )
        );

      }, 1000);

    return () => {
      window.clearInterval(
        intervalo
      );
    };

  }, [operacao]);

  // ===================================================
  // FOCO AUTOMÁTICO
  // ===================================================

  useEffect(() => {
    if (
      sessao &&

      !ocupado &&

      !risco &&

      !estadoIncerto &&

      !limiteAtingido
    ) {
      campoRef.current?.focus();
    }

  }, [
    sessao,
    ocupado,
    risco,
    estadoIncerto,
    limiteAtingido,
  ]);

  // ===================================================
  // CONTROLE DE OPERAÇÕES
  // ===================================================

  function iniciarOperacao(tipo) {
    if (operacaoRef.current) {
      return null;
    }

    operacaoRef.current = true;

    const controle =
      new AbortController();

    controleRef.current =
      controle;

    setOperacao(tipo);

    setErro("");

    return controle;
  }

  function concluirOperacao() {
    operacaoRef.current = false;

    controleRef.current = null;

    if (ativoRef.current) {
      setOperacao("");
    }
  }

  // ===================================================
  // INICIAR TRIAGEM
  // ===================================================

  async function iniciar() {
    if (
      !aceite ||

      !disponibilidade.verificada ||

      !disponibilidade.habilitada
    ) {
      return;
    }

    const controle =
      iniciarOperacao("iniciar");

    if (!controle) return;

    try {
      const resposta =
        await requisitar(
          "iniciar",

          {
            dadosFicticios: true,
          },

          controle.signal
        );

      if (!ativoRef.current) {
        return;
      }

      if (!resposta.sessaoId) {
        throw new Error(
          "Não foi possível iniciar a sessão."
        );
      }

      const limite =
        Number(resposta.limite);

      setSessao(
        resposta.sessaoId
      );

      setModo(
        resposta.modo || ""
      );

      setLimiteRespostas(
        Number.isInteger(limite) &&
        limite > 0

          ? limite

          : LIMITE_PADRAO
      );

      contadorRef.current = 0;

      setMensagens([
        {
          id: "abertura",

          papel: "elora",

          texto:
            resposta.mensagem ||
            PRIMEIRA_MENSAGEM,
        },
      ]);

      setTexto("");

      setRisco(false);

      setEstadoIncerto(false);

      setNumeroRespostas(0);

      setUltimaOrigem("");

      setUltimoTempo(null);

    } catch (falha) {
      if (ativoRef.current) {
        setErro(
          falha.message
        );
      }

    } finally {
      concluirOperacao();
    }
  }

  // ===================================================
  // ENVIAR MENSAGEM
  // ===================================================

  async function enviar(evento) {
    evento?.preventDefault();

    const relato =
      texto.trim();

    if (
      !sessao ||

      risco ||

      estadoIncerto ||

      limiteAtingido ||

      relato.length < 2 ||

      relato.length > 1800
    ) {
      return;
    }

    const controle =
      iniciarOperacao("mensagem");

    if (!controle) return;

    const id =
      ++contadorRef.current;

    const inicio =
      performance.now();

    // Exibe imediatamente o relato do paciente.

    setMensagens(atuais => [
      ...atuais,

      {
        id: `paciente-${id}`,

        papel: "paciente",

        texto: relato,
      },
    ]);

    setTexto("");

    try {
      const resposta =
        await requisitar(
          "mensagem",

          {
            sessaoId: sessao,

            texto: relato,
          },

          controle.signal
        );

      if (!ativoRef.current) {
        return;
      }

      if (
        typeof resposta.mensagem !== "string" ||

        !resposta.mensagem.trim()
      ) {
        throw Object.assign(
          new Error(
            "A resposta recebida não pôde ser confirmada."
          ),

          {
            comunicacaoIncerta: true,
          }
        );
      }

      setMensagens(atuais => [
        ...atuais,

        {
          id: `elora-${id}`,

          papel: "elora",

          texto: resposta.mensagem,
        },
      ]);

      // Tempo total percebido pelo frontend.

      setUltimoTempo(
        Math.round(
          performance.now() - inicio
        )
      );

      setUltimaOrigem(
        resposta.origem || ""
      );

      // ===============================================
      // PROTOCOLO DE SEGURANÇA
      // ===============================================

      if (
        resposta.tipo === "risco"
      ) {
        setRisco(true);

        return;
      }

      // ===============================================
      // CONTAGEM CONFIRMADA PELO BACKEND
      // ===============================================

      if (
        !Number.isInteger(
          resposta.numeroRespostas
        ) ||

        resposta.numeroRespostas < 0
      ) {
        throw Object.assign(
          new Error(
            "Não foi possível confirmar o progresso da triagem."
          ),

          {
            comunicacaoIncerta: true,
          }
        );
      }

      setNumeroRespostas(
        resposta.numeroRespostas
      );

      if (
        Number.isInteger(
          resposta.limite
        ) &&

        resposta.limite > 0
      ) {
        setLimiteRespostas(
          resposta.limite
        );
      }

    } catch (falha) {
      if (!ativoRef.current) {
        return;
      }

      if (
        falha.comunicacaoIncerta ||

        falha.status === 404 ||

        falha.status === 409
      ) {
        setEstadoIncerto(true);

        setErro(
          "Não foi possível confirmar o estado da conversa. " +
          "Retorne à central de triagens antes de iniciar outra."
        );

      } else {
        setMensagens(atuais =>
          atuais.filter(
            mensagem =>
              mensagem.id !==
                `paciente-${id}`
          )
        );

        setTexto(relato);

        setErro(
          falha.message
        );
      }

    } finally {
      concluirOperacao();
    }
  }

  // ===================================================
  // FINALIZAR E REGISTRAR TRIAGEM
  // ===================================================

  async function finalizar() {
    if (
      !sessao ||

      risco ||

      estadoIncerto ||

      numeroRespostas < 1
    ) {
      return;
    }

    const controle =
      iniciarOperacao("finalizar");

    if (!controle) return;

    let servidorFinalizou = false;

    try {
      const resposta =
        await requisitar(
          "finalizar",

          {
            sessaoId: sessao,
          },

          controle.signal
        );

      servidorFinalizou = true;

      if (!ativoRef.current) {
        return;
      }

      // A função somente registra no cache
      // o documento confirmado pelo backend.
      //
      // A gravação efetiva já ocorreu no Firestore.

      const id =
        registrarTriagemTemporaria({
          uid: usuario.uid,

          resumo: resposta,

          totalRelatos:
            numeroRespostas,
        });

      setSessao(null);

      navigate(
        `/triagem/resumo?id=${id}`,

        {
          replace: true,
        }
      );

    } catch (falha) {
      if (!ativoRef.current) {
        return;
      }

      if (
        servidorFinalizou ||

        falha.comunicacaoIncerta ||

        falha.status === 404 ||

        falha.status === 409
      ) {
        setEstadoIncerto(true);

        setErro(
          "Não foi possível confirmar a finalização. " +
          "Consulte seu histórico para verificar se a triagem foi registrada."
        );

      } else {
        setErro(
          falha.message
        );
      }

    } finally {
      concluirOperacao();
    }
  }

  // ===================================================
  // NAVEGAÇÃO E ENCERRAMENTO
  // ===================================================

  async function encerrar(
    destino = "/triagem",
    opcoes = {}
  ) {
    if (operacaoRef.current) {
      return;
    }

    const sairConta =
      opcoes.sairConta === true;

    if (sessao) {
      const confirmado =
        window.confirm(
          "Você possui uma triagem em andamento. " +
          "Deseja encerrar a conversa? " +
          "Os relatos não finalizados poderão ser perdidos. " +
          "As triagens já concluídas permanecem registradas."
        );

      if (!confirmado) {
        return;
      }

    } else if (sairConta) {

      const confirmado =
        window.confirm(
          "Deseja sair da sua conta? " +
          "Suas triagens concluídas permanecerão registradas."
        );

      if (!confirmado) {
        return;
      }
    }

    const controle =
      iniciarOperacao("encerrar");

    if (!controle) return;

    try {
      if (sessao) {
        const limite =
          window.setTimeout(
            () => controle.abort(),

            5000
          );

        try {
          await requisitar(
            "encerrar",

            {
              sessaoId: sessao,
            },

            controle.signal
          );

        } catch {
          // Se o servidor estiver indisponível,
          // a sessão não concluída dependerá
          // da expiração configurada no backend.

        } finally {
          window.clearTimeout(
            limite
          );
        }
      }

      if (!ativoRef.current) {
        return;
      }

      setSessao(null);

      setMensagens([]);

      setTexto("");

      setRisco(false);

      setEstadoIncerto(false);

      setNumeroRespostas(0);

      setUltimaOrigem("");

      setUltimoTempo(null);

      if (sairConta) {
        await signOut(auth);

        navigate(
          "/login",

          {
            replace: true,
          }
        );

        return;
      }

      navigate(
        destino,

        {
          replace:
            opcoes.replace === true,

          state:
            opcoes.state,
        }
      );

    } catch {
      if (ativoRef.current) {
        setErro(
          "Não foi possível concluir a operação. " +
          "Tente novamente."
        );
      }

    } finally {
      concluirOperacao();
    }
  }

  // ===================================================
  // DESCRIÇÃO DA ORIGEM DA RESPOSTA
  // ===================================================

  function rotuloOrigem() {
    const rotulos = {
      ollama:
        "Resposta gerada pelo Ollama",

      fallback:
        "Resposta contextual de reserva",

      demo:
        "Modo demonstração",

      encerramento:
        "Encerramento da entrevista",

      protocolo_seguranca:
        "Protocolo de segurança",
    };

    return (
      rotulos[ultimaOrigem] ||
      ultimaOrigem
    );
  }

  // ===================================================
  // INTERFACE
  // ===================================================

  return (
    <EstruturaTriagem
      usuario={usuario}

      ocupado={ocupado}

      voltarPara="/triagem"

      voltarTexto="Voltar à triagem"

      onVoltar={(destino, opcoes) =>
        encerrar(
          destino,
          opcoes
        )
      }

      onSair={() =>
        encerrar(
          "/login",

          {
            sairConta: true,
          }
        )
      }
    >

      <main className="etc-layout">

        {/* APRESENTAÇÃO LATERAL */}

        <aside className="etc-intro">

          <div
            className="etc-watermark"
            aria-hidden="true"
          />

          <p className="el-triagem-eyebrow">
            UM ESPAÇO PARA VOCÊ
          </p>

          <h1>
            Uma conversa
            <br />
            no seu <em>tempo.</em>
          </h1>

          <p className="etc-description">
            Compartilhe com suas palavras o que
            está vivendo. A Elora organiza seu
            relato para auxiliar uma futura
            conversa com um profissional.
          </p>

          <div className="etc-feature">

            <span>

              <IconeTriagem
                nome="coracao"
                tamanho={22}
              />

            </span>

            <div>

              <strong>
                Respeito ao seu momento
              </strong>

              <p>
                Você escolhe o que deseja compartilhar.
              </p>

            </div>

          </div>

          <div className="etc-feature">

            <span>

              <IconeTriagem
                nome="conversa"
                tamanho={22}
              />

            </span>

            <div>

              <strong>
                Conversa contextual
              </strong>

              <p>
                Seu relato orienta as próximas perguntas.
              </p>

            </div>

          </div>

          <div className="etc-feature">

            <span>

              <IconeTriagem
                nome="escudo"
                tamanho={22}
              />

            </span>

            <div>

              <strong>
                Triagem opcional
              </strong>

              <p>
                Interrompa quando desejar.
              </p>

            </div>

          </div>

          <div className="etc-academic-note">

            Protótipo acadêmico.

            Utilize somente relatos fictícios.

            A Elora não realiza diagnósticos
            nem monitora emergências.

          </div>

          <button
            type="button"
            className="el-triagem-text-link etc-back"
            disabled={ocupado}
            onClick={() =>
              encerrar("/triagem")
            }
          >

            <IconeTriagem
              nome="voltar"
              tamanho={16}
            />

            Minhas triagens

          </button>

        </aside>

        {/* PAINEL DA CONVERSA */}

        <section
          className="etc-panel"
          aria-label="Triagem conversacional"
        >

          <header className="etc-panel-header">

            <div className="etc-assistant">

              <span className="etc-assistant-avatar">

                <img
                  src="/images/logo-elora.png"
                  alt=""
                />

              </span>

              <div>

                <h2>Elora</h2>

                <p>
                  Assistente virtual de triagem
                </p>

              </div>

            </div>

            <span
              className={`etc-status ${
                risco

                  ? "etc-status-risk"

                  : sessao

                    ? "etc-status-active"

                    : ""
              }`}
            >

              <i />

              {risco

                ? "Interrompida"

                : estadoIncerto

                  ? "Sessão não confirmada"

                  : operacao === "finalizar"

                    ? "Finalizando"

                    : sessao

                      ? "Em andamento"

                      : "Antes de começar"
              }

            </span>

          </header>

          {!sessao ? (

            /* CONSENTIMENTO INICIAL */

            <div className="etc-welcome">

              <p className="el-triagem-eyebrow">
                SUA CONVERSA
              </p>

              <h2>
                Vamos começar?
              </h2>

              <p>
                Não existe uma resposta certa ou
                errada. Conte aquilo que considera
                importante sobre o momento que deseja
                representar neste teste.
              </p>

              <div className="etc-welcome-note">

                <IconeTriagem
                  nome="info"
                  tamanho={21}
                />

                <p>
                  Esta é uma versão experimental.
                  Utilize somente situações fictícias.
                  Ao finalizar, a conversa e seu resumo
                  serão registrados na sua conta de teste.
                </p>

              </div>

              {!disponibilidade.verificada && (

                <div
                  className="etc-alert etc-alert-warning"
                  role="status"
                >
                  Verificando disponibilidade
                  da triagem...
                </div>

              )}

              {disponibilidade.verificada &&
                !disponibilidade.habilitada && (

                  <div
                    className="etc-alert etc-alert-warning"
                    role="alert"
                  >

                    <strong>
                      Triagem indisponível
                    </strong>

                    <p>
                      O serviço experimental de
                      triagem não está disponível
                      neste momento.
                    </p>

                    <button
                      type="button"
                      className="el-triagem-text-link"
                      onClick={() =>
                        window.location.reload()
                      }
                    >
                      Verificar novamente
                    </button>

                  </div>

              )}

              <label className="etc-consent">

                <input
                  type="checkbox"
                  checked={aceite}
                  disabled={ocupado}

                  onChange={evento =>
                    setAceite(
                      evento.target.checked
                    )
                  }
                />

                <span>
                  Entendi que devo utilizar apenas
                  relatos fictícios, que as informações
                  serão registradas ao finalizar e
                  que a triagem não constitui
                  diagnóstico psicológico.
                </span>

              </label>

              <button
                type="button"

                className="el-triagem-btn el-triagem-btn-primary etc-start"

                disabled={
                  !aceite ||

                  ocupado ||

                  !disponibilidade.verificada ||

                  !disponibilidade.habilitada
                }

                onClick={iniciar}
              >

                {operacao === "iniciar"

                  ? "Preparando conversa..."

                  : "Começar minha triagem"
                }

                <IconeTriagem nome="seta" />

              </button>

              <button
                type="button"
                className="el-triagem-text-link etc-skip"
                disabled={ocupado}

                onClick={() =>
                  encerrar("/cliente")
                }
              >
                Pular por enquanto
              </button>

            </div>

          ) : (

            <>

              {/* HISTÓRICO DA CONVERSA */}

              <div
                className="etc-chat"
                ref={chatRef}
                role="log"

                aria-label="Histórico da conversa"

                aria-live="polite"

                aria-relevant="additions"

                aria-busy={aguardandoIA}
              >

                <div className="etc-chat-date">
                  Início da conversa
                </div>

                {mensagens.map(mensagem => {

                  const paciente =
                    mensagem.papel === "paciente";

                  return (
                    <div
                      key={mensagem.id}

                      className={`etc-message-row ${
                        paciente

                          ? "etc-message-user"

                          : "etc-message-assistant"
                      }`}
                    >

                      {!paciente && (

                        <span
                          className="etc-message-avatar"
                          aria-hidden="true"
                        >

                          <img
                            src="/images/logo-elora.png"
                            alt=""
                          />

                        </span>

                      )}

                      <div className="etc-message">

                        <small>

                          {paciente

                            ? "Você"

                            : "Elora"
                          }

                        </small>

                        <p>
                          {mensagem.texto}
                        </p>

                      </div>

                    </div>
                  );
                })}

                {/* INDICADOR DE PROCESSAMENTO */}

                {aguardandoIA && (

                  <div className="etc-message-row etc-message-assistant">

                    <span
                      className="etc-message-avatar"
                      aria-hidden="true"
                    >

                      <img
                        src="/images/logo-elora.png"
                        alt=""
                      />

                    </span>

                    <div
                      className="etc-message etc-thinking"
                      role="status"
                    >

                      <div
                        className="etc-dots"
                        aria-hidden="true"
                      >
                        <i />
                        <i />
                        <i />
                      </div>

                      <p>
                        {tempoResposta >= 10

                          ? "Concluindo o processamento..."

                          : "Elora está preparando a resposta..."
                        }
                      </p>

                      {import.meta.env.DEV && (

                        <small>
                          {tempoResposta}s
                        </small>

                      )}

                    </div>

                  </div>

                )}

              </div>

              {/* PROTOCOLO DE SEGURANÇA */}

              {risco ? (

                <div
                  className="etc-alert etc-alert-danger"
                  role="alert"
                >

                  <strong>
                    A conversa automática
                    foi interrompida.
                  </strong>

                  <p>
                    Em uma situação real de risco
                    imediato, procure atendimento
                    de emergência. A Elora não
                    aciona profissionais automaticamente.
                  </p>

                  <p>

                    SAMU:{" "}

                    <a href="tel:192">
                      192
                    </a>

                    . Apoio emocional: CVV,{" "}

                    <a href="tel:188">
                      188
                    </a>

                    .

                  </p>

                </div>

              ) : estadoIncerto ? (

                <div
                  className="etc-alert etc-alert-warning"
                  role="alert"
                >

                  Não foi possível confirmar
                  o estado atual da sessão.

                </div>

              ) : operacao === "finalizar" ? (

                <div
                  className="etc-alert etc-alert-success"
                  role="status"
                >

                  <IconeTriagem
                    nome="documento"
                  />

                  <span>

                    Organizando seu relato
                    e registrando sua triagem...

                    {import.meta.env.DEV && (
                      <> ({tempoResposta}s)</>
                    )}

                  </span>

                </div>

              ) : limiteAtingido ? (

                <div
                  className="etc-alert etc-alert-success"
                  role="status"
                >

                  <IconeTriagem
                    nome="check"
                  />

                  <span>
                    Você concluiu esta etapa.
                    Agora pode gerar seu resumo.
                  </span>

                </div>

              ) : (

                /* CAMPO DE RESPOSTA */

                <form
                  className="etc-compose"
                  onSubmit={enviar}
                >

                  <label htmlFor="etc-text">
                    Sua resposta
                  </label>

                  <div className="etc-input-box">

                    <textarea
                      id="etc-text"

                      ref={campoRef}

                      rows={2}

                      maxLength={1800}

                      value={texto}

                      disabled={ocupado}

                      placeholder="Conte com suas palavras..."

                      onChange={evento =>
                        setTexto(
                          evento.target.value
                        )
                      }

                      onKeyDown={evento => {
                        if (
                          evento.key === "Enter" &&

                          !evento.shiftKey &&

                          !evento.nativeEvent.isComposing
                        ) {
                          evento.preventDefault();

                          void enviar();
                        }
                      }}
                    />

                    <div className="etc-input-actions">

                      <small>
                        {texto.length}/1800
                      </small>

                      <button
                        type="submit"

                        className="el-triagem-btn el-triagem-btn-primary"

                        disabled={
                          ocupado ||

                          texto.trim().length < 2
                        }
                      >

                        {aguardandoIA

                          ? "Processando..."

                          : "Enviar"
                        }

                        <IconeTriagem
                          nome="enviar"
                          tamanho={17}
                        />

                      </button>

                    </div>

                  </div>

                </form>

              )}

              {/* AÇÕES DA SESSÃO */}

              <div className="etc-footer">

                <button
                  type="button"

                  className="el-triagem-text-link etc-end"

                  disabled={ocupado}

                  onClick={() =>
                    encerrar("/triagem")
                  }
                >

                  {operacao === "encerrar"

                    ? "Encerrando..."

                    : estadoIncerto

                      ? "Retornar ao histórico"

                      : "Encerrar conversa"
                  }

                </button>

                {!risco &&
                  !estadoIncerto && (

                    <button
                      type="button"

                      className="el-triagem-btn el-triagem-btn-outline"

                      disabled={
                        ocupado ||

                        numeroRespostas < 1
                      }

                      onClick={finalizar}
                    >

                      {operacao === "finalizar"

                        ? "Salvando triagem..."

                        : "Finalizar triagem"
                      }

                      <IconeTriagem
                        nome="seta"
                        tamanho={18}
                      />

                    </button>

                )}

              </div>

              {/* INFORMAÇÕES DA SESSÃO */}

              <div className="etc-session-info">

                <small>
                  {numeroRespostas}/{limiteRespostas}
                  {" "}relatos registrados na sessão
                </small>

                {import.meta.env.DEV && modo && (

                  <small>

                    {modo === "ollama"

                      ? "Ollama local"

                      : modo
                    }

                  </small>

                )}

              </div>

              {/* INFORMAÇÕES TÉCNICAS
                  Visíveis somente no ambiente dev */}

              {import.meta.env.DEV &&
                ultimoTempo !== null && (

                  <div className="etc-session-info">

                    <small>

                      Última resposta:{" "}

                      {
                        (ultimoTempo / 1000)
                          .toFixed(2)
                          .replace(".", ",")
                      }

                      s

                    </small>

                    {ultimaOrigem && (

                      <small>
                        {rotuloOrigem()}
                      </small>

                    )}

                  </div>

              )}

            </>

          )}

          {erro && (

            <div
              className="etc-alert etc-alert-danger"
              role="alert"
            >

              {erro}

            </div>

          )}

        </section>

      </main>

    </EstruturaTriagem>
  );
}

// =====================================================
// COMPONENTE PROTEGIDO
//
// Não consulta todo o histórico antes de iniciar
// a conversa. Apenas valida o paciente.
// =====================================================

export default function TriagemPerguntas() {
  return (
    <AcessoTriagem
      carregarHistorico={false}
    >

      {usuario => (

        <ConversaTriagem
          key={usuario.uid}
          usuario={usuario}
        />

      )}

    </AcessoTriagem>
  );
}