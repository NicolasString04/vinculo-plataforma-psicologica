import { useState } from "react";

import {
  Link,
  useNavigate,
} from "react-router-dom";

import {
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";

import { auth } from "../../firebase";
import { ehAdmin } from "../../services/adminApi";

import "./AdminLogin.css";

// =====================================================
// ELORA — LOGIN ADMINISTRATIVO
//
// Entrada exclusiva do painel. Aceita qualquer conta
// com a permissão `admin`, sem exigir perfil de
// paciente ou psicólogo. A decisão final de acesso é
// sempre do servidor (token com `admin: true`).
// =====================================================

function mensagemErro(codigo) {
  switch (codigo) {
    case "auth/invalid-credential":
    case "auth/invalid-email":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "E-mail ou senha incorretos.";

    case "auth/too-many-requests":
      return "Muitas tentativas. Aguarde um momento e tente de novo.";

    case "auth/user-disabled":
      return "Esta conta está desativada.";

    case "auth/network-request-failed":
      return "Sem conexão. Verifique sua internet.";

    default:
      return "Não foi possível entrar. Tente novamente.";
  }
}

export default function AdminLogin() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(evento) {
    evento.preventDefault();

    if (enviando) return;

    setErro("");
    setEnviando(true);

    try {
      const { user } = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        senha
      );

      if (!user.emailVerified) {
        await signOut(auth);
        setErro("Confirme o e-mail da conta antes de entrar.");
        return;
      }

      if (!(await ehAdmin(user))) {
        await signOut(auth);
        setErro("Acesso restrito a administradores.");
        return;
      }

      navigate("/admin", { replace: true });
    } catch (falha) {
      setErro(mensagemErro(falha?.code));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="al-root">
      <div className="al-brilho" aria-hidden="true" />

      <section className="al-cartao" aria-labelledby="al-titulo">
        <Link className="al-marca" to="/" aria-label="Elora — início">
          <img src="/images/logo-elora.png" alt="" />
          <span>elora</span>
        </Link>

        <p className="al-selo">Área administrativa</p>

        <h1 id="al-titulo">Entrar no painel</h1>

        <p className="al-sub">
          Acompanhe cadastros, psicólogos e a saúde da plataforma.
        </p>

        <form onSubmit={entrar} noValidate>
          <label htmlFor="al-email">E-mail</label>
          <input
            id="al-email"
            type="email"
            autoComplete="username"
            autoFocus
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@elora.com"
          />

          <label htmlFor="al-senha">Senha</label>
          <div className="al-senha">
            <input
              id="al-senha"
              type={mostrar ? "text" : "password"}
              autoComplete="current-password"
              required
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder="Sua senha"
            />

            <button
              type="button"
              className="al-ver"
              onClick={() => setMostrar((v) => !v)}
              aria-pressed={mostrar}
            >
              {mostrar ? "Ocultar" : "Mostrar"}
            </button>
          </div>

          {erro && (
            <p className="al-erro" role="alert">
              {erro}
            </p>
          )}

          <button
            className="al-entrar"
            type="submit"
            disabled={enviando || !email || !senha}
          >
            {enviando ? "Entrando…" : "Entrar"}
          </button>
        </form>

        <p className="al-rodape">
          Não é administrador? <Link to="/login">Voltar ao login comum</Link>
        </p>
      </section>
    </main>
  );
}
