import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useDitado } from "../../hooks/useDitado";
import { imprimirRelatorio } from "../../utils/imprimirRelatorio";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";

import { auth, db } from "../../firebase";

import {
  buscarPacientesVinculados,
} from "../../services/acessosPacientesBeta";

import Paginacao, {
  usePaginacao,
} from "../../components/Paginacao";

import "./RelatoriosPsicologo.css";

// ======================================================
// ELORA — RELATÓRIOS DO PSICÓLOGO
// BETA 0.1
// ======================================================

const MAX_ANOTACOES = 10000;

function normalizar(valor = "") {
  return String(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function exibirData(valor) {
  if (!valor) return "—";

  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [ano, mes, dia] = valor.split("-");
    return `${dia}/${mes}/${ano}`;
  }

  return valor;
}

function lerDataAgendamento(agendamento) {
  if (!agendamento) return null;

  if (agendamento.data && agendamento.hora) {
    return {
      data: agendamento.data,
      hora: agendamento.hora,
    };
  }

  const valor =
    agendamento.inicioEm ||
    agendamento.inicio ||
    agendamento.dataAtendimento ||
    agendamento.data;

  if (valor?.toDate) {
    const partes = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(valor.toDate());

    const campos = Object.fromEntries(
      partes.map((parte) => [
        parte.type,
        parte.value,
      ])
    );

    return {
      data: `${campos.year}-${campos.month}-${campos.day}`,
      hora: `${campos.hour}:${campos.minute}`,
    };
  }

  if (typeof valor === "string") {
    return {
      data: valor.slice(0, 10),
      hora:
        agendamento.hora ||
        agendamento.horario ||
        valor.slice(11, 16),
    };
  }

  return null;
}

function ordenarRelatorios(lista) {
  return [...lista].sort((a, b) => {
    const dataA =
      a.atualizadoEm?.toMillis?.() ||
      a.criadoEm?.toMillis?.() ||
      0;

    const dataB =
      b.atualizadoEm?.toMillis?.() ||
      b.criadoEm?.toMillis?.() ||
      0;

    return dataB - dataA;
  });
}

function exibirStatus(status) {
  switch (status) {
    case "finalizado":
      return "Finalizado";
    case "rascunho":
      return "Rascunho";
    case "concluido":
      return "Concluído";
    case "confirmado":
      return "Confirmado";
    default:
      return status || "—";
  }
}

function rascunhoDaSala(relatorio) {
  return (
    typeof relatorio?.id === "string" &&
    relatorio.id.startsWith("sala_")
  );
}

function mesmaVersao(atual, original) {
  const a = atual.atualizadoEm;
  const b = original.atualizadoEm;

  const timestampsIguais =
    !a && !b
      ? true
      : Boolean(a && b && a.isEqual?.(b));

  return (
    timestampsIguais &&
    atual.status === original.status &&
    atual.anotacoes === original.anotacoes &&
    atual.atendimentoUid === original.atendimentoUid &&
    atual.dataAtendimento === original.dataAtendimento &&
    atual.horaAtendimento === original.horaAtendimento
  );
}

function mensagemErroRelatorio(erro) {
  switch (erro?.code) {
    case "permission-denied":
      return "O Firestore não autorizou esta operação.";

    case "unavailable":
      return "Servidor indisponível. Confira sua conexão.";

    default:
      return (
        erro?.message ||
        "Não foi possível concluir a operação."
      );
  }
}

// ======================================================
// ÍCONES
// ======================================================

function Icone({ nome, tamanho = 20 }) {
  const desenhos = {
    arquivo: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6M8 13h8M8 17h8" />
      </>
    ),

    calendario: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),

    relogio: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),

    caneta: (
      <>
        <path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z" />
        <path d="M12 20h8" />
      </>
    ),

    profissional: (
      <>
        <circle cx="12" cy="7" r="4" />
        <path d="M4 21v-3a8 8 0 0 1 16 0v3" />
      </>
    ),

    cadeado: (
      <>
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
      </>
    ),

    check: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),

    fechar: (
      <path d="m6 6 12 12M18 6 6 18" />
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

// ======================================================
// FOTO DO PACIENTE
// ======================================================

function MiniFoto({ pessoa, tamanho = 40 }) {
  const [fotoComErro, setFotoComErro] =
    useState(null);

  const iniciais =
    String(pessoa?.nome || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((parte) => parte[0] || "")
      .join("")
      .toUpperCase() || "?";

  const fotoURL = pessoa?.fotoURL;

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

  if (fotoValida) {
    return (
      <img
        className="rp-foto"
        src={fotoURL}
        alt=""
        width={tamanho}
        height={tamanho}
        referrerPolicy="no-referrer"
        onError={() => setFotoComErro(fotoURL)}
      />
    );
  }

  return (
    <span
      className="rp-foto rp-foto-vazia"
      style={{
        width: tamanho,
        height: tamanho,
      }}
      aria-hidden="true"
    >
      {iniciais}
    </span>
  );
}

// ======================================================
// MODAL DE VISUALIZAÇÃO
// ======================================================

function VisualizarRelatorio({
  relatorio,
  onFechar,
  onEditar,
  crp = "",
}) {
  const modalRef = useRef(null);
  const fecharRef = useRef(null);

  const finalizado =
    relatorio.status === "finalizado";

  useEffect(() => {
    const focoAnterior = document.activeElement;

    fecharRef.current?.focus();

    function controlarTeclado(evento) {
      if (evento.key === "Escape") {
        evento.preventDefault();
        evento.stopPropagation();
        onFechar();
        return;
      }

      if (
        evento.key !== "Tab" ||
        !modalRef.current
      ) {
        return;
      }

      const elementos = Array.from(
        modalRef.current.querySelectorAll(
          'button:not([disabled]), [tabindex="0"]'
        )
      );

      if (!elementos.length) return;

      const primeiro = elementos[0];

      const ultimo =
        elementos[elementos.length - 1];

      if (
        !modalRef.current.contains(
          document.activeElement
        )
      ) {
        evento.preventDefault();
        primeiro.focus();
        return;
      }

      if (
        evento.shiftKey &&
        document.activeElement === primeiro
      ) {
        evento.preventDefault();
        ultimo.focus();

      } else if (
        !evento.shiftKey &&
        document.activeElement === ultimo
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

      if (focoAnterior?.isConnected) {
        focoAnterior.focus?.();
      }
    };
  }, [onFechar]);

  return (
    <div
      className="rp-overlay rp-overlay-detalhe"
      onMouseDown={(evento) => {
        if (
          evento.target === evento.currentTarget
        ) {
          onFechar();
        }
      }}
    >
      <section
        ref={modalRef}
        className="rp-detalhe-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rp-detalhe-titulo"
      >
        <header className="rp-detalhe-cabecalho">
          <div className="rp-detalhe-marca">
            <span className="rp-detalhe-icone">
              <Icone nome="arquivo" tamanho={27} />
            </span>

            <div>
              <span className="rp-detalhe-sobretitulo">
                ELORA · REGISTRO PROFISSIONAL
              </span>

              <h2 id="rp-detalhe-titulo">
                Relatório
              </h2>
            </div>
          </div>

          <button
            ref={fecharRef}
            type="button"
            className="rp-detalhe-fechar"
            aria-label="Fechar relatório"
            title="Fechar"
            onClick={onFechar}
          >
            <Icone nome="fechar" tamanho={21} />
          </button>
        </header>

        <div className="rp-detalhe-corpo">
          <section className="rp-detalhe-paciente">
            <div className="rp-detalhe-avatar">
              <MiniFoto
                pessoa={{
                  nome: relatorio.pacienteNome,
                  fotoURL: relatorio.pacienteFotoURL,
                }}
                tamanho={76}
              />
            </div>

            <div className="rp-detalhe-identificacao">
              <span className="rp-detalhe-rotulo">
                Paciente
              </span>

              <h3>
                {relatorio.pacienteNome ||
                  "Paciente não informado"}
              </h3>

              <div className="rp-detalhe-metadados">
                <span>
                  <Icone nome="calendario" tamanho={16} />

                  {exibirData(
                    relatorio.dataAtendimento
                  )}
                </span>

                {relatorio.horaAtendimento && (
                  <span>
                    <Icone nome="relogio" tamanho={16} />

                    {relatorio.horaAtendimento}
                  </span>
                )}
              </div>
            </div>

            <span
              className={`rp-status ${
                finalizado
                  ? "finalizado"
                  : relatorio.status === "rascunho"
                    ? "rascunho"
                    : ""
              }`}
            >
              <Icone
                nome={finalizado ? "check" : "caneta"}
                tamanho={15}
              />

              {exibirStatus(relatorio.status)}
            </span>
          </section>

          <section className="rp-detalhe-anotacoes">
            <div className="rp-detalhe-secao-titulo">
              <Icone nome="caneta" tamanho={21} />
              <h3>Anotações</h3>
            </div>

            <div
              className="rp-detalhe-texto"
              tabIndex={0}
              aria-label="Anotações do relatório"
            >
              {relatorio.anotacoes ||
                "Nenhuma anotação registrada."}
            </div>
          </section>

          <section className="rp-detalhe-profissional">
            <span className="rp-detalhe-profissional-icone">
              <Icone
                nome="profissional"
                tamanho={24}
              />
            </span>

            <div>
              <span className="rp-detalhe-rotulo">
                {finalizado
                  ? "Atendimento realizado pelo profissional:"
                  : "Profissional responsável:"}
              </span>

              <strong>
                {relatorio.profissionalNome ||
                  "Profissional não informado"}
              </strong>

              {crp && <small>CRP {crp}</small>}
            </div>
          </section>
        </div>

        <footer className="rp-detalhe-rodape">
          <div
            className={`rp-detalhe-situacao ${
              finalizado
                ? "rp-detalhe-finalizado"
                : "rp-detalhe-rascunho"
            }`}
          >
            <Icone
              nome={finalizado ? "cadeado" : "caneta"}
              tamanho={20}
            />

            <div>
              <strong>
                {finalizado
                  ? "Registro finalizado."
                  : exibirStatus(relatorio.status)}
              </strong>

              <small>
                {finalizado
                  ? "Somente leitura."
                  : relatorio.status === "rascunho"
                    ? "Registro disponível para edição."
                    : "Registro profissional."}
              </small>
            </div>
          </div>

          <div className="rp-detalhe-acoes">
            {onEditar &&
              relatorio.status === "rascunho" && (
                <button
                  type="button"
                  className="rp-primario"
                  onClick={() => onEditar(relatorio)}
                >
                  <Icone nome="caneta" tamanho={17} />
                  Editar rascunho
                </button>
              )}

            <button
              type="button"
              className="rp-detalhe-botao-pdf"
              onClick={() =>
                imprimirRelatorio({
                  titulo: "Relatório de atendimento",
                  tituloArquivo: `Relatório de ${
                    relatorio.pacienteNome || "paciente"
                  } - ${exibirData(
                    relatorio.dataAtendimento
                  ).replace(/\//g, "-")} - Elora`,
                  paciente:
                    relatorio.pacienteNome ||
                    "Paciente não informado",
                  data: exibirData(
                    relatorio.dataAtendimento
                  ),
                  hora: relatorio.horaAtendimento,
                  status: exibirStatus(relatorio.status),
                  profissional:
                    relatorio.profissionalNome ||
                    "Profissional não informado",
                  crp,
                  anotacoes: relatorio.anotacoes,
                })
              }
            >
              <Icone nome="arquivo" tamanho={17} />
              Salvar PDF / Imprimir
            </button>

            <button
              type="button"
              className="rp-detalhe-botao-fechar"
              onClick={onFechar}
            >
              Fechar
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}

// ======================================================
// SELETOR DE PACIENTES VINCULADOS
// ======================================================

function SeletorPaciente({
  valor,
  onChange,
  selecionado,
  onSelecionar,
  onLimpar,
  rotulo,
  bloqueado = false,
}) {
  const [opcoes, setOpcoes] = useState([]);

  const [carregando, setCarregando] =
    useState(false);

  const [erro, setErro] = useState("");

  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (
      selecionado ||
      !aberto ||
      bloqueado
    ) {
      return;
    }

    let ativo = true;

    const timer = setTimeout(async () => {
      setCarregando(true);
      setErro("");
      setOpcoes([]);

      try {
        const encontrados =
          await buscarPacientesVinculados(
            valor
          );

        if (!ativo) return;

        setOpcoes(encontrados);

      } catch (falha) {
        if (!ativo) return;

        setErro(
          falha.code === "permission-denied"
            ? "Sem permissão para consultar pacientes."
            : "Não foi possível realizar a pesquisa."
        );

      } finally {
        if (ativo) {
          setCarregando(false);
        }
      }
    }, 250);

    return () => {
      ativo = false;
      clearTimeout(timer);
    };
  }, [
    valor,
    selecionado,
    aberto,
    bloqueado,
  ]);

  return (
    <div className="rp-seletor">
      {rotulo && (
        <label className="rp-label">
          {rotulo}
        </label>
      )}

      {selecionado ? (
        <div className="rp-paciente-selecionado">
          <MiniFoto
            pessoa={selecionado}
            tamanho={42}
          />

          <strong>{selecionado.nome}</strong>

          {!bloqueado && (
            <button
              type="button"
              aria-label="Remover paciente selecionado"
              title="Remover paciente"
              onClick={() => {
                onLimpar();
                setAberto(false);
              }}
            >
              ×
            </button>
          )}
        </div>
      ) : (
        <div className="rp-campo-busca">
          <span aria-hidden="true">⌕</span>

          <input
            type="search"
            value={valor}
            autoComplete="off"
            disabled={bloqueado}
            placeholder="Buscar paciente pelo nome..."
            aria-label="Buscar paciente pelo nome"
            onFocus={() => setAberto(true)}
            onChange={(evento) => {
              onChange(evento.target.value);
              setAberto(true);
            }}
          />

          {valor && !bloqueado && (
            <button
              type="button"
              aria-label="Limpar pesquisa"
              onClick={() => onChange("")}
            >
              ×
            </button>
          )}
        </div>
      )}

      {aberto && !selecionado && !bloqueado && (
        <div
          className="rp-sugestoes"
          role="listbox"
          aria-label="Pacientes encontrados"
        >
          {carregando && (
            <p>Buscando pacientes...</p>
          )}

          {erro && (
            <p className="rp-erro">{erro}</p>
          )}

          {!carregando &&
            !erro &&
            opcoes.length === 0 && (
              <p>Nenhum paciente encontrado.</p>
            )}

          {!carregando &&
            !erro &&
            opcoes.map((paciente) => (
              <button
                key={paciente.uid}
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => {
                  onSelecionar(paciente);
                  setAberto(false);
                }}
              >
                <MiniFoto
                  pessoa={paciente}
                  tamanho={34}
                />

                <span>{paciente.nome}</span>
              </button>
            ))}

          <button
            type="button"
            className="rp-fechar-busca"
            onClick={() => setAberto(false)}
          >
            Fechar busca
          </button>
        </div>
      )}
    </div>
  );
}

// ======================================================
// COMPONENTE PRINCIPAL
// ======================================================

export default function RelatoriosPsicologo(props) {
  return (
    <RelatoriosConteudo
      key={props.psicologoUid || "sem-usuario"}
      {...props}
    />
  );
}

function RelatoriosConteudo({
  psicologoUid,
  nomeProfissional = "Psicólogo",
  crp = "",
}) {
  const [relatorios, setRelatorios] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const [filtroStatus, setFiltroStatus] =
    useState("todos");

  const [termoBusca, setTermoBusca] = useState("");
  const [pacienteBusca, setPacienteBusca] = useState(null);

  const [aberto, setAberto] = useState(false);
  const [termoModal, setTermoModal] = useState("");
  const [pacienteModal, setPacienteModal] = useState(null);
  const [anotacoes, setAnotacoes] = useState("");

  // ---- Ditado por voz ----
  const anotacoesRef = useRef(null);
  const [consentimentoVoz, setConsentimentoVoz] = useState(false);
  const [avisoVozAberto, setAvisoVozAberto] = useState(false);

  const inserirDitado = useCallback(texto => {
    const campo = anotacoesRef.current;

    setAnotacoes(atual => {
      const ini = Math.min(
        campo?.selectionStart ?? atual.length,
        atual.length
      );
      const fim = Math.min(
        campo?.selectionEnd ?? ini,
        atual.length
      );

      const antes = atual.slice(0, ini);
      const depois = atual.slice(fim);

      const separador =
        antes && !/\s$/.test(antes) && !/^[.,;:!?]/.test(texto)
          ? " "
          : "";

      const novo = `${antes}${separador}${texto}${depois}`;

      if (novo.length > MAX_ANOTACOES) return atual;

      const cursor = (antes + separador + texto).length;

      requestAnimationFrame(() => {
        const el = anotacoesRef.current;

        if (el) el.setSelectionRange(cursor, cursor);
      });

      return novo;
    });
  }, []);

  const ditado = useDitado({ aoTexto: inserirDitado });

  const { parar: pararDitado } = ditado;

  // Fecha o microfone quando o modal de edição é fechado.
  useEffect(() => {
    if (!aberto) pararDitado();
  }, [aberto, pararDitado]);

  function alternarDitado() {
    if (ditado.ouvindo) {
      ditado.parar();
      return;
    }

    let aceito = consentimentoVoz;

    try {
      aceito =
        aceito ||
        localStorage.getItem("elora:consentimentoVoz") === "1";
    } catch {
      /* armazenamento indisponível */
    }

    if (!aceito) {
      setAvisoVozAberto(true);
      return;
    }

    anotacoesRef.current?.focus();
    ditado.iniciar();
  }

  function aceitarAvisoVoz() {
    setConsentimentoVoz(true);
    setAvisoVozAberto(false);

    try {
      localStorage.setItem("elora:consentimentoVoz", "1");
    } catch {
      /* mantém só em memória */
    }

    anotacoesRef.current?.focus();
    ditado.iniciar();
  }
  const [salvando, setSalvando] = useState(false);

  const [editando, setEditando] = useState(null);
  const [erroModal, setErroModal] = useState("");

  const salvandoRef = useRef(false);

  const [historicoAberto, setHistoricoAberto] =
    useState(false);

  const [visualizando, setVisualizando] =
    useState(null);

  const [agendamentos, setAgendamentos] =
    useState([]);

  const [agendamentoId, setAgendamentoId] =
    useState("");

  const [carregandoAgenda, setCarregandoAgenda] =
    useState(false);

  const [erroAgenda, setErroAgenda] =
    useState("");

  // ====================================================
  // CONTROLE DE EDIÇÃO
  // ====================================================

  const modoEdicao = Boolean(editando);

  const vinculoBloqueado = Boolean(
    editando?.atendimentoUid
  );

  const possuiAlteracoes = aberto && (
    anotacoes !== (editando?.anotacoes || "") ||
    agendamentoId !== (editando?.atendimentoUid || "") ||
    (!modoEdicao && Boolean(pacienteModal))
  );

  // ====================================================
  // RELATÓRIOS EM TEMPO REAL
  // ====================================================

  useEffect(() => {
    if (
      !psicologoUid ||
      auth.currentUser?.uid !== psicologoUid
    ) {
      setRelatorios([]);
      setCarregando(false);

      setErro(
        "Não foi possível identificar o profissional autenticado."
      );

      return;
    }

    let ativo = true;

    setCarregando(true);
    setErro("");

    const consulta = query(
      collection(db, "relatorios"),
      where("psicologoUid", "==", psicologoUid),
      limit(100)
    );

    const parar = onSnapshot(
      consulta,

      (resultado) => {
        if (!ativo) return;

        const lista = resultado.docs.map(
          (documento) => ({
            ...documento.data(),
            id: documento.id,
          })
        );

        setRelatorios(
          ordenarRelatorios(lista)
        );

        setErro("");
        setCarregando(false);
      },

      (falha) => {
        if (!ativo) return;

        setRelatorios([]);
        setErro(mensagemErroRelatorio(falha));
        setCarregando(false);
      }
    );

    return () => {
      ativo = false;
      parar();
    };
  }, [psicologoUid]);

  // ====================================================
  // BUSCAR AGENDAMENTOS DO PACIENTE
  // ====================================================

  useEffect(() => {
    if (
      !aberto ||
      !pacienteModal?.uid ||
      !psicologoUid ||
      vinculoBloqueado
    ) {
      setAgendamentos([]);
      setCarregandoAgenda(false);
      setErroAgenda("");
      return;
    }

    let ativo = true;

    async function carregarAgenda() {
      setCarregandoAgenda(true);
      setErroAgenda("");
      setAgendamentos([]);

      try {
        const consulta = query(
          collection(db, "agendamentos"),
          where("psicologoUid", "==", psicologoUid),
          limit(100)
        );

        const resultado = await getDocs(consulta);

        if (!ativo) return;

        const encontrados = resultado.docs
          .map((documento) => ({
            ...documento.data(),
            id: documento.id,
          }))
          .filter((agendamento) => {
            return (
              agendamento.pacienteUid ===
                pacienteModal.uid &&
              ["confirmado", "concluido"].includes(
                agendamento.status
              ) &&
              Boolean(
                lerDataAgendamento(agendamento)
              )
            );
          })
          .sort((a, b) => {
            return `${b.data}T${b.hora}`.localeCompare(
              `${a.data}T${a.hora}`
            );
          });

        setAgendamentos(encontrados);
        setAgendamentoId("");

      } catch (falha) {
        if (!ativo) return;

        setErroAgenda(
          mensagemErroRelatorio(falha)
        );

      } finally {
        if (ativo) {
          setCarregandoAgenda(false);
        }
      }
    }

    void carregarAgenda();

    return () => {
      ativo = false;
    };
  }, [
    aberto,
    pacienteModal?.uid,
    psicologoUid,
    vinculoBloqueado,
  ]);

  // ====================================================
  // AVISO DE ALTERAÇÕES NÃO SALVAS
  // ====================================================

  useEffect(() => {
    if (!possuiAlteracoes && !salvando) {
      return;
    }

    function avisarSaida(evento) {
      evento.preventDefault();
      evento.returnValue = "";
    }

    window.addEventListener(
      "beforeunload",
      avisarSaida
    );

    return () => {
      window.removeEventListener(
        "beforeunload",
        avisarSaida
      );
    };
  }, [possuiAlteracoes, salvando]);

  // ====================================================
  // FILTRAGEM
  // ====================================================

  const listaFiltradaPaciente = useMemo(() => {
    return relatorios.filter((relatorio) =>
      pacienteBusca
        ? relatorio.pacienteUid === pacienteBusca.uid
        : !termoBusca ||
          normalizar(relatorio.pacienteNome).includes(
            normalizar(termoBusca)
          )
    );
  }, [
    relatorios,
    pacienteBusca,
    termoBusca,
  ]);

  const lista = useMemo(() => {
    return listaFiltradaPaciente.filter(
      (relatorio) =>
        filtroStatus === "todos" ||
        relatorio.status === filtroStatus
    );
  }, [
    listaFiltradaPaciente,
    filtroStatus,
  ]);

  const paginacaoRelatorios = usePaginacao(
    lista,
    `${filtroStatus}|${termoBusca}|${pacienteBusca?.uid || ""}`
  );

  const quantidadeRascunhos =
    listaFiltradaPaciente.filter(
      (item) => item.status === "rascunho"
    ).length;

  const quantidadeFinalizados =
    listaFiltradaPaciente.filter(
      (item) => item.status === "finalizado"
    ).length;

  const historico = useMemo(() => {
    return relatorios.filter(
      (relatorio) =>
        relatorio.pacienteUid === pacienteModal?.uid &&
        relatorio.id !== editando?.id
    );
  }, [
    relatorios,
    pacienteModal,
    editando?.id,
  ]);

  // ====================================================
  // ATENDIMENTO VINCULADO
  // ====================================================

  const agendamento = agendamentos.find(
    (item) => item.id === agendamentoId
  );

  const quando = vinculoBloqueado
    ? {
        data: editando.dataAtendimento,
        hora: editando.horaAtendimento,
      }
    : lerDataAgendamento(agendamento);

  const vinculoValido = Boolean(
    agendamentoId &&
    quando?.data &&
    quando?.hora
  );

  // ====================================================
  // ABRIR NOVO RELATÓRIO
  // ====================================================

  function abrirNovo() {
    if (salvandoRef.current) return;

    setEditando(null);
    setPacienteModal(pacienteBusca);
    setTermoModal("");
    setAnotacoes("");
    setHistoricoAberto(false);
    setAgendamentos([]);
    setAgendamentoId("");
    setErroAgenda("");
    setErroModal("");
    setVisualizando(null);
    setAviso("");
    setAberto(true);
  }

  // ====================================================
  // EDITAR RASCUNHO
  // ====================================================

  function abrirEdicao(relatorio) {
    if (
      salvandoRef.current ||
      relatorio.status !== "rascunho" ||
      relatorio.psicologoUid !== psicologoUid
    ) {
      return;
    }

    setEditando(relatorio);

    setPacienteModal({
      uid: relatorio.pacienteUid,
      nome: relatorio.pacienteNome,
      fotoURL: relatorio.pacienteFotoURL || "",
    });

    setTermoModal("");

    setAnotacoes(
      relatorio.anotacoes || ""
    );

    setAgendamentoId(
      relatorio.atendimentoUid || ""
    );

    setAgendamentos([]);
    setErroAgenda("");
    setErroModal("");
    setAviso("");
    setHistoricoAberto(false);
    setVisualizando(null);
    setAberto(true);
  }

  // ====================================================
  // FECHAR MODAL
  // ====================================================

  function fecharModal() {
    if (salvandoRef.current) return;

    if (
      possuiAlteracoes &&
      !window.confirm(
        "Existem alterações não salvas. Deseja descartar essas alterações?"
      )
    ) {
      return;
    }

    setAberto(false);
    setEditando(null);
    setPacienteModal(null);
    setAnotacoes("");
    setAgendamentoId("");
    setErroModal("");
  }

  // ====================================================
  // SALVAR RELATÓRIO
  // ====================================================

  async function salvar(status) {
    if (salvandoRef.current) return;

    setErroModal("");

    if (
      !psicologoUid ||
      auth.currentUser?.uid !== psicologoUid
    ) {
      setErroModal(
        "Sua sessão não está autorizada."
      );
      return;
    }

    if (
      !["rascunho", "finalizado"].includes(status)
    ) {
      return;
    }

    if (!pacienteModal?.uid) {
      setErroModal("Selecione um paciente.");
      return;
    }

    const conteudo = anotacoes.trim();

    if (conteudo.length > MAX_ANOTACOES) {
      setErroModal(
        "O limite de 10.000 caracteres foi ultrapassado."
      );
      return;
    }

    if (agendamentoId && !vinculoValido) {
      setErroModal(
        "Os dados do atendimento selecionado são inválidos."
      );
      return;
    }

    if (status === "finalizado") {
      if (!conteudo) {
        setErroModal(
          "Preencha as anotações antes de finalizar."
        );
        return;
      }

      if (!vinculoValido) {
        setErroModal(
          "Selecione um atendimento antes de finalizar."
        );
        return;
      }

      const confirmou = window.confirm(
        "Deseja finalizar este registro? Após a finalização, ele ficará disponível somente para leitura."
      );

      if (!confirmou) return;
    }

    salvandoRef.current = true;
    setSalvando(true);

    try {
      if (modoEdicao) {
        const referencia = doc(
          db,
          "relatorios",
          editando.id
        );

        await runTransaction(
          db,

          async (transacao) => {
            const registro =
              await transacao.get(referencia);

            if (!registro.exists()) {
              throw new Error(
                "O rascunho não foi encontrado."
              );
            }

            const atual = registro.data();

            if (
              atual.psicologoUid !== psicologoUid
            ) {
              throw new Error(
                "Você não possui acesso a este registro."
              );
            }

            if (atual.status !== "rascunho") {
              throw new Error(
                "Este registro já foi finalizado e não pode ser alterado."
              );
            }

            if (!mesmaVersao(atual, editando)) {
              throw new Error(
                "Este rascunho foi alterado em outra sessão. Preserve suas alterações e reabra a versão mais recente antes de salvar."
              );
            }

            const atualizacao = {
              anotacoes: conteudo,
              status,
              atualizadoEm: serverTimestamp(),
            };

            if (
              !atual.atendimentoUid &&
              vinculoValido
            ) {
              atualizacao.atendimentoUid =
                agendamentoId;

              atualizacao.dataAtendimento =
                quando.data;

              atualizacao.horaAtendimento =
                quando.hora;
            }

            if (status === "finalizado") {
              atualizacao.finalizadoEm =
                serverTimestamp();
            }

            transacao.update(
              referencia,
              atualizacao
            );
          }
        );

      } else {
        await addDoc(
          collection(db, "relatorios"),

          {
            psicologoUid,

            pacienteUid:
              pacienteModal.uid,

            pacienteNome:
              pacienteModal.nome,

            pacienteFotoURL:
              pacienteModal.fotoURL || "",

            profissionalNome:
              nomeProfissional,

            atendimentoUid:
              agendamentoId || null,

            dataAtendimento:
              quando?.data || null,

            horaAtendimento:
              quando?.hora || null,

            anotacoes: conteudo,

            status,

            criadoEm: serverTimestamp(),
          }
        );
      }

      setAberto(false);
      setEditando(null);
      setAnotacoes("");
      setPacienteModal(null);
      setAgendamentoId("");

      setFiltroStatus(status);

      setAviso(
        status === "rascunho"
          ? "Rascunho salvo com sucesso."
          : "Registro finalizado com sucesso."
      );

    } catch (falha) {
      setErroModal(
        mensagemErroRelatorio(falha)
      );

    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  // ====================================================
  // INTERFACE PRINCIPAL
  // ====================================================

  return (
    <div className="rp-pagina">

      <div className="rp-topo">
        <p>
          Consulte e organize os registros vinculados
          ao seu perfil profissional.
        </p>

        <button
          type="button"
          className="rp-primario"
          onClick={abrirNovo}
        >
          ＋ Novo relatório
        </button>
      </div>

      <div className="rp-barra-pesquisa">
        <SeletorPaciente
          rotulo="Buscar paciente"
          valor={termoBusca}
          onChange={setTermoBusca}
          selecionado={pacienteBusca}
          onSelecionar={(paciente) => {
            setPacienteBusca(paciente);
            setTermoBusca("");
          }}
          onLimpar={() => {
            setPacienteBusca(null);
            setTermoBusca("");
          }}
        />
      </div>

      <section className="rp-painel">
        <h2>
          {pacienteBusca
            ? `Relatórios de ${pacienteBusca.nome}`
            : termoBusca
              ? "Resultados da busca"
              : "Relatórios recentes"}
        </h2>

        <p className="rp-subtitulo">
          Rascunhos podem ser editados e finalizados.
          Registros finalizados ficam disponíveis
          para consulta.
        </p>

        <div
          className="rp-filtros"
          aria-label="Filtrar relatórios"
        >
          {[
            [
              "todos",
              "Todos",
              listaFiltradaPaciente.length,
            ],
            [
              "rascunho",
              "Rascunhos",
              quantidadeRascunhos,
            ],
            [
              "finalizado",
              "Finalizados",
              quantidadeFinalizados,
            ],
          ].map(([valor, rotulo, quantidade]) => (
            <button
              key={valor}
              type="button"
              className={
                filtroStatus === valor
                  ? "rp-primario"
                  : "rp-secundario"
              }
              aria-pressed={filtroStatus === valor}
              onClick={() => setFiltroStatus(valor)}
            >
              {rotulo} ({quantidade})
            </button>
          ))}
        </div>

        {aviso && (
          <p className="rp-aviso" role="status">
            {aviso}
          </p>
        )}

        {erro && (
          <p className="rp-erro" role="alert">
            {erro}
          </p>
        )}

        {carregando ? (
          <p className="rp-estado">
            Carregando relatórios...
          </p>
        ) : lista.length === 0 ? (
          <p className="rp-estado">
            {filtroStatus === "rascunho"
              ? "Nenhum rascunho encontrado."
              : filtroStatus === "finalizado"
                ? "Nenhum relatório finalizado."
                : "Nenhum relatório encontrado."}
          </p>
        ) : (
          <div className="rp-tabela-scroll">
            <table className="rp-tabela">
              <thead>
                <tr>
                  <th>Paciente</th>
                  <th>Profissional</th>
                  <th>Data</th>
                  <th>Status</th>
                  <th>Ação</th>
                </tr>
              </thead>

              <tbody>
                {paginacaoRelatorios.itens.map((relatorio) => (
                  <tr key={relatorio.id}>
                    <td>
                      <span className="rp-celula-pessoa">
                        <MiniFoto
                          pessoa={{
                            nome: relatorio.pacienteNome,
                            fotoURL: relatorio.pacienteFotoURL,
                          }}
                          tamanho={34}
                        />

                        <span>
                          {relatorio.pacienteNome}

                          {rascunhoDaSala(relatorio) && (
                            <>
                              <br />

                              <small className="rp-auxiliar">
                                Atendimento online
                              </small>
                            </>
                          )}
                        </span>
                      </span>
                    </td>

                    <td>
                      {relatorio.profissionalNome || "—"}
                    </td>

                    <td>
                      {exibirData(
                        relatorio.dataAtendimento
                      )}

                      {relatorio.horaAtendimento && (
                        <>
                          <br />

                          <small>
                            {relatorio.horaAtendimento}
                          </small>
                        </>
                      )}
                    </td>

                    <td>
                      <span
                        className={`rp-status ${relatorio.status}`}
                      >
                        {exibirStatus(relatorio.status)}
                      </span>
                    </td>

                    <td>
                      <button
                        type="button"
                        className="rp-abrir"
                        onClick={() => {
                          if (
                            relatorio.status === "rascunho"
                          ) {
                            abrirEdicao(relatorio);
                          } else {
                            setVisualizando(relatorio);
                          }
                        }}
                      >
                        {relatorio.status === "rascunho"
                          ? "Editar rascunho"
                          : "Visualizar"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <Paginacao
              controle={paginacaoRelatorios}
              rotulo="relatórios"
            />
          </div>
        )}
      </section>

      {/* MODAL DE CRIAÇÃO E EDIÇÃO */}

      {aberto && (
        <div
          className="rp-overlay"
          onMouseDown={(evento) => {
            if (
              evento.target === evento.currentTarget &&
              !visualizando
            ) {
              fecharModal();
            }
          }}
        >
          <div
            className="rp-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rp-titulo"
            aria-busy={salvando}
          >
            <div className="rp-modal-topo">
              <div>
                <h2 id="rp-titulo">
                  {modoEdicao
                    ? "Editar rascunho de atendimento"
                    : "Novo relatório de atendimento"}
                </h2>

                <p>
                  {modoEdicao
                    ? "Revise as anotações antes de finalizar o registro."
                    : "Registre e acompanhe a evolução do paciente."}
                </p>
              </div>

              <button
                type="button"
                aria-label="Fechar janela"
                disabled={salvando}
                onClick={fecharModal}
              >
                ×
              </button>
            </div>

            <div className="rp-modal-scroll">
              {rascunhoDaSala(editando) && (
                <p className="rp-aviso" role="status">
                  Rascunho gerado automaticamente
                  no encerramento do atendimento online.
                </p>
              )}

              <div className="rp-dados">
                <SeletorPaciente
                  rotulo="Selecionar / buscar paciente *"
                  valor={termoModal}
                  onChange={setTermoModal}
                  selecionado={pacienteModal}
                  bloqueado={modoEdicao || salvando}
                  onSelecionar={(paciente) => {
                    setPacienteModal(paciente);
                    setAgendamentoId("");
                    setAgendamentos([]);
                  }}
                  onLimpar={() => {
                    setPacienteModal(null);
                    setTermoModal("");
                    setAgendamentoId("");
                    setAgendamentos([]);
                  }}
                />

                <div>
                  <label className="rp-label">
                    Profissional responsável
                  </label>

                  <div className="rp-campo-fixo">
                    {editando?.profissionalNome ||
                      nomeProfissional}

                    {crp && (
                      <small>CRP {crp}</small>
                    )}
                  </div>
                </div>

                <div>
                  <label className="rp-label">
                    Data e horário do atendimento
                  </label>

                  {(vinculoBloqueado ||
                    carregandoAgenda ||
                    agendamentos.length === 0) && (
                    <div className="rp-campo-fixo">
                      {carregandoAgenda
                        ? "Buscando agendamentos..."
                        : quando?.data
                          ? `${exibirData(quando.data)} • ${quando.hora || "—"}`
                          : "Sem atendimento selecionado"}
                    </div>
                  )}

                  {!vinculoBloqueado &&
                    !carregandoAgenda &&
                    agendamentos.length > 0 && (
                      <select
                        className="rp-select-agenda"
                        value={agendamentoId}
                        disabled={salvando}
                        aria-label="Selecionar atendimento"
                        onChange={(evento) =>
                          setAgendamentoId(
                            evento.target.value
                          )
                        }
                      >
                        <option value="">
                          Selecione um atendimento
                        </option>

                        {agendamentos.map((item) => {
                          const data =
                            lerDataAgendamento(item);

                          return (
                            <option
                              key={item.id}
                              value={item.id}
                            >
                              {exibirData(data?.data)}
                              {" • "}
                              {data?.hora}
                              {" — "}
                              {exibirStatus(item.status)}
                            </option>
                          );
                        })}
                      </select>
                    )}

                  {vinculoBloqueado && (
                    <small className="rp-auxiliar">
                      Atendimento original preservado.
                    </small>
                  )}

                  {erroAgenda && (
                    <small className="rp-auxiliar">
                      {erroAgenda}
                    </small>
                  )}
                </div>
              </div>

              {/* ANOTAÇÕES E TRIAGEM */}

              <div className="rp-corpo-duas-colunas">
                <section className="rp-box-anotacoes">
                  <div className="rp-anotacoes-topo">
                    <h3>✎ Anotações do atendimento *</h3>

                    {ditado.suportado && (
                      <button
                        type="button"
                        className={`rp-ditado-botao ${
                          ditado.ouvindo ? "ouvindo" : ""
                        }`}
                        aria-pressed={ditado.ouvindo}
                        disabled={salvando}
                        onClick={alternarDitado}
                      >
                        <span
                          className="rp-ditado-ponto"
                          aria-hidden="true"
                        />

                        {ditado.ouvindo
                          ? "Parar transcrição"
                          : "🎤 Transcrever"}
                      </button>
                    )}
                  </div>

                  {avisoVozAberto && (
                    <div
                      className="rp-ditado-aviso"
                      role="alertdialog"
                      aria-label="Aviso sobre a transcrição por voz"
                    >
                      <p>
                        A transcrição usa o serviço de voz do seu
                        navegador (Google no Chrome/Edge, Apple no
                        Safari): o áudio é enviado para lá para ser
                        convertido em texto. Evite ditar dados que
                        identifiquem o paciente além do necessário.
                      </p>

                      <div>
                        <button
                          type="button"
                          onClick={() => setAvisoVozAberto(false)}
                        >
                          Cancelar
                        </button>

                        <button
                          type="button"
                          className="principal"
                          onClick={aceitarAvisoVoz}
                        >
                          Entendi, começar
                        </button>
                      </div>
                    </div>
                  )}

                  {(ditado.ouvindo || ditado.erro) && (
                    <p
                      className={`rp-ditado-status ${
                        ditado.erro ? "erro" : ""
                      }`}
                      role="status"
                    >
                      {ditado.erro ||
                        (ditado.parcial
                          ? `Ouvindo… ${ditado.parcial}`
                          : "Ouvindo… pode falar.")}
                    </p>
                  )}

                  <textarea
                    ref={anotacoesRef}
                    rows={13}
                    maxLength={MAX_ANOTACOES}
                    value={anotacoes}
                    disabled={salvando}
                    onChange={(evento) =>
                      setAnotacoes(evento.target.value)
                    }
                    placeholder="Registre observações, evolução, intervenções e encaminhamentos..."
                  />

                  <small>
                    {anotacoes.length.toLocaleString("pt-BR")}
                    {" / "}
                    {MAX_ANOTACOES.toLocaleString("pt-BR")}
                    {" caracteres"}
                  </small>
                </section>

                <section className="rp-box-triagem">
                  <h3>✧ Triagem</h3>

                  <div className="rp-triagem-vazia">
                    {pacienteModal
                      ? "O resumo da triagem aparecerá aqui quando estiver vinculado ao Firestore."
                      : "Selecione um paciente para consultar a triagem."}
                  </div>
                </section>
              </div>

              {/* HISTÓRICO */}

              <div className="rp-historico">
                <button
                  type="button"
                  aria-expanded={historicoAberto}
                  onClick={() =>
                    setHistoricoAberto(
                      (atual) => !atual
                    )
                  }
                >
                  <span>
                    ▤ Histórico de atendimentos e relatórios
                  </span>

                  <span>
                    {historicoAberto ? "⌃" : "⌄"}
                  </span>
                </button>

                {historicoAberto && (
                  <div className="rp-historico-conteudo">
                    {!pacienteModal ? (
                      <p>Selecione um paciente.</p>
                    ) : historico.length === 0 ? (
                      <p>
                        Nenhum relatório anterior deste paciente.
                      </p>
                    ) : (
                      historico.map((relatorio) => (
                        <button
                          key={relatorio.id}
                          type="button"
                          disabled={salvando}
                          onClick={() =>
                            setVisualizando(relatorio)
                          }
                        >
                          <span>
                            {exibirData(
                              relatorio.dataAtendimento
                            )}

                            {" — "}

                            {exibirStatus(relatorio.status)}
                          </span>

                          <span>Visualizar</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            {erroModal && (
              <p className="rp-erro" role="alert">
                {erroModal}
              </p>
            )}

            <div className="rp-rodape-modal">
              <button
                type="button"
                className="rp-secundario"
                disabled={salvando}
                onClick={fecharModal}
              >
                Cancelar
              </button>

              <button
                type="button"
                className="rp-rascunho"
                disabled={
                  salvando ||
                  !pacienteModal ||
                  carregandoAgenda
                }
                onClick={() => salvar("rascunho")}
              >
                {salvando
                  ? "Salvando..."
                  : modoEdicao
                    ? "Salvar alterações"
                    : "Salvar rascunho"}
              </button>

              <button
                type="button"
                className="rp-primario"
                disabled={
                  salvando ||
                  !pacienteModal ||
                  !vinculoValido ||
                  !anotacoes.trim() ||
                  carregandoAgenda
                }
                onClick={() => salvar("finalizado")}
              >
                Finalizar relatório
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VISUALIZAÇÃO DO RELATÓRIO */}

      {visualizando && (
        <VisualizarRelatorio
          relatorio={visualizando}
          crp={crp}
          onFechar={() => setVisualizando(null)}
          onEditar={
            !aberto &&
            visualizando.status === "rascunho"
              ? abrirEdicao
              : undefined
          }
        />
      )}
    </div>
  );
}