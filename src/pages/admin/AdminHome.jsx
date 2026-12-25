import { useEffect, useState } from "react";

import {
  Link,
  Navigate,
  NavLink,
  useParams,
} from "react-router-dom";

import {
  onAuthStateChanged,
  signOut,
} from "firebase/auth";

import { auth } from "../../firebase";
import { ehAdmin } from "../../services/adminApi";

import Icone from "./Icone";
import LimiteErro from "./LimiteErro";

import Painel from "./secoes/Painel";
import Psicologos from "./secoes/Psicologos";
import Pacientes from "./secoes/Pacientes";
import Reportes from "./secoes/Reportes";
import Atendimentos from "./secoes/Atendimentos";
import Financeiro from "./secoes/Financeiro";
import Configuracoes from "./secoes/Configuracoes";

import "./AdminHome.css";

// =====================================================
// ELORA — PAINEL ADMINISTRATIVO
//
// Menu lateral + seções. Mostra números agregados e
// permite gerir cadastros. Nunca exibe dados clínicos.
// =====================================================

const MENU = [
  { id: "painel", titulo: "Painel Adm", icone: "home", rota: "/admin" },
  { id: "psicologos", titulo: "Psicólogos", icone: "users", rota: "/admin/psicologos" },
  { id: "pacientes", titulo: "Pacientes", icone: "user", rota: "/admin/pacientes" },
  { id: "reportes", titulo: "Reportes", icone: "flag", rota: "/admin/reportes" },
  { id: "atendimentos", titulo: "Atendimentos", icone: "calendar", rota: "/admin/atendimentos" },
  { id: "financeiro", titulo: "Financeiro", icone: "dollar", rota: "/admin/financeiro" },
  { id: "configuracoes", titulo: "Configurações", icone: "settings", rota: "/admin/configuracoes" },
];

export default function AdminHome() {
  const { aba = "painel" } = useParams();

  const [estado, setEstado] = useState("carregando");
  const [usuario, setUsuario] = useState(null);
  const [menuAberto, setMenuAberto] = useState(false);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        if (!u) {
          setUsuario(null);
          setEstado("login");
          return;
        }

        try {
          if (await ehAdmin(u)) {
            setUsuario(u);
            setEstado("ok");
          } else {
            setEstado("negado");
          }
        } catch {
          setEstado("negado");
        }
      }),
    []
  );

  const atual = MENU.find((m) => m.id === aba);

  if (!atual) {
    return <Navigate to="/admin" replace />;
  }

  if (estado === "carregando") {
    return <main className="adm-aviso">Carregando…</main>;
  }

  if (estado === "login") {
    return <Navigate to="/admin/login" replace />;
  }

  if (estado === "negado") {
    return (
      <main className="adm-aviso">
        <h1>Acesso restrito</h1>
        <p>Esta conta não tem permissão de administrador.</p>
        <button type="button" onClick={() => signOut(auth)}>
          Sair e trocar de conta
        </button>
        <Link to="/">Voltar ao início</Link>
      </main>
    );
  }

  const email = usuario?.email ?? "";
  const nome = email ? email.split("@")[0] : "admin";

  let conteudo;

  switch (atual.id) {
    case "psicologos":
      conteudo = <Psicologos />;
      break;
    case "pacientes":
      conteudo = <Pacientes />;
      break;
    case "reportes":
      conteudo = <Reportes />;
      break;
    case "atendimentos":
      conteudo = <Atendimentos />;
      break;
    case "financeiro":
      conteudo = <Financeiro />;
      break;
    case "configuracoes":
      conteudo = <Configuracoes emailAtual={email} />;
      break;
    default:
      conteudo = <Painel nome={nome} />;
  }

  return (
    <div className="adm-layout">
      <aside className="adm-lateral">
        <div className="adm-lateral-topo">
          <Link
            className="adm-marca"
            to="/admin"
            aria-label="Painel Elora"
            onClick={() => setMenuAberto(false)}
          >
            <img src="/images/logo-elora.png" alt="" />
            <span>Elora</span>
          </Link>

          <button
            type="button"
            className="adm-menu-btn"
            aria-label={menuAberto ? "Fechar menu" : "Abrir menu"}
            aria-expanded={menuAberto}
            aria-controls="adm-menu"
            onClick={() => setMenuAberto((v) => !v)}
          >
            {menuAberto ? "×" : "☰"}
          </button>
        </div>

        <nav
          id="adm-menu"
          className={menuAberto ? "aberto" : ""}
          aria-label="Seções do painel"
        >
          {MENU.map((m) => (
            <NavLink
              key={m.id}
              to={m.rota}
              end={m.id === "painel"}
              onClick={() => setMenuAberto(false)}
              className={({ isActive }) =>
                isActive ? "ativo" : ""
              }
            >
              <Icone nome={m.icone} />
              {m.titulo}
            </NavLink>
          ))}
        </nav>

        <p className="adm-lateral-rodape">
          Cuidar também<br />é administrar. 💜
        </p>
      </aside>

      <div className="adm-principal">
        <header className="adm-topo">
          <h1>
            {atual.id === "painel"
              ? "Painel Administrativo"
              : atual.titulo}
          </h1>

          <div className="adm-topo-direita">
            <span className="adm-selo">
              <Icone nome="shield" tamanho={16} /> Acesso administrativo
            </span>

            <span className="adm-avatar" title={email}>
              {(nome[0] ?? "A").toUpperCase()}
            </span>

            <button
              type="button"
              className="adm-sair"
              onClick={() => signOut(auth)}
            >
              <Icone nome="logout" tamanho={16} /> Sair
            </button>
          </div>
        </header>

        <main className="adm-conteudo">
          <LimiteErro key={atual.id}>{conteudo}</LimiteErro>
        </main>
      </div>
    </div>
  );
}
