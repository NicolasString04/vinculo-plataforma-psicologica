/**
 * ELORA — AVALIAÇÃO PÓS-ATENDIMENTO
 * Autor: Nicolas Stringari da Silva
 * BETA 0.1
 */

import {
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  CRITERIOS_PACIENTE,
  MAX_COMENTARIO,
  MAX_OBSERVACOES,
  consultarAvaliacaoAtendimento,
  avaliarComoPaciente,
  avaliarComoPsicologo,
  mensagemErroAvaliacao,
} from "../services/avaliacoesFirebase";

import "./AvaliacaoAtendimento.css";

// =====================================================
// OPÇÕES DOS FORMULÁRIOS
// =====================================================

const COMPARECIMENTO = [
  ["presente", "Compareceu no horário"],
  ["atraso", "Compareceu com atraso"],
  ["ausente", "Não compareceu"],
];

const RESULTADO_SESSAO = [
  ["normal", "Realizado normalmente"],
  ["parcial", "Realizado parcialmente"],
  ["problema_tecnico", "Interrompido por problemas técnicos"],
  ["outro", "Não realizado por outro motivo"],
];

const CONTINUIDADE = [
  ["acompanhamento", "Acompanhamento acordado com o paciente"],
  ["pontual", "Atendimento pontual"],
  ["encaminhamento", "Encaminhamento para outro profissional ou serviço"],
  ["encerramento", "Encerramento do acompanhamento"],
  ["indefinida", "A definir"],
];

const RETORNO = [
  ["7_dias", "Retorno sugerido em 7 dias"],
  ["15_dias", "Retorno sugerido em 15 dias"],
  ["30_dias", "Retorno sugerido em 30 dias"],
  ["personalizado", "Outro período"],
  ["indefinido", "Sem retorno definido"],
];

const ROTULOS_NOTAS = [
  "",
  "Muito insatisfeito",
  "Insatisfeito",
  "Regular",
  "Satisfeito",
  "Muito satisfeito",
];

// =====================================================
// ÍCONES
// =====================================================

function Icone({ nome, tamanho = 22 }) {
  const desenhos = {
    estrela: (
      <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.9L12 17.8l-6.2 3.3L7 14.2 2 9.3l6.9-1Z" />
    ),

    fechar: (
      <path d="m6 6 12 12M18 6 6 18" />
    ),

    cadeado: (
      <>
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
      </>
    ),

    check: (
      <path d="m5 12 5 5L20 7" />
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
      {desenhos[nome]}
    </svg>
  );
}

// =====================================================
// FOTO DO PARTICIPANTE
// =====================================================

function FotoParticipante({ nome, fotoURL }) {
  const [fotoComErro, setFotoComErro] =
    useState(null);

  const iniciais =
    String(nome || "Elora")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((parte) => parte[0] || "")
      .join("")
      .toUpperCase() || "EL";

  const fotoValida =
    typeof fotoURL === "string" &&
    fotoURL !== fotoComErro &&
    (
      fotoURL.startsWith("https://") ||
      (
        fotoURL.startsWith("/") &&
        !fotoURL.startsWith("//")
      )
    );

  return (
    <div className="av-avatar">
      {fotoValida ? (
        <img
          src={fotoURL}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFotoComErro(fotoURL)}
        />
      ) : (
        <span>{iniciais}</span>
      )}
    </div>
  );
}

// =====================================================
// ESTRELAS — EXCLUSIVO DO PACIENTE
// =====================================================

function Estrelas({
  titulo,
  valor = 0,
  onChange,
  principal = false,
  obrigatorio = false,
  desabilitado = false,
}) {
  const id = useId();

  const [hover, setHover] = useState(0);

  const notaExibida = hover || valor || 0;

  return (
    <fieldset
      className={`av-estrelas-campo ${
        principal ? "av-estrelas-principal" : ""
      }`}
      disabled={desabilitado}
    >
      <legend className="av-estrelas-titulo">
        {titulo}

        {obrigatorio && (
          <span className="av-obrigatorio"> *</span>
        )}
      </legend>

      <div
        className="av-estrelas"
        onMouseLeave={() => setHover(0)}
      >
        {[1, 2, 3, 4, 5].map((nota) => (
          <label
            key={nota}
            className={`av-estrela ${
              notaExibida >= nota
                ? "av-estrela-ativa"
                : ""
            }`}
            onMouseEnter={() => {
              if (!desabilitado) {
                setHover(nota);
              }
            }}
            title={`${nota} de 5 — ${ROTULOS_NOTAS[nota]}`}
          >
            <input
              type="radio"
              name={id}
              value={nota}
              required={obrigatorio}
              checked={valor === nota}
              onChange={() => onChange(nota)}
              aria-label={`${nota} de 5 estrelas — ${ROTULOS_NOTAS[nota]}`}
            />

            <Icone
              nome="estrela"
              tamanho={principal ? 40 : 25}
            />
          </label>
        ))}
      </div>

      {principal && (
        <span className="av-nota-legenda">
          {ROTULOS_NOTAS[notaExibida] ||
            "Selecione sua avaliação"}
        </span>
      )}

      {!obrigatorio && valor > 0 && (
        <button
          type="button"
          className="av-limpar-nota"
          onClick={() => onChange(0)}
        >
          Limpar
        </button>
      )}
    </fieldset>
  );
}

// =====================================================
// GRUPO DE OPÇÕES — FORMULÁRIO PROFISSIONAL
// =====================================================

function GrupoOpcoes({
  numero,
  titulo,
  valor,
  onChange,
  opcoes,
  desabilitado = false,
}) {
  const id = useId();

  return (
    <fieldset
      className="av-grupo-opcoes"
      disabled={desabilitado}
    >
      <legend className="av-pergunta">
        {numero}. {titulo}
      </legend>

      <div className="av-lista-opcoes">
        {opcoes.map(([codigo, rotulo]) => (
          <label
            key={codigo}
            className={`av-opcao ${
              valor === codigo
                ? "av-opcao-selecionada"
                : ""
            }`}
          >
            <input
              type="radio"
              name={id}
              value={codigo}
              checked={valor === codigo}
              required={!desabilitado}
              onChange={() => onChange(codigo)}
            />

            <span className="av-radio-visual" />

            <span className="av-opcao-texto">
              {rotulo}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// =====================================================
// COMPONENTE PÚBLICO
// =====================================================

export default function AvaliacaoAtendimento(props) {
  if (
    !props.atendimento?.id ||
    !["paciente", "psicologo"].includes(props.perfil)
  ) {
    return null;
  }

  return (
    <AvaliacaoConteudo
      key={`${props.atendimento.id}-${props.perfil}`}
      {...props}
    />
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

function AvaliacaoConteudo({
  perfil,
  atendimento,
  onFechar,
  onConcluido,
}) {
  const profissional = perfil === "psicologo";

  const nome = profissional

    ? atendimento.pacienteNome ||
      "Paciente da Elora"

    : atendimento.psicologoNome ||
      atendimento.psicologo ||
      "Profissional da Elora";

  const fotoURL = profissional

    ? atendimento.pacienteFotoURL

    : atendimento.psicologoFotoURL ||
      atendimento.fotoURL;

  // ===================================================
  // ESTADOS
  // ===================================================

  // Avaliação do paciente.

  const [notaGeral, setNotaGeral] = useState(0);
  const [criterios, setCriterios] = useState({});
  const [comentario, setComentario] = useState("");

  // Registro profissional.

  const [comparecimento, setComparecimento] =
    useState("");

  const [resultadoSessao, setResultadoSessao] =
    useState("");

  const [continuidade, setContinuidade] =
    useState("");

  const [retorno, setRetorno] =
    useState("");

  const [dataRetorno, setDataRetorno] =
    useState("");

  const [observacoes, setObservacoes] =
    useState("");

  // Controle de carregamento.

  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [avaliado, setAvaliado] = useState(false);
  const [enviadoAgora, setEnviadoAgora] = useState(false);

  const [erroConsulta, setErroConsulta] = useState("");
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);

  const salvandoRef = useRef(false);
  const montadoRef = useRef(true);
  const modalRef = useRef(null);

  // ===================================================
  // CONTROLE DE MONTAGEM
  // ===================================================

  useEffect(() => {
    montadoRef.current = true;

    const focoAnterior = document.activeElement;

    modalRef.current?.focus();

    return () => {
      montadoRef.current = false;

      if (focoAnterior?.isConnected) {
        focoAnterior.focus?.();
      }
    };
  }, []);

  // ===================================================
  // CONSULTAR AVALIAÇÃO EXISTENTE
  // ===================================================

  useEffect(() => {
    let ativo = true;

    setCarregando(true);
    setErroConsulta("");

    async function consultar() {
      try {
        const avaliacao =
          await consultarAvaliacaoAtendimento(
            atendimento.id,
            perfil
          );

        if (!ativo) return;

        setAvaliado(Boolean(avaliacao));

      } catch (falha) {
        if (!ativo) return;

        setErroConsulta(
          mensagemErroAvaliacao(falha)
        );

      } finally {
        if (ativo) {
          setCarregando(false);
        }
      }
    }

    void consultar();

    return () => {
      ativo = false;
    };
  }, [
    atendimento.id,
    perfil,
    tentativa,
  ]);

  // ===================================================
  // ACESSIBILIDADE E TECLADO
  // ===================================================

  useEffect(() => {
    function controlarTeclado(evento) {
      if (evento.key === "Escape") {
        evento.preventDefault();

        if (!salvandoRef.current) {
          if (avaliado) {
            onConcluido?.({
              agendamentoId: atendimento.id,
              perfil,
            });
          }

          onFechar?.();
        }

        return;
      }

      if (evento.key !== "Tab") return;

      const modal = modalRef.current;

      if (!modal) return;

      const elementos = Array.from(
        modal.querySelectorAll(
          "button:not([disabled]), " +
          "input:not(:disabled), " +
          "textarea:not([disabled])"
        )
      ).filter((elemento) => {
        if (!elemento.getClientRects().length) {
          return false;
        }

        if (elemento.type !== "radio") {
          return true;
        }

        const grupo = Array.from(
          modal.querySelectorAll(
            'input[type="radio"]:not(:disabled)'
          )
        ).filter(
          (radio) => radio.name === elemento.name
        );

        const selecionado =
          grupo.find((radio) => radio.checked);

        return elemento === (
          selecionado || grupo[0]
        );
      });

      if (!elementos.length) return;

      const primeiro = elementos[0];
      const ultimo = elementos[elementos.length - 1];

      const foco = document.activeElement;

      if (
        !modal.contains(foco) ||
        (
          evento.shiftKey &&
          (foco === primeiro || foco === modal)
        )
      ) {
        evento.preventDefault();

        (
          evento.shiftKey ? ultimo : primeiro
        ).focus();

      } else if (
        !evento.shiftKey &&
        foco === ultimo
      ) {
        evento.preventDefault();

        primeiro.focus();
      }
    }

    document.addEventListener(
      "keydown",
      controlarTeclado
    );

    return () => {
      document.removeEventListener(
        "keydown",
        controlarTeclado
      );
    };
  }, [
    onFechar,
    onConcluido,
    avaliado,
    atendimento.id,
    perfil,
  ]);

  // ===================================================
  // ATUALIZAR COMPARECIMENTO
  // ===================================================

  function atualizarComparecimento(valor) {
    setComparecimento(valor);

    if (valor === "ausente") {
      setResultadoSessao(
        "nao_realizado_ausencia"
      );

    } else if (
      resultadoSessao === "nao_realizado_ausencia"
    ) {
      setResultadoSessao("");
    }

    setErro("");
  }

  // ===================================================
  // ATUALIZAR CRITÉRIOS DO PACIENTE
  // ===================================================

  function atualizarCriterio(id, valor) {
    setCriterios((atuais) => ({
      ...atuais,
      [id]: valor,
    }));

    setErro("");
  }

  // ===================================================
  // VALIDAR FORMULÁRIO
  // ===================================================

  const formularioValido = profissional

    ? Boolean(
        comparecimento &&
        resultadoSessao &&
        continuidade &&
        retorno &&
        (
          retorno !== "personalizado" ||
          (
            dataRetorno &&
            dataRetorno > atendimento.data
          )
        )
      )

    : notaGeral > 0;

  // ===================================================
  // FECHAR
  // ===================================================

  function fechar() {
    if (salvandoRef.current) return;

    if (avaliado) {
      onConcluido?.({
        agendamentoId: atendimento.id,
        perfil,
      });
    }

    onFechar?.();
  }

  // ===================================================
  // ENVIAR AVALIAÇÃO
  // ===================================================

  async function enviar(evento) {
    evento.preventDefault();

    if (
      salvandoRef.current ||
      carregando ||
      avaliado ||
      erroConsulta
    ) {
      return;
    }

    if (!formularioValido) {
      setErro(
        "Preencha os campos obrigatórios."
      );

      return;
    }

    salvandoRef.current = true;

    setSalvando(true);
    setErro("");

    try {
      const resultado = profissional

        ? await avaliarComoPsicologo(
            atendimento.id,

            {
              comparecimento,
              resultadoSessao,
              continuidade,

              retorno: {
                tipo: retorno,
                data: dataRetorno,
              },

              observacoes,
            }
          )

        : await avaliarComoPaciente(
            atendimento.id,

            {
              notaGeral,
              criterios,
              comentario,
            }
          );

      if (resultado?.sucesso !== true) {
        throw new Error(
          "O servidor não confirmou o envio."
        );
      }

      if (!montadoRef.current) return;

      setAvaliado(true);
      setEnviadoAgora(true);

    } catch (falha) {
      if (!montadoRef.current) return;

      if (
        falha.code === "elora/avaliacao-existente"
      ) {
        setAvaliado(true);

      } else {
        setErro(
          mensagemErroAvaliacao(falha)
        );
      }

    } finally {
      salvandoRef.current = false;

      if (montadoRef.current) {
        setSalvando(false);
      }
    }
  }

  // ===================================================
  // INTERFACE
  // ===================================================

  return (
    <div className="av-overlay">
      <section
        ref={modalRef}
        tabIndex={-1}
        className={`av-modal ${
          profissional
            ? "av-profissional"
            : "av-paciente"
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={
          profissional
            ? "Registro pós-atendimento"
            : "Avaliação do atendimento"
        }
      >
        {/* CABEÇALHO */}

        <header className="av-cabecalho">
          <div className="av-marca">
            <img
              src="/images/logo-elora.png"
              alt=""
            />

            <span>elora</span>
          </div>

          <button
            type="button"
            className="av-fechar"
            aria-label="Fechar avaliação"
            onClick={fechar}
            disabled={salvando}
          >
            <Icone nome="fechar" />
          </button>
        </header>

        {/* CARREGAMENTO */}

        {carregando ? (
          <div
            className="av-estado"
            role="status"
          >
            <span className="av-spinner" />

            Verificando seu registro...
          </div>

        ) : erroConsulta ? (

          /* ERRO DE CONSULTA */

          <div className="av-estado">
            <h2>
              Avaliação indisponível
            </h2>

            <p role="alert">
              {erroConsulta}
            </p>

            <button
              type="button"
              className="av-enviar"
              onClick={() =>
                setTentativa((valor) => valor + 1)
              }
            >
              Tentar novamente
            </button>
          </div>

        ) : avaliado ? (

          /* CONFIRMAÇÃO */

          <div className="av-sucesso">
            <span className="av-sucesso-icone">
              <Icone
                nome="check"
                tamanho={42}
              />
            </span>

            <h2>
              {enviadoAgora

                ? profissional
                  ? "Registro concluído!"
                  : "Obrigado pela avaliação!"

                : profissional
                  ? "Atendimento já registrado"
                  : "Atendimento já avaliado"}
            </h2>

            <p>
              {enviadoAgora

                ? "Suas informações foram registradas com sucesso."

                : "Já existe um registro seu vinculado a este atendimento."}
            </p>

            <button
              type="button"
              className="av-enviar"
              onClick={fechar}
            >
              Concluir
            </button>
          </div>

        ) : (

          /* FORMULÁRIO PRINCIPAL */

          <form
            className="av-formulario"
            onSubmit={enviar}
          >
            <div className="av-corpo">

              {/* INTRODUÇÃO */}

              <div className="av-introducao">
                <span className="av-sobretitulo">
                  {profissional

                    ? "ELORA · ÁREA PROFISSIONAL"

                    : "SUA EXPERIÊNCIA NA ELORA"}
                </span>

                <h2>
                  {profissional

                    ? "Registro pós-atendimento"

                    : "Como foi seu atendimento?"}
                </h2>

                <p>
                  {profissional

                    ? "Registre como ocorreu a sessão e os próximos passos."

                    : "Sua opinião nos ajuda a melhorar a experiência na Elora."}
                </p>
              </div>

              {/* IDENTIFICAÇÃO */}

              <div className="av-participante">
                <FotoParticipante
                  nome={nome}
                  fotoURL={fotoURL}
                />

                <div>
                  <small>
                    {profissional
                      ? "Paciente"
                      : "Profissional"}
                  </small>

                  <strong>{nome}</strong>

                  <span>
                    Atendimento{" "}

                    {atendimento.modalidade === "presencial"
                      ? "presencial"
                      : "online"}

                    {" · "}

                    {atendimento.duracao || 50}

                    {" minutos previstos"}
                  </span>
                </div>
              </div>

              {/* =======================================
                  FORMULÁRIO DO PSICÓLOGO
                  SEM AVALIAÇÃO POR ESTRELAS
              ======================================= */}

              {profissional ? (
                <>
                  {/* 1. COMPARECIMENTO */}

                  <section className="av-secao">
                    <GrupoOpcoes
                      numero={1}
                      titulo="Comparecimento do paciente"
                      valor={comparecimento}
                      onChange={atualizarComparecimento}
                      opcoes={COMPARECIMENTO}
                      desabilitado={salvando}
                    />
                  </section>

                  {/* 2. RESULTADO DA SESSÃO */}

                  <section className="av-secao">
                    <GrupoOpcoes
                      numero={2}
                      titulo="Como ocorreu o atendimento?"
                      valor={resultadoSessao}
                      onChange={setResultadoSessao}
                      opcoes={
                        comparecimento === "ausente"

                          ? [
                              [
                                "nao_realizado_ausencia",
                                "Não realizado por ausência do paciente",
                              ],
                            ]

                          : RESULTADO_SESSAO
                      }
                      desabilitado={
                        salvando ||
                        !comparecimento ||
                        comparecimento === "ausente"
                      }
                    />

                    {comparecimento === "ausente" && (
                      <p className="av-informacao">
                        Resultado preenchido automaticamente
                        devido à ausência do paciente.
                      </p>
                    )}
                  </section>

                  {/* 3. CONTINUIDADE */}

                  <section className="av-secao">
                    <GrupoOpcoes
                      numero={3}
                      titulo="Continuidade do acompanhamento"
                      valor={continuidade}
                      onChange={setContinuidade}
                      opcoes={CONTINUIDADE}
                      desabilitado={salvando}
                    />
                  </section>

                  {/* 4. RETORNO */}

                  <section className="av-secao">
                    <GrupoOpcoes
                      numero={4}
                      titulo="Próximo atendimento"
                      valor={retorno}
                      onChange={setRetorno}
                      opcoes={RETORNO}
                      desabilitado={salvando}
                    />

                    {retorno === "personalizado" && (
                      <label className="av-campo">
                        <span>Data sugerida *</span>

                        <input
                          type="date"
                          value={dataRetorno}
                          required
                          disabled={salvando}
                          onChange={(evento) =>
                            setDataRetorno(evento.target.value)
                          }
                        />

                        <small className="av-auxiliar">
                          A sugestão não cria um agendamento
                          automaticamente.
                        </small>
                      </label>
                    )}
                  </section>

                  {/* 5. OBSERVAÇÕES */}

                  <section className="av-secao">
                    <label className="av-campo">
                      <span className="av-pergunta">
                        5. Observações profissionais (opcional)
                      </span>

                      <textarea
                        rows={4}
                        value={observacoes}
                        maxLength={MAX_OBSERVACOES}
                        disabled={salvando}
                        placeholder="Registre observações administrativas sobre a sessão e os próximos passos..."
                        onChange={(evento) =>
                          setObservacoes(evento.target.value)
                        }
                      />

                      <small className="av-contador">
                        {observacoes.length}
                        {" / "}
                        {MAX_OBSERVACOES}
                      </small>
                    </label>
                  </section>
                </>

              ) : (

                /* =====================================
                   FORMULÁRIO DO PACIENTE
                   AVALIAÇÃO POR ESTRELAS
                ===================================== */

                <>
                  <section className="av-secao">
                    <Estrelas
                      titulo="Experiência geral"
                      principal
                      obrigatorio
                      valor={notaGeral}
                      onChange={setNotaGeral}
                      desabilitado={salvando}
                    />

                    <div className="av-criterios">
                      {CRITERIOS_PACIENTE.map(
                        ({ id, nome }) => (
                          <Estrelas
                            key={id}
                            titulo={nome}
                            valor={criterios[id] || 0}
                            onChange={(valor) =>
                              atualizarCriterio(id, valor)
                            }
                            desabilitado={salvando}
                          />
                        )
                      )}
                    </div>
                  </section>

                  <section className="av-secao">
                    <label className="av-campo">
                      <span>
                        Deixe um comentário (opcional)
                      </span>

                      <textarea
                        rows={4}
                        value={comentario}
                        maxLength={MAX_COMENTARIO}
                        disabled={salvando}
                        placeholder="Conte como foi sua experiência, sem compartilhar informações clínicas."
                        onChange={(evento) =>
                          setComentario(evento.target.value)
                        }
                      />

                      <small className="av-contador">
                        {comentario.length}
                        {" / "}
                        {MAX_COMENTARIO}
                      </small>
                    </label>
                  </section>
                </>
              )}

              {/* PRIVACIDADE */}

              <div className="av-privacidade">
                <Icone
                  nome="cadeado"
                  tamanho={17}
                />

                <span>
                  {profissional

                    ? "Registro de acesso restrito, vinculado ao atendimento. Informações clínicas devem permanecer no prontuário."

                    : "Sua avaliação não será publicada durante a versão BETA."}
                </span>
              </div>

              {erro && (
                <p
                  className="av-erro"
                  role="alert"
                >
                  {erro}
                </p>
              )}
            </div>

            {/* RODAPÉ */}

            <footer className="av-rodape">
              <button
                type="button"
                className="av-depois"
                disabled={salvando}
                onClick={fechar}
              >
                {profissional
                  ? "Preencher depois"
                  : "Agora não"}
              </button>

              <button
                type="submit"
                className="av-enviar"
                disabled={
                  salvando ||
                  !formularioValido
                }
              >
                {salvando

                  ? "Salvando..."

                  : profissional

                    ? "Concluir registro"

                    : "Enviar avaliação"}
              </button>
            </footer>
          </form>
        )}
      </section>
    </div>
  );
}