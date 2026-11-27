import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { auth } from "../firebase";

import "./FeedbackElora.css";

// =====================================================
// ELORA BETA 0.1 — CENTRAL DE FEEDBACK
// =====================================================

const MAX_RELATOS = 5;
const MAX_ANEXOS = 3;
const MAX_BYTES = 5 * 1024 * 1024;

const TIPOS_PERMITIDOS = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "text/plain",
];

// =====================================================
// FUNÇÕES AUXILIARES
// =====================================================

function novoRelato(tipo = "") {
  return {
    id: crypto.randomUUID(),
    tipo,
    titulo: "",
    descricao: "",
    arquivos: [],
  };
}

function formatarTamanho(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function arquivoBase64(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();

    leitor.onload = () => {
      const conteudo = String(
        leitor.result || ""
      ).split(",")[1];

      if (!conteudo) {
        reject(
          new Error(
            "Não foi possível preparar o arquivo."
          )
        );

        return;
      }

      resolve(conteudo);
    };

    leitor.onerror = () => {
      reject(
        new Error(
          "Não foi possível ler o arquivo selecionado."
        )
      );
    };

    leitor.onabort = () => {
      reject(
        new Error(
          "A leitura do arquivo foi interrompida."
        )
      );
    };

    leitor.readAsDataURL(arquivo);
  });
}

// =====================================================
// ÍCONES
// =====================================================

function Icone({ tipo, tamanho = 22 }) {
  const desenhos = {
    bug: (
      <>
        <rect
          x="6"
          y="7"
          width="12"
          height="14"
          rx="6"
        />

        <path d="M9 7V5a3 3 0 0 1 6 0v2" />

        <path d="M12 9v12M3 10h3M18 10h3M3 15h3M18 15h3M4 21l3-3M20 21l-3-3" />
      </>
    ),

    feedback: (
      <>
        <path d="M9 18h6M10 22h4" />

        <path d="M8 14a7 7 0 1 1 8 0c-1 1-1 2-1 3H9c0-1 0-2-1-3Z" />
      </>
    ),

    upload: (
      <>
        <path d="M12 16V4M7 9l5-5 5 5" />

        <path d="M4 15v5h16v-5" />
      </>
    ),

    enviar: (
      <>
        <path d="m22 2-7 20-4-9-9-4 20-7Z" />

        <path d="M22 2 11 13" />
      </>
    ),

    sucesso: (
      <>
        <circle cx="12" cy="12" r="9" />

        <path d="m8 12 3 3 5-6" />
      </>
    ),

    arquivo: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />

        <path d="M14 2v6h6M8 13h8M8 17h8" />
      </>
    ),

    seguranca: (
      <>
        <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />

        <path d="m9 12 2 2 4-4" />
      </>
    ),

    copiar: (
      <>
        <rect
          x="8"
          y="8"
          width="12"
          height="12"
          rx="2"
        />

        <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
      </>
    ),

    alerta: (
      <>
        <circle cx="12" cy="12" r="9" />

        <path d="M12 7v6M12 17h.01" />
      </>
    ),

    mensagem: (
      <>
        <path d="M21 11a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.9-5A9 9 0 1 1 21 11Z" />

        <path d="M8 11h.01M12 11h.01M16 11h.01" />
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
      {desenhos[tipo] || desenhos.mensagem}
    </svg>
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function FeedbackElora() {
  const dialogRef = useRef(null);

  const envioEmAndamento = useRef(false);

  const tituloModalId = useId();

  const [relatos, setRelatos] = useState(
    () => [novoRelato()]
  );

  const [enviando, setEnviando] = useState(false);

  const [erro, setErro] = useState("");

  const [erroRelato, setErroRelato] = useState(null);

  const [sucesso, setSucesso] = useState(false);

  const [protocolo, setProtocolo] = useState("");

  const [copiado, setCopiado] = useState(false);

  const [
    confirmouPrivacidade,
    setConfirmouPrivacidade,
  ] = useState(false);

  const [
    erroPrivacidade,
    setErroPrivacidade,
  ] = useState(false);

  // ===================================================
  // CONTADORES
  // ===================================================

  const totalArquivos = relatos
    .flatMap((relato) => relato.arquivos)
    .length;

  const tamanhoTotal = relatos
    .flatMap((relato) => relato.arquivos)
    .reduce(
      (total, arquivo) => total + arquivo.size,
      0
    );

  // ===================================================
  // ABRIR E FECHAR MODAL
  // ===================================================

  function abrir() {
    if (envioEmAndamento.current) return;

    setRelatos([novoRelato()]);
    setErro("");
    setErroRelato(null);
    setErroPrivacidade(false);
    setSucesso(false);
    setProtocolo("");
    setCopiado(false);
    setConfirmouPrivacidade(false);

    if (
      dialogRef.current &&
      !dialogRef.current.open
    ) {
      dialogRef.current.showModal();
    }

    const conteudo =
      dialogRef.current?.querySelector(
        ".elora-feedback-conteudo"
      );

    if (conteudo) {
      conteudo.scrollTop = 0;
    }
  }

  function fechar() {
    if (envioEmAndamento.current) return;

    dialogRef.current?.close();

    // Liberar os arquivos e relatos da memória.

    setRelatos([novoRelato()]);
    setErro("");
    setErroRelato(null);
    setErroPrivacidade(false);
    setConfirmouPrivacidade(false);
    setSucesso(false);
    setProtocolo("");
    setCopiado(false);
  }

  // ===================================================
  // ROLAGEM AUTOMÁTICA ATÉ O ERRO
  // ===================================================

  function focarCampo(elemento) {
    if (!elemento) return;

    const movimentoReduzido = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    elemento.scrollIntoView({
      behavior: movimentoReduzido
        ? "instant"
        : "smooth",

      block: "center",
    });

    elemento.focus({
      preventScroll: true,
    });
  }

  function destacarErroRelato(
    relato,
    indice,
    campo,
    mensagem
  ) {
    setErroRelato({
      id: relato.id,
      campo,
      mensagem,
    });

    setErro(
      `Revise o relato ${indice + 1} antes de enviar.`
    );

    setErroPrivacidade(false);

    requestAnimationFrame(() => {
      const elemento =
        dialogRef.current?.querySelector(
          `[data-relato-id="${relato.id}"] [data-campo="${campo}"]`
        );

      focarCampo(elemento);
    });
  }

  // ===================================================
  // ATUALIZAR RELATOS
  // ===================================================

  function atualizarRelato(id, campo, valor) {
    setRelatos((atuais) =>
      atuais.map((relato) =>
        relato.id === id
          ? {
              ...relato,
              [campo]: valor,
            }
          : relato
      )
    );

    if (
      erroRelato?.id === id &&
      erroRelato?.campo === campo
    ) {
      setErroRelato(null);
      setErro("");
    }
  }

  function adicionarRelato() {
    if (envioEmAndamento.current) return;

    setRelatos((atuais) =>
      atuais.length >= MAX_RELATOS
        ? atuais
        : [...atuais, novoRelato()]
    );
  }

  function removerRelato(id) {
    if (envioEmAndamento.current) return;

    setRelatos((atuais) =>
      atuais.length <= 1
        ? atuais
        : atuais.filter(
            (relato) => relato.id !== id
          )
    );

    if (erroRelato?.id === id) {
      setErroRelato(null);
      setErro("");
    }
  }

  // ===================================================
  // ADICIONAR ARQUIVOS
  // ===================================================

  function adicionarArquivos(id, arquivos) {
    if (envioEmAndamento.current) return;

    setErro("");

    const novos = Array.from(
      arquivos || []
    );

    if (!novos.length) return;

    const relato = relatos.find(
      (item) => item.id === id
    );

    if (!relato) return;

    if (
      novos.some(
        (arquivo) =>
          !TIPOS_PERMITIDOS.includes(arquivo.type)
      )
    ) {
      setErro(
        "Utilize arquivos PNG, JPG, WEBP, PDF ou TXT."
      );

      return;
    }

    if (
      novos.some(
        (arquivo) => arquivo.size === 0
      )
    ) {
      setErro(
        "Não é possível anexar arquivos vazios."
      );

      return;
    }

    if (
      relato.arquivos.length + novos.length >
      MAX_ANEXOS
    ) {
      setErro(
        "Cada relato permite até 3 anexos."
      );

      return;
    }

    const tamanhoNovo = novos.reduce(
      (total, arquivo) =>
        total + arquivo.size,
      0
    );

    if (
      tamanhoTotal + tamanhoNovo >
      MAX_BYTES
    ) {
      setErro(
        "O conjunto de anexos deve ter até 5 MB."
      );

      return;
    }

    atualizarRelato(id, "arquivos", [
      ...relato.arquivos,
      ...novos,
    ]);
  }

  function removerArquivo(id, indice) {
    if (envioEmAndamento.current) return;

    setRelatos((atuais) =>
      atuais.map((relato) =>
        relato.id === id
          ? {
              ...relato,

              arquivos:
                relato.arquivos.filter(
                  (_, i) => i !== indice
                ),
            }
          : relato
      )
    );

    setErro("");
  }

  // ===================================================
  // VALIDAR RELATOS INDIVIDUALMENTE
  // ===================================================

  function validarRelatos() {
    for (
      let indice = 0;
      indice < relatos.length;
      indice++
    ) {
      const relato = relatos[indice];

      if (
        !["bug", "feedback"].includes(relato.tipo)
      ) {
        destacarErroRelato(
          relato,
          indice,
          "tipo",
          "Selecione se deseja relatar um bug ou enviar uma sugestão."
        );

        return false;
      }

      if (
        relato.titulo.trim().length < 3 ||
        relato.titulo.trim().length > 120
      ) {
        destacarErroRelato(
          relato,
          indice,
          "titulo",
          "O título deve conter entre 3 e 120 caracteres."
        );

        return false;
      }

      if (
        relato.descricao.trim().length < 10 ||
        relato.descricao.trim().length > 2000
      ) {
        destacarErroRelato(
          relato,
          indice,
          "descricao",
          "A descrição deve conter entre 10 e 2000 caracteres."
        );

        return false;
      }

      if (
        relato.arquivos.length > MAX_ANEXOS
      ) {
        destacarErroRelato(
          relato,
          indice,
          "arquivos",
          "Cada relato permite até 3 anexos."
        );

        return false;
      }
    }

    return true;
  }

  // ===================================================
  // COPIAR PROTOCOLO
  // ===================================================

  async function copiarProtocolo() {
    if (!protocolo) return;

    try {
      await navigator.clipboard.writeText(
        protocolo
      );

      setCopiado(true);
      setErro("");

    } catch {
      setCopiado(false);

      setErro(
        "Selecione o protocolo para copiá-lo manualmente."
      );
    }
  }

  // ===================================================
  // ENVIAR FEEDBACK
  // ===================================================

  async function enviarFeedback(evento) {
    evento.preventDefault();

    if (envioEmAndamento.current) return;

    setErro("");
    setErroRelato(null);
    setErroPrivacidade(false);

    // Validar quantidade de relatos.

    if (
      relatos.length < 1 ||
      relatos.length > MAX_RELATOS
    ) {
      setErro(
        "Quantidade de relatos inválida."
      );

      return;
    }

    // Validação individual com rolagem automática.

    if (!validarRelatos()) {
      return;
    }

    if (tamanhoTotal > MAX_BYTES) {
      setErro(
        "Os anexos ultrapassam o limite de 5 MB."
      );

      return;
    }

    // Confirmar ciência de privacidade.

    if (!confirmouPrivacidade) {
      setErroPrivacidade(true);

      setErro(
        "Confirme o aviso de privacidade antes de enviar."
      );

      requestAnimationFrame(() => {
        const elemento =
          dialogRef.current?.querySelector(
            "[data-campo='privacidade']"
          );

        focarCampo(elemento);
      });

      return;
    }

    // Verificar autenticação.

    const usuario = auth.currentUser;

    if (!usuario) {
      setErro(
        "Entre na sua conta antes de enviar o feedback."
      );

      return;
    }

    envioEmAndamento.current = true;

    setEnviando(true);

    try {
      // Atualizar a sessão do Firebase.

      await usuario.reload();

      if (
        auth.currentUser?.uid !== usuario.uid
      ) {
        throw new Error(
          "Sua sessão foi alterada. Entre novamente."
        );
      }

      if (!usuario.emailVerified) {
        throw new Error(
          "Confirme seu e-mail antes de enviar feedback."
        );
      }

      const token =
        await usuario.getIdToken(true);

      // Preparar os relatos e anexos.

      const dados = await Promise.all(
        relatos.map(async (relato) => ({
          tipo: relato.tipo,

          titulo: relato.titulo.trim(),

          descricao: relato.descricao.trim(),

          anexos: await Promise.all(
            relato.arquivos.map(
              async (arquivo) => ({
                nome: arquivo.name,

                mime: arquivo.type,

                conteudo:
                  await arquivoBase64(arquivo),
              })
            )
          ),
        }))
      );

      // Identificar somente a área do sistema.

      const area =
        window.location.pathname
          .split("/")[1] || "inicio";

      // Comunicar com o backend.

      const resposta = await fetch(
        "/api/feedback",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",

            Authorization: `Bearer ${token}`,
          },

          body: JSON.stringify({
            area,
            relatos: dados,
          }),

          signal: AbortSignal.timeout(60000),
        }
      );

      const resultado = await resposta
        .json()
        .catch(() => null);

      if (!resposta.ok) {
        throw new Error(
          resultado?.erro ||

          `Não foi possível enviar os relatos. Código: ${resposta.status}.`
        );
      }

      // Exigir confirmação do servidor.

      if (
        resultado?.sucesso !== true ||

        typeof resultado.protocolo !== "string" ||

        !resultado.protocolo.trim()
      ) {
        throw new Error(
          "O servidor não confirmou o envio. Verifique antes de tentar novamente."
        );
      }

      // Exibir confirmação e protocolo.

      setProtocolo(resultado.protocolo);

      setSucesso(true);

      setRelatos([novoRelato()]);

      setConfirmouPrivacidade(false);

      setErroRelato(null);

      setErroPrivacidade(false);

      requestAnimationFrame(() => {
        dialogRef.current
          ?.querySelector(
            ".elora-feedback-sucesso h2"
          )
          ?.focus();
      });

    } catch (falha) {
      if (
        falha.name === "TimeoutError" ||
        falha.name === "AbortError"
      ) {
        setErro(
          "O envio demorou mais que o esperado. Não foi possível confirmar o resultado. Evite reenviar imediatamente."
        );

      } else if (
        falha.code?.startsWith("auth/")
      ) {
        setErro(
          "Não foi possível validar sua sessão. Entre novamente na conta."
        );

      } else if (
        falha instanceof TypeError
      ) {
        setErro(
          "Não foi possível confirmar a comunicação com o servidor. Verifique sua conexão."
        );

      } else {
        setErro(
          falha.message ||
          "Não foi possível enviar o feedback."
        );
      }

    } finally {
      envioEmAndamento.current = false;

      setEnviando(false);
    }
  }

  // ===================================================
  // INTERFACE
  // ===================================================

  return (
    <>
      {/* BOTÃO PRINCIPAL */}

      <button
        type="button"
        className="elora-feedback-botao"
        onClick={abrir}
        aria-haspopup="dialog"
      >
        <Icone tipo="mensagem" />

        <span>
          Sugestões / Feedbacks do sistema
        </span>
      </button>

      {/* MODAL */}

      {createPortal(
        <dialog
          ref={dialogRef}
          className="elora-feedback-modal"
          aria-labelledby={tituloModalId}

          onCancel={(evento) => {
            evento.preventDefault();

            if (!envioEmAndamento.current) {
              fechar();
            }
          }}
        >
          {/* CABEÇALHO */}

          <header className="elora-feedback-cabecalho">

            <div className="elora-feedback-identidade">

              <div className="elora-feedback-brand">

                <img
                  src="/images/logo-elora.png"
                  alt=""
                  className="elora-feedback-logo"
                />

                <span className="elora-feedback-marca">
                  elora
                </span>

              </div>

              <span className="elora-feedback-versao">
                BETA 0.1
              </span>

            </div>

            <button
              type="button"
              className="elora-feedback-fechar"
              aria-label="Fechar formulário"
              onClick={fechar}
              disabled={enviando}
            >
              ×
            </button>

          </header>

          {/* TELA DE SUCESSO */}

          {sucesso ? (

            <div
              className="elora-feedback-sucesso"
              role="status"
            >

              <span>
                <Icone
                  tipo="sucesso"
                  tamanho={42}
                />
              </span>

              <h2
                id={tituloModalId}
                tabIndex={-1}
              >
                Obrigado pela contribuição!
              </h2>

              <p>
                Seus relatos foram encaminhados
                com sucesso.
              </p>

              <p>
                Sua participação ajuda a melhorar
                a experiência de todos no Elora.
              </p>

              <div className="elora-feedback-protocolo">

                <small>
                  PROTOCOLO DE ENVIO
                </small>

                <strong>
                  {protocolo}
                </strong>

                <button
                  type="button"
                  className="elora-feedback-copiar"
                  onClick={copiarProtocolo}
                >

                  <Icone
                    tipo="copiar"
                    tamanho={16}
                  />

                  {copiado
                    ? "Protocolo copiado!"
                    : "Copiar protocolo"}

                </button>

              </div>

              {erro && (
                <p
                  className="elora-feedback-erro"
                  role="alert"
                >
                  {erro}
                </p>
              )}

              <button
                type="button"
                className="elora-feedback-enviar"
                onClick={fechar}
              >
                Concluir
              </button>

            </div>

          ) : (

            <form
              onSubmit={enviarFeedback}
              aria-busy={enviando}
              noValidate
            >

              <div className="elora-feedback-conteudo">

                {/* APRESENTAÇÃO */}

                <h2 id={tituloModalId}>
                  Como podemos te ajudar?
                </h2>

                <p className="elora-feedback-introducao">
                  Encontrou algum problema ou tem
                  uma sugestão? Compartilhe sua
                  experiência com o Elora.
                </p>

                {/* PRIVACIDADE COMPACTA */}

                <div className="elora-feedback-privacidade">

                  <Icone
                    tipo="seguranca"
                    tamanho={22}
                  />

                  <div>

                    <strong>
                      Privacidade e segurança
                    </strong>

                    <p>
                      Seu nome, e-mail e tipo de conta
                      serão encaminhados à equipe por e-mail
                      junto aos relatos e anexos.
                      Utilize somente informações técnicas
                      e dados fictícios. Não envie senhas,
                      CPF ou dados clínicos reais.
                    </p>

                  </div>

                </div>

                {/* CONTADORES */}

                <div className="elora-feedback-resumo">

                  <span>
                    {relatos.length} de {MAX_RELATOS} relatos
                  </span>

                  <span>
                    {totalArquivos}{" "}

                    {totalArquivos === 1
                      ? "arquivo"
                      : "arquivos"}
                  </span>

                </div>

                {/* RELATOS */}

                {relatos.map((relato, indice) => {
                  const possuiErro =
                    erroRelato?.id === relato.id;

                  const preenchido =
                    ["bug", "feedback"].includes(relato.tipo) &&

                    relato.titulo.trim().length >= 3 &&
                    relato.titulo.trim().length <= 120 &&

                    relato.descricao.trim().length >= 10 &&
                    relato.descricao.trim().length <= 2000 &&

                    relato.arquivos.length <= MAX_ANEXOS;

                  const idErro =
                    `${tituloModalId}-erro-${relato.id}`;

                  function campoComErro(campo) {
                    return (
                      possuiErro &&
                      erroRelato.campo === campo
                    );
                  }

                  return (

                    <fieldset
                      key={relato.id}

                      data-relato-id={relato.id}

                      className={`elora-feedback-relato ${
                        possuiErro
                          ? "elora-feedback-relato-invalido"
                          : ""
                      }`}

                      disabled={enviando}
                    >

                      <legend>
                        Relato {indice + 1}
                      </legend>

                      {/* STATUS DO RELATO */}

                      <div className="elora-feedback-relato-topo">

                        {possuiErro ? (

                          <span className="elora-feedback-status-invalido">

                            <Icone
                              tipo="alerta"
                              tamanho={15}
                            />

                            Preenchimento incompleto

                          </span>

                        ) : preenchido ? (

                          <span className="elora-feedback-status-completo">

                            <Icone
                              tipo="sucesso"
                              tamanho={15}
                            />

                            Preenchido

                          </span>

                        ) : (

                          <span className="elora-feedback-status-pendente">
                            Aguardando preenchimento
                          </span>

                        )}

                        {relatos.length > 1 && (

                          <button
                            type="button"
                            className="elora-feedback-remover"

                            onClick={() =>
                              removerRelato(relato.id)
                            }
                          >
                            Remover relato
                          </button>

                        )}

                      </div>

                      {/* TIPOS DE RELATO */}

                      <div
                        className="elora-feedback-tipos"
                        role="group"
                        aria-label="Tipo de relato"
                        aria-describedby={
                          campoComErro("tipo")
                            ? idErro
                            : undefined
                        }
                      >

                        <button
                          type="button"
                          data-campo="tipo"

                          aria-pressed={
                            relato.tipo === "bug"
                          }

                          className={
                            "elora-feedback-tipo tipo-bug " +

                            (
                              relato.tipo === "bug"
                                ? "selecionado"
                                : ""
                            )
                          }

                          onClick={() =>
                            atualizarRelato(
                              relato.id,
                              "tipo",
                              "bug"
                            )
                          }
                        >

                          <Icone
                            tipo="bug"
                            tamanho={30}
                          />

                          <strong>
                            Relatar um bug
                          </strong>

                          <small>
                            Algo não funcionou como deveria.
                          </small>

                        </button>

                        <button
                          type="button"

                          aria-pressed={
                            relato.tipo === "feedback"
                          }

                          className={
                            "elora-feedback-tipo tipo-sugestao " +

                            (
                              relato.tipo === "feedback"
                                ? "selecionado"
                                : ""
                            )
                          }

                          onClick={() =>
                            atualizarRelato(
                              relato.id,
                              "tipo",
                              "feedback"
                            )
                          }
                        >

                          <Icone
                            tipo="feedback"
                            tamanho={30}
                          />

                          <strong>
                            Enviar um feedback
                          </strong>

                          <small>
                            Sugestões, ideias e melhorias.
                          </small>

                        </button>

                      </div>

                      {/* CAMPOS */}

                      {relato.tipo && (

                        <div className="elora-feedback-campos">

                          <label>

                            Título do relato *

                            <input
                              type="text"
                              data-campo="titulo"

                              value={relato.titulo}

                              minLength={3}
                              maxLength={120}

                              required

                              aria-invalid={
                                campoComErro("titulo")
                              }

                              aria-describedby={
                                campoComErro("titulo")
                                  ? idErro
                                  : undefined
                              }

                              placeholder={
                                relato.tipo === "bug"
                                  ? "Ex.: Erro ao realizar login"
                                  : "Ex.: Melhorar a agenda"
                              }

                              onChange={(evento) =>
                                atualizarRelato(
                                  relato.id,
                                  "titulo",
                                  evento.target.value
                                )
                              }
                            />

                          </label>

                          <label>

                            {relato.tipo === "bug"
                              ? "Descreva o problema *"
                              : "Descreva sua sugestão *"}

                            <textarea
                              data-campo="descricao"

                              value={relato.descricao}

                              minLength={10}
                              maxLength={2000}

                              required

                              aria-invalid={
                                campoComErro("descricao")
                              }

                              aria-describedby={
                                campoComErro("descricao")
                                  ? idErro
                                  : undefined
                              }

                              placeholder={
                                relato.tipo === "bug"
                                  ? "O que aconteceu? Como podemos reproduzir o problema?"
                                  : "Conte-nos o que poderia melhorar..."
                              }

                              onChange={(evento) =>
                                atualizarRelato(
                                  relato.id,
                                  "descricao",
                                  evento.target.value
                                )
                              }
                            />

                          </label>

                          <span className="elora-feedback-contador">

                            {relato.descricao.length}/2000

                          </span>

                          {/* UPLOAD */}

                          <label className="elora-feedback-upload">

                            <Icone
                              tipo="upload"
                              tamanho={28}
                            />

                            <strong>
                              Anexar arquivo ou foto
                            </strong>

                            <small>
                              PNG, JPG, WEBP, PDF ou TXT
                            </small>

                            <small>
                              {relato.arquivos.length}/3 anexos
                              neste relato
                            </small>

                            <input
                              type="file"
                              data-campo="arquivos"
                              multiple

                              accept=".png,.jpg,.jpeg,.webp,.pdf,.txt"

                              disabled={
                                enviando ||
                                relato.arquivos.length >= MAX_ANEXOS
                              }

                              onChange={(evento) => {
                                adicionarArquivos(
                                  relato.id,
                                  evento.target.files
                                );

                                evento.target.value = "";
                              }}
                            />

                          </label>

                          {/* ARQUIVOS */}

                          {relato.arquivos.map(
                            (arquivo, i) => (

                              <div
                                className="elora-feedback-arquivo"
                                key={`${arquivo.name}-${i}`}
                              >

                                <Icone
                                  tipo="arquivo"
                                  tamanho={20}
                                />

                                <div className="elora-feedback-arquivo-info">

                                  <span>
                                    {arquivo.name}
                                  </span>

                                  <small>
                                    {formatarTamanho(
                                      arquivo.size
                                    )}
                                  </small>

                                </div>

                                <button
                                  type="button"

                                  aria-label={`Remover ${arquivo.name}`}

                                  onClick={() =>
                                    removerArquivo(
                                      relato.id,
                                      i
                                    )
                                  }
                                >
                                  ×
                                </button>

                              </div>

                            )
                          )}

                        </div>

                      )}

                      {/* ERRO INDIVIDUAL */}

                      {possuiErro && (

                        <div
                          id={idErro}
                          className="elora-feedback-erro-individual"
                          role="alert"
                        >

                          <Icone
                            tipo="alerta"
                            tamanho={18}
                          />

                          <span>
                            {erroRelato.mensagem}
                          </span>

                        </div>

                      )}

                    </fieldset>

                  );
                })}

                {/* ADICIONAR RELATO */}

                {relatos.length < MAX_RELATOS && (

                  <button
                    type="button"
                    className="elora-feedback-adicionar"
                    onClick={adicionarRelato}
                    disabled={enviando}
                  >

                    <span>+</span>

                    Adicionar outro relato

                  </button>

                )}

                {/* LIMITE DE ARQUIVOS */}

                <div className="elora-feedback-limite">

                  <span>

                    Tamanho total dos anexos:

                    <strong>
                      {" "}
                      {formatarTamanho(tamanhoTotal)}
                      {" "}/ 5 MB
                    </strong>

                  </span>

                  <progress
                    max={MAX_BYTES}
                    value={tamanhoTotal}
                    aria-label="Espaço utilizado pelos anexos"
                  />

                </div>

                {/* CONFIRMAÇÃO DE PRIVACIDADE */}

                <label
                  className={`elora-feedback-confirmacao ${
                    erroPrivacidade
                      ? "elora-feedback-confirmacao-invalida"
                      : ""
                  }`}
                >

                  <input
                    type="checkbox"
                    data-campo="privacidade"

                    checked={confirmouPrivacidade}

                    disabled={enviando}

                    aria-invalid={erroPrivacidade}

                    onChange={(evento) => {
                      setConfirmouPrivacidade(
                        evento.target.checked
                      );

                      if (erroPrivacidade) {
                        setErroPrivacidade(false);
                        setErro("");
                      }
                    }}
                  />

                  <span>
                    Estou ciente do encaminhamento
                    da minha identificação, relatos
                    e anexos à equipe do Elora por e-mail
                    e confirmo que não incluí dados clínicos
                    reais ou informações confidenciais.
                  </span>

                </label>

                {/* ERRO GERAL */}

                {erro && (

                  <p
                    className="elora-feedback-erro"
                    role="alert"
                  >
                    {erro}
                  </p>

                )}

              </div>

              {/* RODAPÉ FIXO */}

              <div className="elora-feedback-acoes">

                <button
                  type="button"
                  className="elora-feedback-cancelar"
                  onClick={fechar}
                  disabled={enviando}
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  className="elora-feedback-enviar"
                  disabled={enviando}
                >

                  {enviando ? (

                    <span
                      className="elora-feedback-spinner"
                      aria-hidden="true"
                    />

                  ) : (

                    <Icone tipo="enviar" />

                  )}

                  {enviando
                    ? "Enviando feedback..."
                    : `Enviar ${
                        relatos.length > 1
                          ? "relatos"
                          : "relato"
                      }`
                  }

                </button>

              </div>

            </form>

          )}

        </dialog>,

        document.body

      )}

    </>
  );
}