
import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { useLocation, useNavigate } from "react-router-dom";
import { auth } from "../firebase";

import {
  CHAMADA_MAXIMA_MS,
  CHAVE_SESSAO_ELORA,
  estadoSessaoElora,
  lerSessaoElora,
  limparSessaoElora,
  registrarAtividadeElora,
} from "../services/sessaoElora";

import "./ControleSessaoElora.css";

// Somente áreas privadas.
// Home, login e cadastro permanecem públicos.
const ROTAS_PRIVADAS =
  /^\/(cliente|psicologo|minha-conta|meus-atendimentos|triagem|atendimento)(\/|$)/;

function rotaLogin(perfil, pathname) {
  return perfil === "psicologo" ||
    pathname.startsWith("/psicologo")
    ? "/login/psicologo"
    : "/login";
}

export default function ControleSessaoElora({ children }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const protegida = ROTAS_PRIVADAS.test(pathname);

  const [autorizada, setAutorizada] = useState(false);
  const [mostrarAviso, setMostrarAviso] = useState(false);
  const [restanteMs, setRestanteMs] = useState(0);

  const encerrandoRef = useRef(false);
  const ultimaInteracaoRef = useRef(0);
  const chamadaRef = useRef({
    ativa: false,
    desde: 0,
  });

  // ================================================
  // VERIFICAR AUTENTICAÇÃO E SESSÃO
  // ================================================

  useEffect(() => {
    if (!protegida) {
      setAutorizada(false);
      setMostrarAviso(false);
      return undefined;
    }

    let ativo = true;
    encerrandoRef.current = false;
    setAutorizada(false);

    const cancelar = onAuthStateChanged(
      auth,
      async (usuario) => {
        if (!ativo) return;

        if (!usuario) {
          limparSessaoElora();
          setAutorizada(false);

          navigate(
            rotaLogin(null, pathname),
            { replace: true }
          );

          return;
        }

        const registro = lerSessaoElora(usuario.uid);
        const sessaoValida =
          estadoSessaoElora(usuario.uid).valida;
        const emailConfirmado = usuario.emailVerified;

        if (!sessaoValida || !emailConfirmado) {
          setAutorizada(false);
          limparSessaoElora();

          try {
            await signOut(auth);
          } finally {
            if (ativo) {
              navigate(
                rotaLogin(registro?.tipo, pathname),
                {
                  replace: true,
                  state: {
                    mensagem: !emailConfirmado
                      ? "Confirme seu e-mail antes de continuar."
                      : "Sua sessão expirou. Entre novamente.",
                  },
                }
              );
            }
          }

          return;
        }

        setAutorizada(true);
      }
    );

    return () => {
      ativo = false;
      cancelar();
    };
  }, [protegida, navigate]);

  // ================================================
  // CONTROLE DE INATIVIDADE
  // ================================================

  useEffect(() => {
    if (!protegida || !autorizada) {
      return undefined;
    }

    const usuario = auth.currentUser;
    if (!usuario) return undefined;

    const uid = usuario.uid;
    const registroInicial = lerSessaoElora(uid);
    const destino = rotaLogin(
      registroInicial?.tipo,
      pathname
    );

    let ativo = true;

    async function encerrarPorInatividade() {
      if (encerrandoRef.current) return;

      encerrandoRef.current = true;
      setAutorizada(false);
      setMostrarAviso(false);
      limparSessaoElora();

      try {
        await signOut(auth);
      } catch (erro) {
        console.error(
          "Falha ao encerrar sessão:",
          erro
        );
      } finally {
        if (ativo) {
          navigate(destino, {
            replace: true,
            state: {
              mensagem:
                "Sua sessão expirou por inatividade.",
            },
          });
        }
      }
    }

    // ================================================
    // AVALIAR TEMPO DA SESSÃO
    // ================================================

    function avaliarSessao() {
      if (encerrandoRef.current) return;

      const agora = Date.now();
      const chamada = chamadaRef.current;

      const chamadaEmAndamento =
        pathname.startsWith("/atendimento/") &&
        chamada.ativa &&
        agora - chamada.desde < CHAMADA_MAXIMA_MS;

      // Durante uma videochamada conectada,
      // a atividade de áudio/vídeo mantém a sessão.
      if (
        chamadaEmAndamento &&
        estadoSessaoElora(uid, agora).valida
      ) {
        registrarAtividadeElora(uid, agora);
      }

      const estado = estadoSessaoElora(uid, agora);

      if (!estado.valida) {
        void encerrarPorInatividade();
        return;
      }

      if (ativo) {
        setMostrarAviso(estado.aviso);
        setRestanteMs(estado.restanteMs);
      }
    }

    // ================================================
    // REGISTRAR INTERAÇÃO REAL
    // ================================================

    function registrarInteracao(evento) {
      if (
        evento.type === "keydown" &&
        evento.repeat
      ) {
        return;
      }

      if (!evento.isTrusted) return;

      if (!estadoSessaoElora(uid).valida) {
        void encerrarPorInatividade();
        return;
      }

      const agora = Date.now();

      // Evita escritas excessivas no localStorage.
      if (
        agora - ultimaInteracaoRef.current > 4000
      ) {
        registrarAtividadeElora(uid, agora);
        ultimaInteracaoRef.current = agora;
      }

      setMostrarAviso(false);
    }

    // ================================================
    // ESTADO DA VIDEOCHAMADA
    // ================================================

    function receberChamada(evento) {
      if (!pathname.startsWith("/atendimento/")) {
        return;
      }

      const ativa = evento.detail?.ativa === true;

      if (
        ativa &&
        !chamadaRef.current.ativa
      ) {
        chamadaRef.current = {
          ativa: true,
          desde: Date.now(),
        };
      } else if (!ativa) {
        chamadaRef.current = {
          ativa: false,
          desde: 0,
        };
      }

      avaliarSessao();
    }

    // ================================================
    // RETORNO À ABA / OUTRAS ABAS
    // ================================================

    function checarVisibilidade() {
      if (!document.hidden) {
        avaliarSessao();
      }
    }

    function checarOutraAba(evento) {
      if (evento.key === CHAVE_SESSAO_ELORA) {
        avaliarSessao();
      }
    }

    // ================================================
    // EVENTOS DO NAVEGADOR
    // ================================================

    window.addEventListener(
      "pointerdown",
      registrarInteracao,
      { passive: true }
    );

    window.addEventListener(
      "touchstart",
      registrarInteracao,
      { passive: true }
    );

    window.addEventListener(
      "keydown",
      registrarInteracao
    );

    window.addEventListener(
      "focus",
      avaliarSessao
    );

    window.addEventListener(
      "storage",
      checarOutraAba
    );

    window.addEventListener(
      "elora:chamada",
      receberChamada
    );

    document.addEventListener(
      "visibilitychange",
      checarVisibilidade
    );

    const temporizador = window.setInterval(
      avaliarSessao,
      5000
    );

    avaliarSessao();

    return () => {
      ativo = false;

      window.clearInterval(temporizador);

      window.removeEventListener(
        "pointerdown",
        registrarInteracao
      );

      window.removeEventListener(
        "touchstart",
        registrarInteracao
      );

      window.removeEventListener(
        "keydown",
        registrarInteracao
      );

      window.removeEventListener(
        "focus",
        avaliarSessao
      );

      window.removeEventListener(
        "storage",
        checarOutraAba
      );

      window.removeEventListener(
        "elora:chamada",
        receberChamada
      );

      document.removeEventListener(
        "visibilitychange",
        checarVisibilidade
      );
    };
  }, [autorizada, protegida, pathname, navigate]);

  // ================================================
  // CONTINUAR CONECTADO
  // ================================================

  function continuarConectado() {
    const uid = auth.currentUser?.uid;

    if (
      !uid ||
      !registrarAtividadeElora(uid)
    ) {
      return;
    }

    setMostrarAviso(false);
  }

  // ================================================
  // SAIR AGORA
  // ================================================

  async function sairAgora() {
    limparSessaoElora();
    setAutorizada(false);
    setMostrarAviso(false);

    await signOut(auth);

    navigate(
      rotaLogin(null, pathname),
      { replace: true }
    );
  }

  // ================================================
  // BLOQUEAR RENDERIZAÇÃO PRIVADA
  // ================================================

  const validoNesteInstante =
    !!auth.currentUser &&
    estadoSessaoElora(
      auth.currentUser.uid
    ).valida;

  if (
    protegida &&
    (!autorizada || !validoNesteInstante)
  ) {
    return (
      <main
        className="elora-sessao-verificando"
        role="status"
      >
        Verificando sua sessão...
      </main>
    );
  }

  // ================================================
  // INTERFACE
  // ================================================

  return (
    <>
      {children}

      {protegida && mostrarAviso && (
        <div className="elora-sessao-fundo">
          <section
            className="elora-sessao-dialogo"
            role="dialog"
            aria-modal="true"
            aria-labelledby="elora-sessao-titulo"
          >
            <h2 id="elora-sessao-titulo">
              Sua sessão vai expirar
            </h2>

            <p>
              Por segurança, a Elora encerra
              o acesso após 30 minutos de
              inatividade. Você tem aproximadamente{" "}
              <strong>
                {Math.max(
                  1,
                  Math.ceil(restanteMs / 60000)
                )}{" "}
                minuto(s)
              </strong>{" "}
              para continuar.
            </p>

            <div className="elora-sessao-acoes">
              <button
                type="button"
                onClick={sairAgora}
              >
                Sair agora
              </button>

              <button
                type="button"
                onClick={continuarConectado}
              >
                Continuar conectado
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
