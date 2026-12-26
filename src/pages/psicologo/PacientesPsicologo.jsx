import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  onAuthStateChanged,
} from "firebase/auth";

import { auth } from "../../firebase";

import {
  observarPacientesRelacionados,
} from "../../services/acessosPacientesBeta";

import {
  solicitarAcompanhamentoPsicologo,
  aceitarAcompanhamento,
  recusarAcompanhamento,
  cancelarAcompanhamento,
  encerrarAcompanhamento,
  permissoesAcompanhamento,
} from "../../services/acompanhamentosFirebase";

import DiarioEvolutivo from "../../components/DiarioEvolutivo";

import Paginacao, {
  usePaginacao,
} from "../../components/Paginacao";

import "./PacientesPsicologo.css";

// =====================================================
// ELORA — MEUS PACIENTES
// BETA 0.3 — ACOMPANHAMENTO PSICOLÓGICO
// =====================================================

const ABAS = [
  {
    id: "recentes",

    titulo: "Recentes",

    subtitulo: "Atendimentos recentes",

    icone: "clock",
  },

  {
    id: "acompanhamento",

    titulo: "Em acompanhamento",

    subtitulo: "Vínculos ativos",

    icone: "layers",
  },

  {
    id: "solicitacoes",

    titulo: "Solicitações pendentes",

    subtitulo: "Aguardando resposta",

    icone: "bell",
  },
];

// =====================================================
// FUNÇÕES AUXILIARES
// =====================================================

function normalizar(valor = "") {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function iniciais(nome = "") {
  return (
    String(nome)
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(parte => parte[0])
      .join("")
      .toUpperCase() || "?"
  );
}

function formatarData(valor) {
  const data = valor?.toDate?.();

  if (!data) {
    return "—";
  }

  return new Intl.DateTimeFormat(
    "pt-BR",
    {
      dateStyle: "short",

      timeZone:
        "America/Sao_Paulo",
    }
  ).format(data);
}

function statusPaciente(paciente) {
  if (paciente?.vinculoAtivo) {
    return "Em acompanhamento";
  }

  if (paciente?.vinculoPendente) {
    return "Acompanhamento pendente";
  }

  if (paciente?.atendimentoAceito) {
    return "Atendimento recente";
  }

  if (paciente?.atendimentoPendente) {
    return "Atendimento solicitado";
  }

  return "Paciente";
}

// =====================================================
// ÍCONES
// =====================================================

function IconePP({
  nome,
  tamanho = 20,
}) {
  const base = {
    width: tamanho,

    height: tamanho,

    viewBox: "0 0 24 24",

    fill: "none",

    stroke: "currentColor",

    strokeWidth: 1.9,

    strokeLinecap: "round",

    strokeLinejoin: "round",

    "aria-hidden": true,
  };

  const desenhos = {
    search: (
      <>
        <circle
          cx="10.8"
          cy="10.8"
          r="6.8"
        />

        <path d="m16 16 5 5" />
      </>
    ),

    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />

        <circle
          cx="9"
          cy="7"
          r="4"
        />

        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),

    clock: (
      <>
        <circle cx="12" cy="12" r="9" />

        <path d="M12 7v5l3 2" />
      </>
    ),

    layers: (
      <path d="m12 2 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 17l9 5 9-5" />
    ),

    bell: (
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" />
    ),

    clipboard: (
      <>
        <rect
          x="5"
          y="4"
          width="14"
          height="18"
          rx="2"
        />

        <rect
          x="9"
          y="2"
          width="6"
          height="4"
          rx="1"
        />

        <path d="M9 11h6M9 15h6" />
      </>
    ),

    calendar: (
      <>
        <rect
          x="3"
          y="5"
          width="18"
          height="16"
          rx="2"
        />

        <path d="M7 3v4M17 3v4M3 10h18" />
      </>
    ),

    calendarPlus: (
      <>
        <rect
          x="3"
          y="5"
          width="18"
          height="16"
          rx="2"
        />

        <path d="M7 3v4M17 3v4M3 10h18M12 13v6M9 16h6" />
      </>
    ),

    lock: (
      <>
        <rect
          x="5"
          y="10"
          width="14"
          height="11"
          rx="2"
        />

        <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
      </>
    ),

    arrow: (
      <path d="m9 18 6-6-6-6" />
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    info: (
      <>
        <circle cx="12" cy="12" r="9" />

        <path d="M12 11v5M12 8h.01" />
      </>
    ),

    heart: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8Z" />
    ),

    close: (
      <path d="m6 6 12 12M18 6 6 18" />
    ),

    exit: (
      <>
        <path d="M10 17l5-5-5-5M15 12H3" />

        <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
      </>
    ),

    refresh: (
      <>
        <path d="M3 12a9 9 0 1 1 3 6.7" />

        <path d="M3 4v8h8" />
      </>
    ),
  };

  return (
    <svg {...base}>
      {desenhos[nome] || desenhos.info}
    </svg>
  );
}

// =====================================================
// COMPONENTES AUXILIARES
// =====================================================

function Avatar({
  nome,
  grande = false,
}) {
  return (
    <span
      className={`pp-avatar ${
        grande
          ? "pp-avatar--grande"
          : ""
      }`}

      aria-hidden="true"
    >
      {iniciais(nome)}
    </span>
  );
}

function InfoPerfil({
  icone,
  rotulo,
  valor,
}) {
  return (
    <div className="pp-dado">

      <span className="pp-dado-icone">

        <IconePP
          nome={icone}
          tamanho={18}
        />

      </span>

      <div>

        <small>
          {rotulo}
        </small>

        <strong>
          {valor || "—"}
        </strong>

      </div>

    </div>
  );
}

function CartaoRecurso({
  icone,
  titulo,
  descricao,
  liberado = false,
  onClick,
}) {
  return (
    <button
      type="button"

      className={`pp-recurso ${
        !liberado
          ? "pp-recurso--bloqueado"
          : ""
      }`}

      disabled={!liberado}

      onClick={
        liberado
          ? onClick
          : undefined
      }

      title={
        liberado
          ? titulo
          : "Funcionalidade indisponível para este paciente"
      }
    >

      <span className="pp-recurso-icone">

        <IconePP
          nome={icone}
          tamanho={23}
        />

      </span>

      <span className="pp-recurso-texto">

        <strong>
          {titulo}
        </strong>

        <small>
          {descricao}
        </small>

      </span>

      {liberado && (

        <IconePP
          nome="arrow"
          tamanho={17}
        />

      )}

    </button>
  );
}

// =====================================================
// MODAL DE CONFIRMAÇÃO
// =====================================================

const CONFIRMACOES = {
  solicitar: {
    titulo:
      "Solicitar acompanhamento",

    texto:
      "O paciente receberá uma solicitação para iniciar o acompanhamento psicológico. O vínculo será efetivado somente após o aceite dele.",

    rotulo:
      "Enviar solicitação",

    icone: "heart",
  },

  aceitar: {
    titulo:
      "Aceitar acompanhamento",

    texto:
      "Ao aceitar, você será o psicólogo de referência deste paciente na Elora. Os novos atendimentos agendados serão realizados exclusivamente com você.",

    rotulo:
      "Aceitar acompanhamento",

    icone: "check",
  },

  recusar: {
    titulo:
      "Recusar acompanhamento",

    texto:
      "Deseja recusar esta solicitação? Nenhum vínculo psicológico será estabelecido.",

    rotulo:
      "Recusar solicitação",

    icone: "info",

    perigoso: true,
  },

  cancelar: {
    titulo:
      "Cancelar solicitação",

    texto:
      "Deseja cancelar a solicitação de acompanhamento enviada ao paciente?",

    rotulo:
      "Cancelar solicitação",

    icone: "info",

    perigoso: true,
  },

  encerrar: {
    titulo:
      "Encerrar acompanhamento",

    texto:
      "O paciente poderá escolher outro profissional. O histórico permanecerá preservado e os atendimentos já confirmados não serão cancelados automaticamente.",

    rotulo:
      "Encerrar acompanhamento",

    icone: "exit",

    perigoso: true,
  },
};

function ModalConfirmacao({
  acao,
  paciente,
  ocupado,
  habilitado,
  erro,
  onFechar,
  onConfirmar,
}) {
  const dialogRef = useRef(null);

  const configuracao =
    CONFIRMACOES[acao];

  useEffect(() => {
    const dialog =
      dialogRef.current;

    if (
      dialog &&
      !dialog.open
    ) {
      dialog.showModal();
    }

    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };

  }, []);

  if (!configuracao) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}

      className="pp-dialog"

      aria-labelledby="pp-dialog-titulo"

      onCancel={evento => {
        evento.preventDefault();

        if (!ocupado) {
          onFechar();
        }
      }}
    >

      <div className="pp-dialog-conteudo">

        <button
          type="button"

          className="pp-dialog-fechar"

          aria-label="Fechar confirmação"

          disabled={ocupado}

          onClick={onFechar}
        >

          <IconePP
            nome="close"
            tamanho={20}
          />

        </button>

        <span className="pp-dialog-icone">

          <IconePP
            nome={configuracao.icone}
            tamanho={30}
          />

        </span>

        <h2 id="pp-dialog-titulo">
          {configuracao.titulo}
        </h2>

        <div className="pp-dialog-paciente">

          <Avatar
            nome={paciente.nome}
          />

          <div>

            <small>
              Paciente
            </small>

            <strong>
              {paciente.nome}
            </strong>

          </div>

        </div>

        <p>
          {configuracao.texto}
        </p>

        {erro && (

          <div
            className="pp-feedback-acao pp-feedback-acao--erro"

            role="alert"
          >
            {erro}
          </div>

        )}

        <div className="pp-dialog-acoes">

          <button
            type="button"

            className="pp-btn pp-btn-secundario"

            disabled={ocupado}

            onClick={onFechar}
          >
            Voltar
          </button>

          <button
            type="button"

            className={`pp-btn ${
              configuracao.perigoso

                ? "pp-btn-perigo"

                : "pp-btn-primario"
            }`}

            disabled={
              ocupado ||
              !habilitado
            }

            onClick={onConfirmar}
          >

            {ocupado

              ? "Processando..."

              : configuracao.rotulo}

          </button>

        </div>

      </div>

    </dialog>
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function PacientesPsicologo({
  pacientesRelacionados = [],

  onAbrirTriagem,

  onAbrirHistorico,

  onAbrirProntuario,

  onAgendarPaciente,
}) {
  const [usuario, setUsuario] =
    useState(undefined);

  // ===================================================
  // ESTADOS DOS PACIENTES
  // ===================================================

  const [estado, setEstado] =
    useState(null);

  const [revisao, setRevisao] =
    useState(0);

  const [buscaGeral, setBuscaGeral] =
    useState("");

  const [aba, setAba] =
    useState("recentes");

  const [buscaLocal, setBuscaLocal] =
    useState("");

  const [selecionadoBusca, setSelecionadoBusca] =
    useState(null);

  const [selecionadoLista, setSelecionadoLista] =
    useState(null);

  // ===================================================
  // ESTADOS DAS OPERAÇÕES
  // ===================================================

  const [diarioAberto, setDiarioAberto] = useState(false);

  const [confirmacao, setConfirmacao] =
    useState(null);

  const [ocupado, setOcupado] =
    useState(false);

  const [erroAcao, setErroAcao] =
    useState("");

  const [mensagem, setMensagem] =
    useState("");

  const executando = useRef(false);

  // ===================================================
  // AUTENTICAÇÃO
  // ===================================================

  useEffect(() => {
    return onAuthStateChanged(
      auth,

      conta => {
        setUsuario(conta);

        setEstado(null);

        setSelecionadoBusca(null);

        setSelecionadoLista(null);

        setConfirmacao(null);

        setBuscaGeral("");

        setBuscaLocal("");

        setMensagem("");

        setErroAcao("");
      },

      () => {
        setUsuario(null);

        setEstado(null);

        setConfirmacao(null);
      }
    );
  }, []);

  const uid = usuario?.uid;

  const emailVerificado =
    usuario?.emailVerified === true;

  // ===================================================
  // OBSERVAR PACIENTES E ACOMPANHAMENTOS
  // ===================================================

  useEffect(() => {
    if (
      !uid ||
      !emailVerificado
    ) {
      return;
    }

    let vivo = true;

    setEstado({
      uid,

      pacientes: [],

      pronto: false,

      erro: "",
    });

    try {
      const cancelar =
        observarPacientesRelacionados(
          uid,

          pacientes => {
            if (!vivo) return;

            setEstado({
              uid,

              pacientes,

              pronto: true,

              erro: "",
            });
          },

          erro => {
            if (!vivo) return;

            setEstado({
              uid,

              pacientes: [],

              pronto: false,

              erro:
                erro.message ||
                "Não foi possível consultar seus pacientes.",
            });
          },

          () => {
            if (!vivo) return;

            setEstado(anterior => ({
              uid,

              pacientes:
                anterior?.uid === uid

                  ? anterior.pacientes

                  : [],

              pronto: false,

              erro: "",
            }));
          }
        );

      return () => {
        vivo = false;

        cancelar();
      };

    } catch (erro) {
      if (vivo) {
        setEstado({
          uid,

          pacientes: [],

          pronto: false,

          erro:
            erro.message ||
            "Não foi possível carregar os pacientes.",
        });
      }

      return () => {
        vivo = false;
      };
    }

  }, [
    uid,

    emailVerificado,

    revisao,
  ]);

  const estadoAtual =
    estado?.uid === uid

      ? estado

      : null;

  const pronto =
    estadoAtual?.pronto === true;

  const erroBusca =
    estadoAtual?.erro || "";

  const carregando =
    Boolean(
      uid &&
      emailVerificado &&
      !pronto &&
      !erroBusca
    );

  // ===================================================
  // INTEGRAR INFORMAÇÕES DA HOME EXISTENTE
  //
  // As informações recebidas da Home são
  // complementares.
  //
  // A autorização do vínculo depende exclusivamente
  // dos registros reais consultados pelo serviço.
  // ===================================================

  const relacionados = useMemo(() => {
    const anteriores = new Map(
      (
        Array.isArray(pacientesRelacionados)

          ? pacientesRelacionados

          : []
      ).map(
        paciente => [
          paciente.uid || paciente.id,

          paciente,
        ]
      )
    );

    return (
      estadoAtual?.pacientes || []
    ).map(paciente => {
      const anterior =
        anteriores.get(
          paciente.uid
        );

      return {
        ...paciente,

        // Preservar informações complementares
        // somente de pacientes com atendimento
        // anteriormente autorizado.

        idade:
          paciente.atendimentoAceito

            ? anterior?.idade

            : null,

        genero:
          paciente.atendimentoAceito

            ? anterior?.genero

            : null,

        triagemCompartilhada:
          paciente.atendimentoAceito &&
          anterior?.triagemCompartilhada === true,
      };
    });

  }, [
    estadoAtual,

    pacientesRelacionados,
  ]);

  // ===================================================
  // BUSCA GERAL
  // ===================================================

  const resultados = useMemo(() => {
    const termo =
      normalizar(buscaGeral);

    if (
      termo.length < 2 ||
      !pronto
    ) {
      return [];
    }

    return relacionados

      .filter(
        paciente =>
          (
            paciente.atendimentoAceito ||
            paciente.vinculoAtivo ||
            paciente.vinculoPendente
          ) &&
          normalizar(paciente.nome)
            .includes(termo)
      )

      .slice(0, 15);

  }, [
    buscaGeral,

    relacionados,

    pronto,
  ]);

  // ===================================================
  // FILTRO DA ABA SELECIONADA
  // ===================================================

  const abaAtual =
    ABAS.find(
      item => item.id === aba
    ) || ABAS[0];

  const listaDaAba = useMemo(() => {
    const termo =
      normalizar(buscaLocal);

    return relacionados.filter(
      paciente =>
        paciente.status === aba &&
        normalizar(paciente.nome)
          .includes(termo)
    );

  }, [
    relacionados,

    aba,

    buscaLocal,
  ]);

  const paginacaoPacientes =
    usePaginacao(
      listaDaAba,
      `${aba}|${buscaLocal}`
    );

  // ===================================================
  // PACIENTE SELECIONADO
  //
  // Armazenamos somente o UID.
  // Assim o perfil é atualizado quando o vínculo
  // muda no Firestore.
  // ===================================================

  const pacienteDaBusca =
    relacionados.find(
      paciente =>
        paciente.uid === selecionadoBusca
    ) || null;

  const pacienteDaLista =
    listaDaAba.find(
      paciente =>
        paciente.uid === selecionadoLista
    ) ||

    listaDaAba[0] ||

    null;

  const pacienteAtual =
    pronto

      ? pacienteDaBusca ||
        pacienteDaLista

      : null;

  function escolherDaBusca(paciente) {
    setSelecionadoBusca(
      paciente.uid
    );

    setSelecionadoLista(null);

    setBuscaGeral("");

    setMensagem("");

    setErroAcao("");
  }

  function escolherDaLista(paciente) {
    setSelecionadoBusca(null);

    setSelecionadoLista(
      paciente.uid
    );

    setMensagem("");

    setErroAcao("");
  }

  function trocarAba(novaAba) {
    setAba(novaAba);

    setBuscaLocal("");

    setSelecionadoBusca(null);

    setSelecionadoLista(null);

    setMensagem("");

    setErroAcao("");
  }

  function recarregar() {
    setRevisao(
      atual => atual + 1
    );
  }

  // ===================================================
  // PERMISSÕES DE ACOMPANHAMENTO
  // ===================================================

  const acompanhamento =
    pacienteAtual?.acompanhamento;

  const permissoes =
    permissoesAcompanhamento(
      acompanhamento,
      uid
    );

  const podeSolicitar =
    pronto &&
    Boolean(pacienteAtual) &&
    pacienteAtual.identidadeDisponivel &&
    pacienteAtual.atendimentoAceito &&
    Boolean(
      pacienteAtual.agendamentoOrigemId
    ) &&
    !pacienteAtual.vinculoAtivo &&
    !pacienteAtual.vinculoPendente;

  const podeAgendar =
    pronto &&
    pacienteAtual?.vinculoAtivo === true &&
    permissoes.podeAgendar &&
    typeof onAgendarPaciente === "function";

  // ===================================================
  // PERMISSÕES CLÍNICAS
  //
  // Um vínculo ativo, isoladamente, não autoriza
  // acesso a triagens ou prontuários.
  //
  // A autorização efetiva continua sendo
  // validada pelas regras do Firestore.
  // ===================================================

  const atendimentoAutorizado =
    pronto &&
    pacienteAtual?.atendimentoAceito === true;

  const podeTriagem =
    atendimentoAutorizado &&
    pacienteAtual?.triagemCompartilhada === true &&
    typeof onAbrirTriagem === "function";

  const podeHistorico =
    atendimentoAutorizado &&
    typeof onAbrirHistorico === "function";

  const podeProntuario =
    atendimentoAutorizado &&
    typeof onAbrirProntuario === "function";

  // ===================================================
  // VALIDAR OPERAÇÕES
  // ===================================================

  function operacaoPermitida(
    acao,
    paciente
  ) {
    if (
      !pronto ||
      !paciente ||
      auth.currentUser?.uid !== uid
    ) {
      return false;
    }

    const autorizacoes =
      permissoesAcompanhamento(
        paciente.acompanhamento,

        uid
      );

    if (acao === "solicitar") {
      return (
        paciente.identidadeDisponivel &&
        paciente.atendimentoAceito &&
        Boolean(
          paciente.agendamentoOrigemId
        ) &&
        !paciente.vinculoAtivo &&
        !paciente.vinculoPendente
      );
    }

    return Boolean({
      aceitar:
        autorizacoes.podeAceitar &&
        paciente.identidadeDisponivel,

      recusar:
        autorizacoes.podeRecusar,

      cancelar:
        autorizacoes.podeCancelar,

      encerrar:
        autorizacoes.podeEncerrar,

    }[acao]);
  }

  // ===================================================
  // ABRIR E FECHAR CONFIRMAÇÃO
  // ===================================================

  function abrirConfirmacao(acao) {
    if (
      ocupado ||
      !operacaoPermitida(
        acao,
        pacienteAtual
      )
    ) {
      return;
    }

    setErroAcao("");

    setMensagem("");

    setConfirmacao({
      acao,

      pacienteUid:
        pacienteAtual.uid,

      acompanhamentoId:
        pacienteAtual.acompanhamentoId,

      nome:
        pacienteAtual.nome,
    });
  }

  function fecharConfirmacao() {
    if (executando.current) {
      return;
    }

    setConfirmacao(null);

    setErroAcao("");
  }

  const pacienteConfirmacao =
    confirmacao

      ? relacionados.find(
          paciente =>
            paciente.uid ===
              confirmacao.pacienteUid
        )

      : null;

  const confirmacaoValida =
    Boolean(confirmacao) &&
    Boolean(pacienteConfirmacao) &&
    pacienteConfirmacao.acompanhamentoId ===
      confirmacao.acompanhamentoId &&
    operacaoPermitida(
      confirmacao.acao,

      pacienteConfirmacao
    );

  // ===================================================
  // EXECUTAR OPERAÇÃO DE ACOMPANHAMENTO
  // ===================================================

  async function executarAcao() {
    if (
      executando.current ||
      !confirmacaoValida
    ) {
      return;
    }

    const {
      acao,
    } = confirmacao;

    const paciente =
      pacienteConfirmacao;

    executando.current = true;

    setOcupado(true);

    setErroAcao("");

    setMensagem("");

    try {
      if (acao === "solicitar") {
        await solicitarAcompanhamentoPsicologo(
          paciente.uid,

          paciente.agendamentoOrigemId
        );

      } else {
        const operacoes = {
          aceitar:
            aceitarAcompanhamento,

          recusar:
            recusarAcompanhamento,

          cancelar:
            cancelarAcompanhamento,

          encerrar:
            encerrarAcompanhamento,
        };

        await operacoes[acao](
          paciente.acompanhamentoId
        );
      }

      if (
        auth.currentUser?.uid !== uid
      ) {
        return;
      }

      const mensagens = {
        solicitar:
          "Solicitação enviada ao paciente.",

        aceitar:
          "Acompanhamento iniciado com sucesso.",

        recusar:
          "Solicitação recusada.",

        cancelar:
          "Solicitação cancelada.",

        encerrar:
          "Acompanhamento encerrado. O histórico foi preservado.",
      };

      setConfirmacao(null);

      setMensagem(
        mensagens[acao]
      );

      setSelecionadoBusca(null);

      setSelecionadoLista(
        paciente.uid
      );

      setBuscaLocal("");

      if (acao === "solicitar") {
        setAba("solicitacoes");

      } else if (acao === "aceitar") {
        setAba("acompanhamento");

      } else {
        setAba("recentes");
      }

    } catch (erro) {
      if (
        auth.currentUser?.uid === uid
      ) {
        setErroAcao(
          erro.message ||
          "Não foi possível concluir esta operação."
        );
      }

    } finally {
      executando.current = false;

      setOcupado(false);
    }
  }

  // ===================================================
  // INTERFACE PRINCIPAL
  // ===================================================

  return (
    <section
      className="pp-pagina"

      aria-label="Meus Pacientes"
    >

      <div className="pp-painel">

        {/* =============================================
            BUSCA GERAL
            ============================================= */}

        <section
          className="pp-busca-global"

          aria-label="Buscar paciente vinculado"
        >

          <div className="pp-busca-apresentacao">

            <span className="pp-busca-simbolo">

              <IconePP
                nome="search"

                tamanho={23}
              />

            </span>

            <div>

              <h3>
                Buscar paciente vinculado
              </h3>

              <p>
                Pesquise pacientes com atendimentos
                autorizados ou vínculos de acompanhamento.
              </p>

            </div>

          </div>

          <div className="pp-busca-direita">

            <label className="pp-campo pp-campo--geral">

              <IconePP
                nome="search"

                tamanho={18}
              />

              <input
                type="search"

                aria-label="Buscar paciente vinculado por nome"

                placeholder="Buscar entre seus pacientes..."

                value={buscaGeral}

                onChange={evento =>
                  setBuscaGeral(
                    evento.target.value
                  )
                }

                disabled={!pronto}

                autoComplete="off"
              />

            </label>

            {usuario === null && (

              <p className="pp-feedback">
                Faça login para pesquisar.
              </p>

            )}

            {usuario &&
              !emailVerificado && (

                <p className="pp-feedback pp-feedback--erro">
                  Confirme seu e-mail.
                </p>

              )}

            {normalizar(buscaGeral).length >= 2 &&
              pronto && (

                <div
                  className="pp-resultados"

                  aria-live="polite"
                >

                  {resultados.length > 0 ? (

                    resultados.map(
                      paciente => (

                        <button
                          key={paciente.uid}

                          type="button"

                          onClick={() =>
                            escolherDaBusca(
                              paciente
                            )
                          }
                        >

                          <Avatar
                            nome={paciente.nome}
                          />

                          <span>

                            <strong>
                              {paciente.nome}
                            </strong>

                            <small>
                              {statusPaciente(
                                paciente
                              )}
                            </small>

                          </span>

                          <IconePP
                            nome="arrow"

                            tamanho={16}
                          />

                        </button>

                      )
                    )

                  ) : (

                    <p className="pp-estado">
                      Nenhum paciente encontrado
                      com esse nome.
                    </p>

                  )}

                </div>

              )}

          </div>

        </section>

        {/* =============================================
            CONTEÚDO
            ============================================= */}

        <div className="pp-conteudo">

          <div className="pp-secao-titulo">

            <IconePP
              nome="users"

              tamanho={21}
            />

            <h3>
              Meus Pacientes
            </h3>

            <button
              type="button"

              className="pp-atualizar"

              aria-label="Atualizar pacientes"

              title="Atualizar pacientes"

              disabled={
                !uid ||
                !emailVerificado ||
                ocupado
              }

              onClick={recarregar}
            >

              <IconePP
                nome="refresh"

                tamanho={18}
              />

            </button>

          </div>

          {/* MENSAGEM DE SUCESSO */}

          {mensagem && (

            <div
              className="pp-feedback-acao pp-feedback-acao--sucesso"

              role="status"
            >

              <IconePP
                nome="check"

                tamanho={18}
              />

              <span>
                {mensagem}
              </span>

            </div>

          )}

          {/* ERROS DE CONSULTA */}

          {erroBusca && (

            <div
              className="pp-feedback-acao pp-feedback-acao--erro"

              role="alert"
            >

              <IconePP nome="info" />

              <div>

                <strong>
                  Não foi possível consultar seus pacientes.
                </strong>

                <p>
                  {erroBusca}
                </p>

                <button
                  type="button"

                  className="pp-btn pp-btn-secundario"

                  onClick={recarregar}
                >
                  Tentar novamente
                </button>

              </div>

            </div>

          )}

          {/* ===========================================
              ABAS
              =========================================== */}

          <div
            className="pp-abas"

            role="group"

            aria-label="Categorias de pacientes"
          >

            {ABAS.map(item => {
              const total =
                relacionados.filter(
                  paciente =>
                    paciente.status === item.id
                ).length;

              return (

                <button
                  key={item.id}

                  type="button"

                  aria-pressed={
                    aba === item.id
                  }

                  className={
                    aba === item.id

                      ? "ativo"

                      : ""
                  }

                  onClick={() =>
                    trocarAba(
                      item.id
                    )
                  }
                >

                  <IconePP
                    nome={item.icone}

                    tamanho={16}
                  />

                  <span>
                    {item.titulo}
                  </span>

                  <span className="pp-contador">
                    {pronto ? total : "—"}
                  </span>

                </button>

              );
            })}

          </div>

          {/* ===========================================
              BARRA DA ABA
              =========================================== */}

          <div className="pp-barra-aba">

            <div>

              <h4>
                {abaAtual.titulo}
              </h4>

              <p>
                {abaAtual.subtitulo}
              </p>

            </div>

            <label className="pp-campo pp-campo--local">

              <IconePP
                nome="search"

                tamanho={16}
              />

              <input
                type="search"

                aria-label={`Buscar em ${abaAtual.titulo}`}

                placeholder={`Buscar em ${abaAtual.titulo.toLowerCase()}...`}

                value={buscaLocal}

                disabled={!pronto}

                onChange={evento =>
                  setBuscaLocal(
                    evento.target.value
                  )
                }
              />

            </label>

          </div>

          {/* ===========================================
              COLUNAS
              =========================================== */}

          <div className="pp-colunas">

            {/* LISTA DE PACIENTES */}

            <div
              className="pp-lista"

              aria-label="Lista da categoria"
            >

              {carregando ? (

                <div
                  className="pp-vazio"

                  role="status"
                >

                  <span className="pp-vazio-simbolo">

                    <IconePP
                      nome="clock"

                      tamanho={26}
                    />

                  </span>

                  <strong>
                    Consultando seus pacientes
                  </strong>

                  <p>
                    Verificando seus atendimentos
                    e vínculos com segurança.
                  </p>

                </div>

              ) : !pronto ? (

                <div className="pp-vazio">

                  <span className="pp-vazio-simbolo">

                    <IconePP
                      nome="lock"

                      tamanho={26}
                    />

                  </span>

                  <strong>
                    Consulta indisponível
                  </strong>

                  <p>
                    Confirme sua sessão e tente novamente.
                  </p>

                </div>

              ) : (

                <>

                  {/* RESULTADO DA BUSCA GERAL */}

                  {pacienteDaBusca && (

                    <div className="pp-resultado-selecionado">

                      <span className="pp-lista-legenda">
                        Resultado da busca geral
                      </span>

                      <button
                        type="button"

                        className="pp-item selecionado"

                        onClick={() =>
                          escolherDaBusca(
                            pacienteDaBusca
                          )
                        }
                      >

                        <Avatar
                          nome={
                            pacienteDaBusca.nome
                          }
                        />

                        <span className="pp-item-textos">

                          <strong>
                            {pacienteDaBusca.nome}
                          </strong>

                          <small>
                            {statusPaciente(
                              pacienteDaBusca
                            )}
                          </small>

                        </span>

                        <IconePP
                          nome="arrow"

                          tamanho={18}
                        />

                      </button>

                      <button
                        type="button"

                        className="pp-limpar"

                        onClick={() =>
                          setSelecionadoBusca(null)
                        }
                      >
                        Fechar resultado
                      </button>

                    </div>

                  )}

                  {/* PACIENTES DA ABA */}

                  {listaDaAba.length > 0 ? (

                    paginacaoPacientes.itens.map(
                      paciente => {
                        const selecionado =
                          !pacienteDaBusca &&
                          pacienteAtual?.uid ===
                            paciente.uid;

                        const conviteRecebido =
                          paciente.vinculoPendente &&
                          paciente.acompanhamento
                            ?.destinatarioUid === uid;

                        return (

                          <button
                            key={paciente.uid}

                            type="button"

                            className={`pp-item ${
                              selecionado

                                ? "selecionado"

                                : ""
                            }`}

                            aria-pressed={selecionado}

                            onClick={() =>
                              escolherDaLista(
                                paciente
                              )
                            }
                          >

                            <Avatar
                              nome={paciente.nome}
                            />

                            <span className="pp-item-textos">

                              <strong>
                                {paciente.nome}
                              </strong>

                              <small>
                                {statusPaciente(
                                  paciente
                                )}
                              </small>

                            </span>

                            {conviteRecebido && (

                              <span
                                className="pp-ponto-pendente"

                                title="Nova solicitação de acompanhamento"
                              />

                            )}

                            <IconePP
                              nome="arrow"

                              tamanho={18}
                            />

                          </button>

                        );
                      }
                    )

                  ) : !pacienteDaBusca ? (

                    <div className="pp-vazio">

                      <span className="pp-vazio-simbolo">

                        <IconePP
                          nome={
                            abaAtual.icone
                          }

                          tamanho={26}
                        />

                      </span>

                      <strong>
                        Nenhum paciente nesta categoria
                      </strong>

                      <p>
                        {aba === "acompanhamento"

                          ? "Os pacientes com acompanhamento ativo aparecerão aqui."

                          : aba === "solicitacoes"

                            ? "As solicitações de acompanhamento e os atendimentos pendentes aparecerão aqui."

                            : "Os pacientes com atendimentos confirmados ou concluídos aparecerão aqui."}
                      </p>

                    </div>

                  ) : null}

                  <Paginacao
                    controle={paginacaoPacientes}
                    rotulo="pacientes"
                  />

                </>

              )}

            </div>

            {/* =========================================
                PERFIL DO PACIENTE
                ========================================= */}

            <aside
              className="pp-perfil"

              aria-label="Perfil do paciente selecionado"
            >

              {!pacienteAtual ? (

                <div className="pp-perfil-sem-selecao">

                  <span className="pp-vazio-simbolo">

                    <IconePP
                      nome="users"

                      tamanho={26}
                    />

                  </span>

                  <strong>
                    Selecione um paciente
                  </strong>

                  <p>
                    Utilize a busca acima ou escolha
                    um paciente da lista.
                  </p>

                </div>

              ) : (

                <>

                  {/* CABEÇALHO DO PERFIL */}

                  <div className="pp-perfil-cabecalho">

                    <Avatar
                      nome={pacienteAtual.nome}

                      grande
                    />

                    <div className="pp-perfil-nome">

                      <h3>
                        {pacienteAtual.nome}
                      </h3>

                      <span
                        className={`pp-status ${
                          pacienteAtual.vinculoAtivo

                            ? "pp-status--ativo"

                            : pacienteAtual.vinculoPendente

                              ? "pp-status--pendente"

                              : ""
                        }`}
                      >

                        {pacienteAtual.vinculoAtivo && (

                          <i />

                        )}

                        {statusPaciente(
                          pacienteAtual
                        )}

                      </span>

                    </div>

                  </div>

                  {/* IDENTIDADE INDISPONÍVEL */}

                  {!pacienteAtual.identidadeDisponivel && (

                    <div className="pp-aviso pp-aviso-identidade">

                      <IconePP
                        nome="info"

                        tamanho={17}
                      />

                      <span>
                        Não foi possível confirmar o nome
                        deste paciente. Atualize a consulta
                        antes de iniciar ou aceitar um vínculo.
                      </span>

                    </div>

                  )}

                  {/* INFORMAÇÕES DO PACIENTE */}

                  <div className="pp-dados">

                    <InfoPerfil
                      icone="users"

                      rotulo="Idade"

                      valor={
                        pacienteAtual.idade

                          ? `${pacienteAtual.idade} anos`

                          : "—"
                      }
                    />

                    <InfoPerfil
                      icone="users"

                      rotulo="Gênero"

                      valor={
                        pacienteAtual.genero ||
                        "—"
                      }
                    />

                    <InfoPerfil
                      icone="calendar"

                      rotulo="Última sessão"

                      valor={
                        pacienteAtual.ultimaSessao ||
                        "—"
                      }
                    />

                    <InfoPerfil
                      icone="calendar"

                      rotulo="Próxima sessão"

                      valor={
                        pacienteAtual.proximaSessao ||
                        "—"
                      }
                    />

                  </div>

                  {/* ===================================
                      ACOMPANHAMENTO ATIVO
                      =================================== */}

                  {pacienteAtual.vinculoAtivo && (

                    <section className="pp-vinculo pp-vinculo--ativo">

                      <div className="pp-vinculo-topo">

                        <span className="pp-vinculo-icone">

                          <IconePP
                            nome="heart"

                            tamanho={23}
                          />

                        </span>

                        <div>

                          <h4>
                            Acompanhamento psicológico
                          </h4>

                          <p>
                            Você é o psicólogo de
                            referência deste paciente.
                          </p>

                        </div>

                      </div>

                      <div className="pp-vinculo-dados">

                        <div>

                          <small>
                            Início do acompanhamento
                          </small>

                          <strong>
                            {formatarData(
                              acompanhamento?.aceitoEm
                            )}
                          </strong>

                        </div>

                        <div>

                          <small>
                            Sessões concluídas consultadas
                          </small>

                          <strong>
                            {pacienteAtual.totalAtendimentos}
                          </strong>

                        </div>

                      </div>

                      <button
                        type="button"

                        className="pp-btn pp-btn-primario pp-btn-agendar"

                        disabled={
                          !podeAgendar ||
                          ocupado
                        }

                        title={
                          podeAgendar

                            ? "Propor nova sessão ao paciente"

                            : "Integração do agendamento profissional ainda indisponível"
                        }

                        onClick={() => {
                          if (podeAgendar) {
                            onAgendarPaciente(
                              pacienteAtual
                            );
                          }
                        }}
                      >

                        <IconePP
                          nome="calendarPlus"

                          tamanho={19}
                        />

                        Agendar próxima sessão

                      </button>

                      <small className="pp-vinculo-observacao">
                        O paciente deverá confirmar a
                        proposta de agendamento.
                      </small>

                    </section>

                  )}

                  {/* ===================================
                      SOLICITAÇÃO DE ACOMPANHAMENTO
                      =================================== */}

                  {pacienteAtual.vinculoPendente && (

                    <section className="pp-vinculo pp-vinculo--pendente">

                      <div className="pp-vinculo-topo">

                        <span className="pp-vinculo-icone">

                          <IconePP
                            nome="clock"

                            tamanho={23}
                          />

                        </span>

                        <div>

                          <h4>

                            {permissoes.podeAceitar

                              ? "Solicitação recebida"

                              : "Solicitação enviada"}

                          </h4>

                          <p>

                            {permissoes.podeAceitar

                              ? "O paciente deseja iniciar um acompanhamento psicológico com você."

                              : "Aguardando a resposta do paciente para estabelecer o vínculo."}

                          </p>

                        </div>

                      </div>

                      <div className="pp-vinculo-dados">

                        <div>

                          <small>
                            Data da solicitação
                          </small>

                          <strong>
                            {formatarData(
                              acompanhamento?.criadoEm
                            )}
                          </strong>

                        </div>

                        <div>

                          <small>
                            Solicitado por
                          </small>

                          <strong>

                            {acompanhamento?.solicitadoPor ===
                              "psicologo"

                              ? "Você"

                              : "Paciente"}

                          </strong>

                        </div>

                      </div>

                      <div className="pp-vinculo-acoes">

                        {permissoes.podeAceitar && (

                          <button
                            type="button"

                            className="pp-btn pp-btn-primario"

                            disabled={
                              ocupado ||
                              !pacienteAtual.identidadeDisponivel
                            }

                            onClick={() =>
                              abrirConfirmacao(
                                "aceitar"
                              )
                            }
                          >

                            <IconePP
                              nome="check"

                              tamanho={18}
                            />

                            Aceitar acompanhamento

                          </button>

                        )}

                        {permissoes.podeRecusar && (

                          <button
                            type="button"

                            className="pp-btn pp-btn-secundario"

                            disabled={ocupado}

                            onClick={() =>
                              abrirConfirmacao(
                                "recusar"
                              )
                            }
                          >
                            Recusar
                          </button>

                        )}

                        {permissoes.podeCancelar && (

                          <button
                            type="button"

                            className="pp-btn pp-btn-contorno-perigo"

                            disabled={ocupado}

                            onClick={() =>
                              abrirConfirmacao(
                                "cancelar"
                              )
                            }
                          >
                            Cancelar solicitação
                          </button>

                        )}

                      </div>

                    </section>

                  )}

                  {/* ===================================
                      ATENDIMENTO PENDENTE
                      =================================== */}

                  {pacienteAtual.atendimentoPendente && (

                    <div className="pp-aviso pp-aviso-atendimento">

                      <IconePP
                        nome="calendar"

                        tamanho={19}
                      />

                      <span>

                        {pacienteAtual.atendimentoPendente
                          .solicitadoPor === "psicologo"

                          ? "Existe uma proposta de atendimento aguardando a confirmação do paciente."

                          : "Existe uma solicitação de atendimento pendente. Consulte a área de agendamentos."}

                      </span>

                    </div>

                  )}

                  {/* ===================================
                      FUNCIONALIDADES CLÍNICAS
                      =================================== */}

                  {pacienteAtual.vinculoAtivo === true && (
                    <div className="pp-diario-linha">
                      <button
                        type="button"
                        className="pp-diario-botao"
                        onClick={() => setDiarioAberto(true)}
                      >
                        <span className="pp-diario-icone">
                          <IconePP nome="clipboard" tamanho={22} />
                        </span>

                        <span>
                          <strong>Diário Evolutivo</strong>
                          <small>
                            Registre as sessões e acompanhe a
                            evolução deste paciente.
                          </small>
                        </span>
                      </button>
                    </div>
                  )}

                  <div className="pp-recursos">

                    <CartaoRecurso
                      icone="clipboard"

                      titulo="Triagem"

                      descricao="Avaliação inicial compartilhada pelo paciente."

                      liberado={podeTriagem}

                      onClick={() =>
                        onAbrirTriagem(
                          pacienteAtual
                        )
                      }
                    />

                    <CartaoRecurso
                      icone="calendar"

                      titulo="Histórico de atendimentos"

                      descricao="Sessões realizadas e anotações autorizadas."

                      liberado={podeHistorico}

                      onClick={() =>
                        onAbrirHistorico(
                          pacienteAtual
                        )
                      }
                    />

                    <CartaoRecurso
                      icone="lock"

                      titulo="Prontuário / Registros"

                      descricao="Registros clínicos autorizados deste profissional."

                      liberado={podeProntuario}

                      onClick={() =>
                        onAbrirProntuario(
                          pacienteAtual
                        )
                      }
                    />

                  </div>

                  {/* ===================================
                      SOLICITAR NOVO ACOMPANHAMENTO
                      =================================== */}

                  {!pacienteAtual.vinculoAtivo &&
                    !pacienteAtual.vinculoPendente && (

                      <div className="pp-acompanhamento">

                        <button
                          type="button"

                          className="pp-btn-acompanhamento"

                          disabled={
                            !podeSolicitar ||
                            ocupado
                          }

                          title={
                            podeSolicitar

                              ? "Solicitar acompanhamento psicológico"

                              : "É necessário um atendimento anterior autorizado"
                          }

                          onClick={() =>
                            abrirConfirmacao(
                              "solicitar"
                            )
                          }
                        >

                          <IconePP
                            nome="users"

                            tamanho={18}
                          />

                          Solicitar acompanhamento

                        </button>

                      </div>

                    )}

                  {/* ===================================
                      AVISO DE PRIVACIDADE
                      =================================== */}

                  <div className="pp-aviso">

                    <IconePP
                      nome="info"

                      tamanho={16}
                    />

                    <span>
                      O acompanhamento não concede
                      acesso irrestrito aos registros
                      clínicos do paciente. A triagem,
                      o histórico e o prontuário
                      permanecem sujeitos às permissões
                      específicas de cada atendimento.
                    </span>

                  </div>

                  {/* ===================================
                      ENCERRAR ACOMPANHAMENTO
                      =================================== */}

                  {pacienteAtual.vinculoAtivo &&
                    permissoes.podeEncerrar && (

                      <footer className="pp-vinculo-rodape">

                        <button
                          type="button"

                          className="pp-encerrar"

                          disabled={ocupado}

                          onClick={() =>
                            abrirConfirmacao(
                              "encerrar"
                            )
                          }
                        >

                          <IconePP
                            nome="exit"

                            tamanho={18}
                          />

                          Encerrar acompanhamento

                        </button>

                      </footer>

                    )}

                </>

              )}

            </aside>

          </div>

        </div>

      </div>

      {/* =============================================
          MODAL DE CONFIRMAÇÃO
          ============================================= */}

      {diarioAberto && pacienteAtual && (
        <DiarioEvolutivo
          key={pacienteAtual.uid}
          paciente={pacienteAtual}
          onFechar={() => setDiarioAberto(false)}
        />
      )}

      {confirmacao && (

        <ModalConfirmacao
          key={`${confirmacao.acao}:${confirmacao.pacienteUid}`}

          acao={
            confirmacao.acao
          }

          paciente={
            pacienteConfirmacao || {
              nome:
                confirmacao.nome,
            }
          }

          ocupado={ocupado}

          habilitado={
            confirmacaoValida
          }

          erro={
            erroAcao ||
            (
              !confirmacaoValida &&
              !ocupado &&
              pronto

                ? "O estado desta solicitação foi alterado. Feche esta janela e confira novamente."

                : ""
            )
          }

          onFechar={
            fecharConfirmacao
          }

          onConfirmar={
            executarAcao
          }
        />

      )}

    </section>
  );
}