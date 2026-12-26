import {
  useState,
} from "react";

import {
  Link,
  useNavigate,
  useSearchParams,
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
  obterTriagemTemporaria,
  formatarDataTriagem,
} from "../services/triagemTemporaria";

import "./Triagem.css";
import "./TriagemConversa.css";
import "./TriagemFinal.css";

// =====================================================
// ELORA — RESUMO DA TRIAGEM
// BETA 0.4
//
// Consulta de triagens persistidas no Firestore.
// =====================================================

// =====================================================
// EXPORTAR RESUMO DO PACIENTE
// =====================================================

function baixarResumo(registro) {
  const resumo =
    registro.resumo;

  const conteudo = [
    "ELORA — RESUMO DE TRIAGEM EXPERIMENTAL",

    "",

    `Data: ${formatarDataTriagem(
      registro.criadoEm
    )}`,

    `Identificador: ${registro.id}`,

    `Relatos registrados: ${registro.totalRelatos}`,

    "",

    "Documento experimental de teste.",

    "Não constitui diagnóstico psicológico.",

    "",

    "SÍNTESE DO RELATO",

    resumo.sintese,

    "",

    "CONTEXTO",

    resumo.contexto ||
      "Não informado.",

    "",

    "RELATOS ORGANIZADOS",

    ...resumo.manifestacoes.flatMap(
      item => [
        item.descricao,

        ...item.evidenciasDoRelato,

        item.ressalva,

        "",
      ]
    ),

    "",

    "INFORMAÇÕES A ESCLARECER",

    ...resumo.lacunas,

    "",

    resumo.aviso,

    resumo.avisoTeste,

  ].join("\n");

  const arquivo =
    new Blob(
      [conteudo],

      {
        type:
          "text/plain;charset=utf-8",
      }
    );

  const url =
    URL.createObjectURL(
      arquivo
    );

  const link =
    document.createElement("a");

  link.href = url;

  link.download =
    `elora-triagem-${registro.id.slice(0, 8)}.txt`;

  document.body.appendChild(
    link
  );

  link.click();

  link.remove();

  window.setTimeout(
    () =>
      URL.revokeObjectURL(url),

    1000
  );
}

// =====================================================
// VISUALIZAÇÃO INDIVIDUAL
// =====================================================

function ResumoPaciente({
  usuario,
}) {
  const navigate =
    useNavigate();

  const [parametros] =
    useSearchParams();

  const [saindo, setSaindo] =
    useState(false);

  const [erro, setErro] =
    useState("");

  const id =
    parametros.get("id");

  // O histórico já foi consultado
  // pelo componente AcessoTriagem.

  const registro =
    obterTriagemTemporaria(
      usuario.uid,

      id
    );

  // ===================================================
  // SAIR DA CONTA
  // ===================================================

  async function sair() {
    if (saindo) return;

    const confirmado =
      window.confirm(
        "Deseja sair da sua conta? " +
        "Suas triagens concluídas permanecerão registradas."
      );

    if (!confirmado) {
      return;
    }

    setSaindo(true);

    setErro("");

    try {
      await signOut(auth);

      navigate(
        "/login",

        {
          replace: true,
        }
      );

    } catch {
      setErro(
        "Não foi possível sair da conta. " +
        "Tente novamente."
      );

      setSaindo(false);
    }
  }

  // ===================================================
  // BAIXAR DOCUMENTO
  // ===================================================

  function exportarResumo() {
    if (
      !registro ||

      saindo ||

      auth.currentUser?.uid !==
        usuario.uid
    ) {
      return;
    }

    const confirmado =
      window.confirm(
        "Deseja baixar uma cópia do seu resumo de triagem? " +
        "O arquivo ficará armazenado neste dispositivo."
      );

    if (!confirmado) {
      return;
    }

    try {
      setErro("");

      baixarResumo(
        registro
      );

    } catch {
      setErro(
        "Não foi possível exportar o resumo."
      );
    }
  }

  // ===================================================
  // REGISTRO NÃO DISPONÍVEL
  // ===================================================

  if (!registro) {
    return (
      <EstruturaTriagem
        usuario={usuario}

        voltarPara="/triagem"

        voltarTexto="Voltar à triagem"

        ocupado={saindo}

        onSair={sair}
      >

        <main className="el-triagem-acesso">

          <div className="el-triagem-card">

            <span className="el-triagem-icone-grande">

              <IconeTriagem
                nome="documento"
                tamanho={30}
              />

            </span>

            <h1>
              Resumo não disponível
            </h1>

            <p>
              Não foi possível localizar esta
              triagem entre os registros disponíveis
              da sua conta.
            </p>

            <p>
              Retorne ao histórico para consultar
              suas triagens concluídas.
            </p>

            <Link
              to="/triagem"

              className="el-triagem-btn el-triagem-btn-primary"
            >
              Voltar às minhas triagens
            </Link>

            {erro && (

              <p role="alert">
                {erro}
              </p>

            )}

          </div>

        </main>

      </EstruturaTriagem>
    );
  }

  const resumo =
    registro.resumo;

  // ===================================================
  // INTERFACE PRINCIPAL
  // ===================================================

  return (
    <EstruturaTriagem
      usuario={usuario}

      voltarPara="/triagem"

      voltarTexto="Minhas triagens"

      ocupado={saindo}

      onSair={sair}
    >

      <main className="etf-container">

        {/* BANNER */}

        <section className="etf-hero">

          <span className="etf-hero-icon">

            <IconeTriagem
              nome="check"
              tamanho={30}
            />

          </span>

          <div>

            <p className="el-triagem-eyebrow">
              SEU ESPAÇO DE CUIDADO
            </p>

            <h1>
              Triagem <em>concluída.</em>
            </h1>

            <p>
              Confira as informações organizadas
              durante sua conversa com a Elora.
              Seu resumo está registrado na sua conta.
            </p>

          </div>

        </section>

        <div className="etf-layout">

          {/* COLUNA PRINCIPAL */}

          <section className="etf-main">

            <div className="el-triagem-card">

              {/* CABEÇALHO DO RESUMO */}

              <div className="etf-heading">

                <span className="etf-icon">

                  <IconeTriagem
                    nome="documento"
                    tamanho={24}
                  />

                </span>

                <div>

                  <h2>
                    Seu resumo de triagem
                  </h2>

                  <small>

                    {formatarDataTriagem(
                      registro.criadoEm
                    )}

                    {" · "}

                    {registro.totalRelatos}

                    {" relato(s)"}

                  </small>

                </div>

                <span className="el-triagem-status el-triagem-status-concluida">
                  Concluída
                </span>

              </div>

              <div className="etf-divider" />

              {/* SÍNTESE DO RELATO */}

              <section className="etf-section">

                <h3>
                  Síntese do relato
                </h3>

                <div className="etf-summary">

                  {resumo.sintese}

                </div>

              </section>

              {/* CONTEXTO */}

              {resumo.contexto && (

                <section className="etf-section">

                  <h3>
                    Contexto
                  </h3>

                  <p>
                    {resumo.contexto}
                  </p>

                </section>

              )}

              {/* RELATOS ORGANIZADOS */}

              {resumo.manifestacoes.length > 0 && (

                <details className="etf-details">

                  <summary>
                    Relatos organizados
                  </summary>

                  <div className="etf-detail-content">

                    {resumo.manifestacoes.map(
                      (item, indice) => (

                        <div
                          key={indice}

                          className="etf-report-item"
                        >

                          <strong>

                            {item.descricao ||

                              `Relato ${indice + 1}`

                            }

                          </strong>

                          {item.evidenciasDoRelato.map(
                            (evidencia, numero) => (

                              <p key={numero}>
                                {evidencia}
                              </p>

                            )
                          )}

                          {item.ressalva && (

                            <small>
                              {item.ressalva}
                            </small>

                          )}

                        </div>

                      )
                    )}

                  </div>

                </details>

              )}

              {/* INFORMAÇÕES A ESCLARECER */}

              {resumo.lacunas.length > 0 && (

                <details className="etf-details">

                  <summary>
                    Informações a esclarecer
                  </summary>

                  <div className="etf-detail-content">

                    <ul>

                      {resumo.lacunas.map(
                        (item, indice) => (

                          <li key={indice}>
                            {item}
                          </li>

                        )
                      )}

                    </ul>

                  </div>

                </details>

              )}

              {/* AVISO EXPERIMENTAL */}

              <div className="etf-disclaimer">

                <IconeTriagem
                  nome="info"
                  tamanho={20}
                />

                <p>
                  Este resumo foi organizado
                  automaticamente a partir dos relatos
                  apresentados durante a triagem
                  experimental.

                  Não constitui diagnóstico
                  psicológico e não substitui
                  avaliação profissional.
                </p>

              </div>

            </div>

          </section>

          {/* COLUNA AUXILIAR */}

          <aside className="etf-sidebar">

            <div className="el-triagem-card">

              <p className="el-triagem-eyebrow">
                PRÓXIMOS PASSOS
              </p>

              <h2>
                Seu cuidado continua.
              </h2>

              <p>
                Conheça os profissionais disponíveis
                ou retorne às suas triagens
                quando desejar.
              </p>

              <div className="etf-actions">

                {/* BUSCAR PSICÓLOGO */}

                <Link
                  to="/cliente"

                  className="el-triagem-btn el-triagem-btn-primary"
                >

                  Buscar psicólogo

                  <IconeTriagem
                    nome="seta"
                    tamanho={18}
                  />

                </Link>

                {/* HISTÓRICO */}

                <Link
                  to="/triagem"

                  className="el-triagem-btn el-triagem-btn-outline"
                >

                  <IconeTriagem
                    nome="historico"
                    tamanho={18}
                  />

                  Minhas triagens

                </Link>

                {/* NOVA TRIAGEM */}

                <Link
                  to="/triagem/perguntas"

                  className="el-triagem-btn el-triagem-btn-outline"
                >

                  <IconeTriagem
                    nome="adicionar"
                    tamanho={18}
                  />

                  Realizar nova triagem

                </Link>

              </div>

              <div className="etf-divider" />

              {/* BAIXAR RESUMO */}

              <button
                type="button"

                className="el-triagem-text-link etf-download"

                disabled={saindo}

                onClick={exportarResumo}
              >

                <IconeTriagem
                  nome="baixar"
                  tamanho={18}
                />

                Baixar resumo de teste

              </button>

              {/* SAIR */}

              <button
                type="button"

                className="el-triagem-text-link etf-logout"

                disabled={saindo}

                onClick={sair}
              >

                {saindo

                  ? "Saindo..."

                  : "Sair da conta"
                }

              </button>

              {erro && (

                <p
                  className="etf-error"
                  role="alert"
                >

                  {erro}

                </p>

              )}

            </div>

            {/* HISTÓRICO PERMANENTE */}

            <div className="el-triagem-notice">

              <IconeTriagem
                nome="historico"
                tamanho={23}
              />

              <div>

                <strong>
                  Histórico de triagens
                </strong>

                <p>
                  Esta triagem foi registrada
                  na sua conta.
                </p>

                <p>
                  Você poderá consultar seu resumo
                  posteriormente ou realizar uma
                  nova triagem quando desejar.
                </p>

                <p>
                  Uma nova triagem não substitui
                  os registros anteriores.
                </p>

              </div>

            </div>

            {/* AVISO ACADÊMICO */}

            <div className="el-triagem-notice">

              <IconeTriagem
                nome="escudo"
                tamanho={23}
              />

              <div>

                <strong>
                  Ambiente experimental
                </strong>

                <p>
                  Utilize exclusivamente
                  relatos fictícios.
                  Esta funcionalidade ainda
                  não possui validação clínica.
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
// COMPONENTE PROTEGIDO
//
// Consulta o histórico persistente antes de
// disponibilizar o resumo solicitado.
// =====================================================

export default function TriagemResumo() {
  return (
    <AcessoTriagem
      carregarHistorico={true}
    >

      {usuario => (

        <ResumoPaciente
          key={usuario.uid}
          usuario={usuario}
        />

      )}

    </AcessoTriagem>
  );
}