import {
  useEffect,
  useState,
} from "react";

import {
  Link,
  useNavigate,
} from "react-router-dom";

import { signOut } from "firebase/auth";
import { auth } from "../firebase";

import usePlantaoPaciente
  from "../hooks/usePlantaoPaciente";

import useFotoPerfil from "../hooks/useFotoPerfil";
import AvatarPerfil from "./AvatarPerfil";

import {
  useMeuAcompanhamento,
} from "../pages/cliente/MeuAcompanhamento";

import {
  usePropostasPaciente,
} from "../pages/cliente/AgendamentoPaciente";

import {
  tituloPlantao,
} from "../pages/cliente/PlantaoPaciente";

import "../pages/cliente/ClienteHome.css";

// =====================================================
// ELORA — CABEÇALHO DO PACIENTE NA TRIAGEM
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
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l7.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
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

    sair: (
      <>
        <path d="M10 17l5-5-5-5M15 12H3" />
        <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
      </>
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
// INICIAIS DO PACIENTE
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

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function CabecalhoPacienteTriagem({
  usuario,
  ocupado = false,
  onNavegar,
  onSair,
}) {
  const navigate = useNavigate();

  const [menuMobile, setMenuMobile] =
    useState(false);

  const [menuConta, setMenuConta] =
    useState(false);

  const [menuNotificacoes, setMenuNotificacoes] =
    useState(false);

  const [saindo, setSaindo] =
    useState(false);

  const [erro, setErro] =
    useState("");

  // ===================================================
  // ACOMPANHAMENTO E NOTIFICAÇÕES
  // ===================================================

  const acompanhamento =
    useMeuAcompanhamento(usuario?.uid);

  const propostas =
    usePropostasPaciente(usuario?.uid);

  const plantao =
    usePlantaoPaciente(usuario?.uid);

  const fotoPerfil =
    useFotoPerfil(usuario?.uid);

  const possuiAcompanhamento =
    acompanhamento.atual?.status === "ativo";

  const possuiSolicitacaoPendente =
    acompanhamento.atual?.status === "pendente";

  const conviteRecebido =
    acompanhamento.pronto &&
    acompanhamento.registro?.status === "pendente" &&
    acompanhamento.registro?.destinatarioUid ===
      usuario?.uid;

  const quantidadePropostas =
    propostas.pronto
      ? propostas.quantidade
      : 0;

  const totalNotificacoes =
    Number(Boolean(conviteRecebido)) +
    quantidadePropostas;

  const bloqueado = ocupado || saindo;

  const nome =
    usuario?.nome ||
    usuario?.displayName ||
    usuario?.email ||
    "Paciente";

  // ===================================================
  // FECHAR MENUS
  // ===================================================

  function fecharMenus() {
    setMenuMobile(false);
    setMenuConta(false);
    setMenuNotificacoes(false);
  }

  useEffect(() => {
    function fecharComEscape(evento) {
      if (evento.key === "Escape") {
        fecharMenus();
      }
    }

    window.addEventListener(
      "keydown",
      fecharComEscape
    );

    return () => {
      window.removeEventListener(
        "keydown",
        fecharComEscape
      );
    };
  }, []);

  // ===================================================
  // NAVEGAÇÃO PROTEGIDA
  // ===================================================

  function navegar(evento, destino, opcoes = {}) {
    evento?.preventDefault();

    if (bloqueado) return;

    fecharMenus();

    if (onNavegar) {
      void onNavegar(destino, opcoes);
      return;
    }

    navigate(destino, opcoes);
  }

  // ===================================================
  // SAIR DA CONTA
  // ===================================================

  async function sair() {
    if (bloqueado) return;

    fecharMenus();
    setErro("");
    setSaindo(true);

    try {
      if (onSair) {
        await onSair();
        return;
      }

      await signOut(auth);

      navigate("/login", {
        replace: true,
      });

    } catch {
      setErro(
        "Não foi possível sair da conta."
      );

    } finally {
      setSaindo(false);
    }
  }

  // ===================================================
  // INTERFACE
  // ===================================================

  return (
    <header className="eh-header">

      <div className="eh-header-inner">

        {/* LOGO */}

        <Link
          to="/cliente"
          className="eh-brand"
          aria-label="Elora — área do paciente"
          onClick={evento =>
            navegar(evento, "/cliente")
          }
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
          aria-label="Alternar menu"
          aria-expanded={menuMobile}
          disabled={bloqueado}
          onClick={() =>
            setMenuMobile(atual => !atual)
          }
        >
          <Icone tipo="menu" />
        </button>

        {/* NAVEGAÇÃO */}

        <nav
          className={`eh-nav ${
            menuMobile ? "eh-nav-aberto" : ""
          }`}
          aria-label="Área do paciente"
        >

          <Link
            to="/cliente"
            onClick={evento =>
              navegar(evento, "/cliente")
            }
          >
            <Icone tipo="inicio" />
            Início
          </Link>

          {(possuiAcompanhamento ||
            possuiSolicitacaoPendente) && (
          <Link
            to="/cliente#eh-profissionais"
            onClick={evento =>
              navegar(
                evento,
                "/cliente#eh-profissionais"
              )
            }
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

          </Link>
          )}

          <Link
            to="/cliente/atendimentos"
            onClick={evento =>
              navegar(
                evento,
                "/cliente/atendimentos"
              )
            }
          >

            <Icone tipo="calendario" />

            Meus Atendimentos

            {quantidadePropostas > 0 && (
              <span className="et-nav-contador">
                {quantidadePropostas >= 100
                  ? "100+"
                  : quantidadePropostas}
              </span>
            )}

          </Link>

          <Link
            to="/triagem"
            className="eh-nav-ativo"
            aria-current="page"
            onClick={evento =>
              navegar(evento, "/triagem")
            }
          >
            <Icone tipo="coracao" />
            Triagem
          </Link>

          <Link
            to="/minha-conta"
            onClick={evento =>
              navegar(evento, "/minha-conta")
            }
          >
            <Icone tipo="usuario" />
            Minha Conta
          </Link>

        </nav>

        {/* AÇÕES */}

        <div className="eh-header-actions">

          {/* NOTIFICAÇÕES */}

          <div className="eh-popover-wrap">

            <button
              type="button"
              className="eh-icon-button"
              aria-label="Notificações"
              aria-expanded={menuNotificacoes}
              disabled={bloqueado}
              style={{ position: "relative" }}
              onClick={() => {
                setMenuNotificacoes(
                  atual => !atual
                );

                setMenuConta(false);
              }}
            >

              <Icone tipo="sino" />

              {(totalNotificacoes > 0 ||
                plantao.notificacao) && (
                <span
                  className="et-notificacao-indicador"
                  aria-hidden="true"
                />
              )}

            </button>

            {menuNotificacoes && (

              <div className="eh-popover">

                <strong>Notificações</strong>

                {conviteRecebido && (

                  <div className="et-notificacao-item">

                    <p>
                      Você recebeu uma solicitação
                      de acompanhamento psicológico.
                    </p>

                    <button
                      type="button"
                      className="et-notificacao-link"
                      onClick={evento =>
                        navegar(
                          evento,
                          "/cliente#eh-profissionais"
                        )
                      }
                    >
                      Ver acompanhamento
                    </button>

                  </div>

                )}

                {quantidadePropostas > 0 && (

                  <div className="et-notificacao-item">

                    <p>
                      <strong>
                        {quantidadePropostas === 1
                          ? "Nova proposta de atendimento"
                          : `${quantidadePropostas} propostas de atendimento`}
                      </strong>
                    </p>

                    <p>
                      Você possui sessões aguardando
                      sua confirmação.
                    </p>

                    <button
                      type="button"
                      className="et-notificacao-link"
                      onClick={evento =>
                        navegar(
                          evento,
                          "/cliente/atendimentos",
                          {
                            state: {
                              aba: "recebidos",
                            },
                          }
                        )
                      }
                    >
                      Ver propostas
                    </button>

                  </div>

                )}

                {plantao.notificacao && (

                  <div className="et-notificacao-item">

                    <p>
                      {tituloPlantao(plantao.notificacao)}
                      {" · "}
                      {plantao.notificacao.psicologoNome ||
                        "Plantão"}
                    </p>

                    <button
                      type="button"
                      className="et-notificacao-link"
                      onClick={evento =>
                        navegar(evento, "/cliente")
                      }
                    >
                      Acessar área do paciente
                    </button>

                  </div>

                )}

                {(propostas.erro ||
                  plantao.erro ||
                  acompanhamento.erro) && (
                  <p role="alert">
                    Não foi possível consultar todas
                    as notificações.
                  </p>
                )}

                {totalNotificacoes === 0 &&
                  !plantao.notificacao &&
                  !propostas.erro &&
                  !plantao.erro &&
                  !acompanhamento.erro && (

                    <p>
                      {!propostas.pronto ||
                        !acompanhamento.pronto ||
                        plantao.carregando
                        ? "Consultando notificações..."
                        : "Nenhuma notificação no momento."}
                    </p>

                )}

              </div>

            )}

          </div>

          {/* CONTA */}

          <div className="eh-popover-wrap">

            <button
              type="button"
              className="eh-avatar-button"
              aria-label="Abrir menu da conta"
              aria-expanded={menuConta}
              disabled={bloqueado}
              onClick={() => {
                setMenuConta(
                  atual => !atual
                );

                setMenuNotificacoes(false);
              }}
            >

              <AvatarPerfil
                foto={fotoPerfil}
                iniciais={iniciais(nome)}
              />

              <span aria-hidden="true">
                ⌄
              </span>

            </button>

            {menuConta && (

              <div className="eh-popover eh-menu-perfil">

                <strong>{nome}</strong>

                <small>
                  {usuario?.email}
                </small>

                <Link
                  to="/minha-conta"
                  onClick={evento =>
                    navegar(
                      evento,
                      "/minha-conta"
                    )
                  }
                >
                  <Icone tipo="usuario" />
                  Minha conta
                </Link>

                <button
                  type="button"
                  disabled={bloqueado}
                  onClick={sair}
                >
                  <Icone tipo="sair" />

                  {saindo
                    ? "Saindo..."
                    : "Sair da conta"}

                </button>

              </div>

            )}

          </div>

        </div>

      </div>

      {erro && (
        <p
          className="et-header-erro"
          role="alert"
        >
          {erro}
        </p>
      )}

    </header>
  );
}