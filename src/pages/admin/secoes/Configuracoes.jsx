import { useState } from "react";

import {
  alterarAdmin,
  listarAdmins,
} from "../../../services/adminApi";

import useCarga from "../useCarga";
import Estado from "./Estado";

export default function Configuracoes({ emailAtual }) {
  const { dados, erro, carregando, recarregar } =
    useCarga(listarAdmins);

  const [email, setEmail] = useState("");
  const [falha, setFalha] = useState("");
  const [ok, setOk] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function executar(emailAlvo, acao) {
    setFalha("");
    setOk("");
    setOcupado(true);

    try {
      await alterarAdmin(emailAlvo, acao);
      setOk(
        acao === "conceder"
          ? "Permissão concedida. A pessoa deve sair e entrar de novo."
          : "Permissão removida."
      );
      setEmail("");
      await recarregar();
    } catch (e) {
      setFalha(e.message);
    } finally {
      setOcupado(false);
    }
  }

  function adicionar(evento) {
    evento.preventDefault();

    const alvo = email.trim();

    if (
      alvo &&
      window.confirm(
        `Dar acesso de administrador a ${alvo}? A conta precisa já existir e ter o e-mail confirmado.`
      )
    ) {
      executar(alvo, "conceder");
    }
  }

  function remover(a) {
    if (window.confirm(`Remover o acesso de ${a.email}?`)) {
      executar(a.email, "remover");
    }
  }

  return (
    <>
      <section className="adm-painel">
        <header className="adm-painel-topo">
          <h3>Administradores</h3>
        </header>

        <Estado carregando={carregando && !dados} erro={erro} onTentar={recarregar} />

        {dados && (
          <ul className="adm-admins">
            {dados.admins.map((a) => (
              <li key={a.uid}>
                <div>
                  <strong>{a.email}</strong>
                  {!a.emailVerificado && (
                    <span className="adm-tag adm-tag-aviso">e-mail não confirmado</span>
                  )}
                </div>

                {a.email.toLowerCase() === (emailAtual ?? "").toLowerCase() ? (
                  <span className="adm-legenda">você</span>
                ) : (
                  <button
                    type="button"
                    className="adm-perigo"
                    disabled={ocupado}
                    onClick={() => remover(a)}
                  >
                    Remover acesso
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        <form className="adm-filtros" onSubmit={adicionar}>
          <input
            type="email"
            placeholder="E-mail da conta que será administradora"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="E-mail do novo administrador"
          />
          <button type="submit" disabled={ocupado || !email.trim()}>
            Conceder acesso
          </button>
        </form>

        {falha && <p className="adm-erro" role="alert">{falha}</p>}
        {ok && <p className="adm-sucesso" role="status">{ok}</p>}

        <p className="adm-nota">
          Todas as alterações de permissão e de contas ficam registradas na
          auditoria (quem fez, o quê e quando).
        </p>
      </section>

      <section className="adm-painel">
        <header className="adm-painel-topo">
          <h3>Parâmetros da plataforma</h3>
        </header>

        <p className="adm-vazio-bloco">
          Ainda não há parâmetros configuráveis pelo painel. Eles aparecem aqui
          quando a plataforma passar a ter regras ajustáveis, como valores e
          limites.
        </p>
      </section>
    </>
  );
}
