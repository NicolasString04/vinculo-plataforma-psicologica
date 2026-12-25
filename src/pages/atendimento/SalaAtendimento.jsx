/**
 * ELORA — SALA DE ATENDIMENTO
 * BETA 0.2.1
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  useNavigate,
  useSearchParams,
} from "react-router-dom";

import { createPortal } from "react-dom";

import AvaliacaoAtendimento from "../../components/AvaliacaoAtendimento";

import "./SalaAtendimento.css";

// =====================================================
// ÍCONES
// =====================================================

const SVG = {
  mic: (
    <>
      <rect x="9" y="2" width="6" height="13" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" />
    </>
  ),

  micOff: (
    <path d="m3 3 18 18M9 9v3a3 3 0 0 0 4.2 2.7M15 9V5a3 3 0 0 0-5.7-1.3M5 10a7 7 0 0 0 12 5.1M19 10a7 7 0 0 1-.7 3.1M12 17v5M8 22h8" />
  ),

  video: (
    <>
      <rect x="2" y="6" width="15" height="12" rx="2" />
      <path d="m17 10 5-3v10l-5-3" />
    </>
  ),

  videoOff: (
    <path d="m2 2 20 20M10 6h5a2 2 0 0 1 2 2v2l5-3v10l-5-3M17 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8" />
  ),

  phone: (
    <path d="M3 15c4-4 14-4 18 0l-3 4-4-3H10l-4 3z" />
  ),

  refresh: (
    <path d="M20 11a8 8 0 0 0-14-5L3 9M3 3v6h6M4 13a8 8 0 0 0 14 5l3-3M21 21v-6h-6" />
  ),

  expand: (
    <path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5" />
  ),

  minimize: (
    <path d="M8 8H3V3M16 8h5V3M3 21v-5h5M21 21v-5h-5" />
  ),

  maximize: (
    <path d="M3 9V3h6M15 3h6v6M3 15v6h6M21 15v6h-6" />
  ),

  message: (
    <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.7-.3-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 1 1 21 11.5Z" />
  ),

  send: (
    <path d="m22 2-7 20-4-9-9-4 20-7ZM11 13 22 2" />
  ),

  pen: (
    <path d="m4 20 4-.8L20 7a2 2 0 0 0-3-3L5 16z" />
  ),

  shield: (
    <>
      <path d="M12 2 21 6v6c0 5-4 9-9 10-5-1-9-5-9-10V6z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),

  close: (
    <path d="m5 5 14 14M19 5 5 19" />
  ),

  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-5 3-8 8-8s8 3 8 8" />
    </>
  ),

  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l4 2" />
    </>
  ),

  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7h.01" />
    </>
  ),

  check: (
    <path d="m5 12 5 5L20 7" />
  ),

  logout: (
    <path d="M10 17l5-5-5-5M15 12H3M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
  ),

  lock: (
    <>
      <rect x="5" y="10" width="14" height="12" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </>
  ),

  file: (
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8ZM14 2v6h6M8 13h8M8 17h8" />
  ),

  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 17h.01" />
    </>
  ),
};

function Icon({ name, size = 19 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {SVG[name]}
    </svg>
  );
}

// =====================================================
// CONFIGURAÇÕES E UTILITÁRIOS
// =====================================================

const MAX_ANOTACOES = 10000;
const INTERVALO_AUTOSAVE = 3000;

const STATUS_TERMINAIS = [
  "concluido",
  "cancelado",
  "recusado",
];

const DADOS_DEMO = {
  id: "demo",
  pacienteNome: "Paciente de demonstração",
  psicologoNome: "Psicóloga de demonstração",
  duracao: 50,
  modalidade: "online",
};

function duracaoTexto(segundos) {
  const minutos = String(
    Math.floor(segundos / 60)
  ).padStart(2, "0");

  const restante = String(
    segundos % 60
  ).padStart(2, "0");

  return `${minutos}:${restante}`;
}

function pararTracks(stream) {
  stream?.getTracks?.().forEach((track) => {
    track.stop();
  });
}

function criarStreamEnvio(
  stream,
  micAtivo,
  cameraAtiva
) {
  if (!stream) {
    return null;
  }

  const faixas = [];

  if (micAtivo) {
    faixas.push(
      ...stream.getAudioTracks().filter(
        (track) => track.readyState === "live"
      )
    );
  }

  if (cameraAtiva) {
    faixas.push(
      ...stream.getVideoTracks().filter(
        (track) => track.readyState === "live"
      )
    );
  }

  return new MediaStream(faixas);
}

function tamanhoAnotacoes({ rascunho, observacoes }) {
  const partes = [];

  if (rascunho.trim()) {
    partes.push(
      "RASCUNHO DO ATENDIMENTO\n" +
      rascunho.trim()
    );
  }

  if (observacoes.trim()) {
    partes.push(
      "OBSERVAÇÕES PROFISSIONAIS\n" +
      observacoes.trim()
    );
  }

  return Math.max(
    rascunho.length + observacoes.length,
    partes.join("\n\n").length
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export function SalaAtendimento({
  perfil = "paciente",
  atendimento = DADOS_DEMO,
  streamRemoto = null,
  mensagensExternas = null,
  onEnviarMensagem = null,
  onSalvarNotas = null,
  onMidiaLocal = null,
  onEncerrarConexao = null,
  onFinalizarAtendimento = null,
  statusAtendimento = null,
  estadoConexao = "aguardando",
  midiaRemota = null,
  onDiagnostico = null,
  midiaPermitida = true,
  mensagemAcesso = "",
  notasIniciais = null,
  avaliacaoDisponivel = false,
  onFechar,
}) {
  const navigate = useNavigate();

  const profissional =
    perfil === "psicologo";

  const demonstracao =
    atendimento.id === "demo";

  const statusAtual =
    statusAtendimento ||
    atendimento.status ||
    null;

  const statusTerminal =
    STATUS_TERMINAIS.includes(statusAtual);

  const nomeRemoto = profissional
    ? atendimento.pacienteNome
    : atendimento.psicologoNome;

  // ===================================================
  // REFERÊNCIAS
  // ===================================================

  const videoLocalRef = useRef(null);
  const videoRemotoRef = useRef(null);
  const janelaRef = useRef(null);
  const midiaRef = useRef(null);
  const capturaPendenteRef = useRef(null);
  const chatFimRef = useRef(null);
  const cameraModoRef = useRef("user");

  const montadoRef = useRef(true);
  const geracaoMidiaRef = useRef(0);
  const preparandoRef = useRef(false);
  const encerradaRef = useRef(false);
  const finalizandoRef = useRef(false);
  const saindoRef = useRef(false);

  // Avaliações.

  const avaliacaoExibidaRef = useRef(false);

  const [avaliacaoAberta, setAvaliacaoAberta] =
    useState(false);

  const [avaliacaoEnviada, setAvaliacaoEnviada] =
    useState(false);

  // Controle de salvamento.

  const enviandoRef = useRef(false);
  const salvamentoRef = useRef(null);
  const versaoLocalRef = useRef(0);
  const versaoSalvaRef = useRef(0);

  const revisaoRef = useRef(
    notasIniciais?.revisao ?? 0
  );

  const notasRef = useRef({
    rascunho: notasIniciais?.rascunho || "",
    observacoes: notasIniciais?.observacoes || "",
  });

  const acessoMidiaRef = useRef(
    midiaPermitida && !statusTerminal
  );

  // Estados de mídia.

  const [midiaPronta, setMidiaPronta] = useState(false);
  const [preparando, setPreparando] = useState(false);
  const [micAtivo, setMicAtivo] = useState(false);
  const [cameraAtiva, setCameraAtiva] = useState(false);
  const [versaoMidia, setVersaoMidia] = useState(0);
  const [painelMobile, setPainelMobile] = useState(false);
  const [diagnostico, setDiagnostico] = useState(null);
  const [erroPrevia, setErroPrevia] = useState("");
  const [cameraModo, setCameraModo] = useState("user");
  const [erroMidia, setErroMidia] = useState("");
  const [erroReproducaoRemota, setErroReproducaoRemota] = useState("");

  const [ampliada, setAmpliada] = useState(false);
  const [telaCheia, setTelaCheia] = useState(false);
  const [abaLateral, setAbaLateral] = useState("chat");

  // Encerramento.

  const [encerrada, setEncerrada] =
    useState(false);

  const [atendimentoFinalizado, setAtendimentoFinalizado] =
    useState(false);

  const [finalizando, setFinalizando] = useState(false);
  const [saindo, setSaindo] = useState(false);

  const [confirmarFinalizacao, setConfirmarFinalizacao] =
    useState(false);

  const [motivoEncerramento, setMotivoEncerramento] =
    useState("");

  const [segundos, setSegundos] = useState(0);

  const [erroFinalizacao, setErroFinalizacao] =
    useState("");

  const [rascunhoConfirmado, setRascunhoConfirmado] =
    useState(false);

  // Chat.

  const [texto, setTexto] = useState("");
  const [chatLocal, setChatLocal] = useState([]);
  const [enviando, setEnviando] = useState(false);

  // Anotações profissionais.

  const [notas, setNotas] = useState(notasRef.current);

  const [notasAlteradas, setNotasAlteradas] =
    useState(false);

  const [salvandoNotas, setSalvandoNotas] =
    useState(false);

  const [erroSalvamento, setErroSalvamento] =
    useState("");

  const [mensagemNotas, setMensagemNotas] = useState(
    notasIniciais?.revisao > 0
      ? "Último rascunho recuperado."
      : ""
  );

  // ===================================================
  // ESTADOS DERIVADOS
  // ===================================================

  const { rascunho, observacoes } = notas;

  const mensagens = Array.isArray(mensagensExternas)
    ? mensagensExternas
    : chatLocal;

  const salaEncerrada =
    encerrada || statusTerminal;

  const finalizado =
    atendimentoFinalizado ||
    statusAtual === "concluido";

  const midiaBloqueada =
    !midiaPermitida ||
    salaEncerrada ||
    finalizando ||
    saindo;

  const editorBloqueado =
    salaEncerrada ||
    finalizando ||
    saindo ||
    confirmarFinalizacao;

  const podeFinalizar = Boolean(
    profissional &&
    !demonstracao &&
    !salaEncerrada &&
    typeof onFinalizarAtendimento === "function"
  );

  const conectada = Boolean(
    midiaPermitida &&
    !salaEncerrada &&
    estadoConexao === "conectado"
  );

  const videoRemotoAtivo = Boolean(
    conectada && midiaRemota?.video !== false &&
    streamRemoto?.getVideoTracks?.().some(
      (track) =>
        track.readyState === "live" &&
        !track.muted
    )
  );

  const audioRemotoAtivo = Boolean(
    conectada && midiaRemota?.audio !== false &&
    streamRemoto?.getAudioTracks?.().some(
      (track) =>
        track.readyState === "live" &&
        !track.muted
    )
  );

  const tamanhoTotalNotas =
    tamanhoAnotacoes(notas);

  const notasExcedidas =
    tamanhoTotalNotas > MAX_ANOTACOES;

  // ===================================================
  // CONTROLE DE MONTAGEM
  // ===================================================

  useEffect(() => {
    montadoRef.current = true;

    return () => {
      montadoRef.current = false;

      geracaoMidiaRef.current += 1;

      pararTracks(midiaRef.current);
      pararTracks(capturaPendenteRef.current);
      capturaPendenteRef.current = null;

      midiaRef.current = null;
    };
  }, []);

  // Controle da sessão durante a chamada.

  useEffect(() => {
    const ativa =
      conectada && !demonstracao;

    window.dispatchEvent(
      new CustomEvent("elora:chamada", {
        detail: { ativa },
      })
    );

    return () => {
      window.dispatchEvent(
        new CustomEvent("elora:chamada", {
          detail: { ativa: false },
        })
      );
    };
  }, [conectada, demonstracao]);

  // ===================================================
  // ENCERRAR DISPOSITIVOS E CONEXÃO
  // ===================================================

  const pararDispositivos = useCallback(() => {
    geracaoMidiaRef.current += 1;

    pararTracks(midiaRef.current);
    pararTracks(capturaPendenteRef.current);
    capturaPendenteRef.current = null;

    midiaRef.current = null;

    if (videoLocalRef.current) {
      videoLocalRef.current.srcObject = null;
    }

    if (montadoRef.current) {
      setMidiaPronta(false);
      setMicAtivo(false);
      setCameraAtiva(false);
      setErroPrevia("");
      setVersaoMidia(v => v + 1);
    }
  }, []);

  const pararMidia = useCallback(() => {
    pararDispositivos();

    if (videoRemotoRef.current) {
      videoRemotoRef.current.srcObject = null;
    }

    try {
      onEncerrarConexao?.();

    } catch {
      if (montadoRef.current) {
        setErroMidia(
          "Não foi possível confirmar o encerramento da conexão."
        );
      }
    }
  }, [
    pararDispositivos,
    onEncerrarConexao,
  ]);

  useEffect(() => {
    acessoMidiaRef.current =
      midiaPermitida && !salaEncerrada;

    if (!acessoMidiaRef.current) {
      pararMidia();
    }
  }, [
    midiaPermitida,
    salaEncerrada,
    pararMidia,
  ]);

  // ===================================================
  // TELA CHEIA
  // ===================================================

  const sairTelaCheia = useCallback(() => {
    if (
      document.fullscreenElement ===
      janelaRef.current
    ) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // ===================================================
  // ENCERRAMENTO DEFINITIVO
  // ===================================================

  const encerrarLocalmente = useCallback(
    (motivo, definitivo = false) => {
      setMotivoEncerramento(motivo);

      setConfirmarFinalizacao(false);

      if (definitivo) {
        setAtendimentoFinalizado(true);
      }

      if (encerradaRef.current) return;

      encerradaRef.current = true;

      acessoMidiaRef.current = false;

      pararMidia();

      setEncerrada(true);

      sairTelaCheia();
    },
    [
      pararMidia,
      sairTelaCheia,
    ]
  );

  useEffect(() => {
    if (
      demonstracao ||
      !statusTerminal
    ) {
      return;
    }

    const motivos = {
      concluido:
        "O atendimento foi concluído definitivamente.",

      cancelado:
        "Este atendimento foi cancelado.",

      recusado:
        "Este atendimento foi recusado.",
    };

    encerrarLocalmente(
      motivos[statusAtual],
      statusAtual === "concluido"
    );

  }, [
    demonstracao,
    statusAtual,
    statusTerminal,
    encerrarLocalmente,
  ]);

  // ===================================================
  // ABERTURA AUTOMÁTICA DA AVALIAÇÃO
  // ===================================================

  useEffect(() => {
    if (
      demonstracao ||
      !avaliacaoDisponivel ||
      !finalizado ||
      !encerrada ||
      finalizando ||
      saindo ||
      avaliacaoExibidaRef.current
    ) {
      return;
    }

    avaliacaoExibidaRef.current = true;

    sairTelaCheia();

    setAvaliacaoAberta(true);

  }, [
    demonstracao,
    avaliacaoDisponivel,
    finalizado,
    encerrada,
    finalizando,
    saindo,
    sairTelaCheia,
  ]);

  // ===================================================
  // PROTEGER ANOTAÇÕES NÃO SALVAS
  // ===================================================

  useEffect(() => {
    if (
      !profissional ||
      demonstracao ||
      (
        !notasAlteradas &&
        !salvandoNotas &&
        !finalizando
      )
    ) {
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
  }, [
    profissional,
    demonstracao,
    notasAlteradas,
    salvandoNotas,
    finalizando,
  ]);

  // ===================================================
  // CAPTURA INDEPENDENTE DE CÂMERA E MICROFONE
  // ===================================================

  function podeAlterarMidia(g) {
    return montadoRef.current && geracaoMidiaRef.current === g &&
      acessoMidiaRef.current && !encerradaRef.current &&
      !finalizandoRef.current && !saindoRef.current;
  }

  function atualizarDispositivos(stream) {
    const ativos = stream?.getTracks().filter(t => t.readyState === "live") || [];
    midiaRef.current = ativos.length ? new MediaStream(ativos) : null;
    setMicAtivo(ativos.some(t => t.kind === "audio"));
    setCameraAtiva(ativos.some(t => t.kind === "video"));
    setMidiaPronta(ativos.length > 0);
    setVersaoMidia(v => v + 1);
  }

  function erroDispositivo(falha, tipo) {
    const nome = tipo === "video" ? "câmera" : "microfone";
    if (["NotAllowedError", "PermissionDeniedError", "SecurityError"].includes(falha?.name))
      return `Libere o acesso ao ${nome === "câmera" ? "dispositivo de câmera" : nome} nas permissões do navegador.`;
    if (["NotReadableError", "TrackStartError"].includes(falha?.name) || /device in use/i.test(falha?.message || ""))
      return `Não foi possível acessar o dispositivo (${nome}). Feche outros aplicativos que possam estar utilizando-o e tente novamente.`;
    if (["NotFoundError", "DevicesNotFoundError", "OverconstrainedError"].includes(falha?.name))
      return `Nenhum dispositivo compatível encontrado para ${nome}.`;
    return falha?.message || `Não foi possível ativar ${nome}.`;
  }

  function observarFimTrack(track) {
    track.addEventListener("ended", () => {
      if (!montadoRef.current || !acessoMidiaRef.current || !midiaRef.current?.getTracks().includes(track)) return;
      const restantes = new MediaStream(midiaRef.current.getTracks().filter(t => t !== track && t.readyState === "live"));
      atualizarDispositivos(restantes);
      if (track.kind === "video") setErroPrevia("");
      setErroMidia(track.kind === "video" ? "A câmera foi desconectada." : "O microfone foi desconectado.");
      void Promise.resolve().then(() => onMidiaLocal?.(restantes)).catch(f => {
        if (montadoRef.current) setErroMidia(f?.message || "Falha ao atualizar a mídia.");
      });
    }, { once: true });
  }

  async function alterarDispositivo(tipo, modo = null) {
    if (midiaBloqueada || preparandoRef.current || !acessoMidiaRef.current || !montadoRef.current) return;
    preparandoRef.current = true;
    setPreparando(true);
    setErroMidia("");
    if (tipo === "video") setErroPrevia("");
    const g = ++geracaoMidiaRef.current;
    let nova = null;
    try {
      const anteriores = midiaRef.current?.getTracks().filter(t => t.readyState === "live") || [];
      const atual = anteriores.find(t => t.kind === tipo);
      const restantes = anteriores.filter(t => t.kind !== tipo);
      if (atual) {
        // Desligar libera fisicamente o dispositivo, inclusive no celular.
        atual.stop();
        const semDispositivo = new MediaStream(restantes);
        atualizarDispositivos(semDispositivo);
        await onMidiaLocal?.(semDispositivo);
        if (!modo || !podeAlterarMidia(g)) return;
      }
      if (!podeAlterarMidia(g)) return;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Câmera e microfone exigem HTTPS ou localhost.");
      const mobile = window.matchMedia("(max-width: 760px)").matches;
      const desejado = modo || cameraModoRef.current;
      nova = await navigator.mediaDevices.getUserMedia({
        audio: tipo === "audio" ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: { ideal: 1 }, sampleRate: { ideal: 48000 } } : false,
        video: tipo === "video" ? {
          facingMode: modo ? { exact: desejado } : { ideal: desejado },
          width: { ideal: mobile ? 854 : 1280 },
          height: { ideal: mobile ? 480 : 720 },
          frameRate: { ideal: 30, min: 15, max: 30 },
        } : false,
      });
      if (!podeAlterarMidia(g)) { pararTracks(nova); return; }
      capturaPendenteRef.current = nova;
      const track = nova.getTracks().find(t => t.kind === tipo && t.readyState === "live");
      if (!track) throw new Error("O dispositivo não disponibilizou a faixa solicitada.");
      // Reconsultar as faixas, pois um dispositivo pode ter sido removido.
      const combinado = new MediaStream([
        ...(midiaRef.current?.getTracks() || []).filter(t => t.kind !== tipo && t.readyState === "live"), track,
      ]);
      await onMidiaLocal?.(combinado);
      if (!podeAlterarMidia(g)) { pararTracks(nova); return; }
      atualizarDispositivos(combinado);
      capturaPendenteRef.current = null;
      observarFimTrack(track);
      if (tipo === "video") {
        const facing = track.getSettings?.().facingMode || desejado;
        cameraModoRef.current = facing;
        setCameraModo(facing);
      }
    } catch (falha) {
      pararTracks(nova);
      if (podeAlterarMidia(g)) {
        setErroMidia(erroDispositivo(falha, tipo));
        // Caso a troca de câmera falhe, o microfone permanece independente.
        const restante = new MediaStream(midiaRef.current?.getTracks().filter(t => t.readyState === "live") || []);
        try { await onMidiaLocal?.(restante); } catch { /* erro original preservado */ }
      }
    } finally {
      if (capturaPendenteRef.current === nova) capturaPendenteRef.current = null;
      preparandoRef.current = false;
      if (montadoRef.current) setPreparando(false);
    }
  }

  // A prévia tem somente um ponto de reprodução.
  useEffect(() => {
    const video = videoLocalRef.current;
    if (!video) return;
    const track = midiaRef.current?.getVideoTracks().find(t => t.readyState === "live");
    let ativo = true;
    if (!track || !midiaPermitida || salaEncerrada) {
      video.srcObject = null;
      setErroPrevia("");
      return;
    }
    if (video.srcObject?.getVideoTracks?.()[0] !== track) video.srcObject = new MediaStream([track]);
    const stream = video.srcObject;
    const sucesso = () => { if (ativo && video.srcObject === stream) setErroPrevia(""); };
    video.addEventListener("playing", sucesso);
    video.play().then(sucesso).catch(falha => {
      if (ativo && video.srcObject === stream && falha?.name !== "AbortError" && video.paused)
        setErroPrevia("Não foi possível reproduzir a prévia da câmera.");
    });
    return () => { ativo = false; video.removeEventListener("playing", sucesso); };
  }, [versaoMidia, midiaPermitida, salaEncerrada]);

  // O stream recebido pode ganhar novas referências sem mudar suas faixas.
  // Não reinicializar a reprodução quando o conjunto de tracks é o mesmo.
  useEffect(() => {
    const video = videoRemotoRef.current;
    if (!video) return;
    let ativo = true;
    if (!midiaPermitida || salaEncerrada || !streamRemoto) {
      video.srcObject = null;
      setErroReproducaoRemota("");
      return;
    }
    const faixas = streamRemoto.getTracks();
    const anteriores = video.srcObject?.getTracks?.() || [];
    if (faixas.length !== anteriores.length || faixas.some(t => !anteriores.includes(t))) {
      video.srcObject = streamRemoto;
    }
    const fonte = video.srcObject;
    if (fonte && video.paused) {
      video.play().then(() => { if (ativo) setErroReproducaoRemota(""); }).catch(falha => {
        if (!ativo || video.srcObject !== fonte || falha?.name === "AbortError") return;
        setErroReproducaoRemota(falha?.name === "NotAllowedError"
          ? "Toque para liberar áudio e vídeo." : "Não foi possível reproduzir a mídia recebida.");
      });
    }
    return () => { ativo = false; };
  }, [streamRemoto, midiaPermitida, salaEncerrada]);

  useEffect(() => {
    function atualizar() {
      setTelaCheia(
        document.fullscreenElement ===
        janelaRef.current
      );
    }

    document.addEventListener(
      "fullscreenchange",
      atualizar
    );

    return () => {
      document.removeEventListener(
        "fullscreenchange",
        atualizar
      );
    };
  }, []);

  async function alternarTelaCheia() {
    try {
      if (
        document.fullscreenElement ===
        janelaRef.current
      ) {
        await document.exitFullscreen();

      } else {
        if (janelaRef.current?.requestFullscreen) await janelaRef.current.requestFullscreen();
        else setAmpliada(v => !v);
      }

    } catch {
      setErroMidia(
        "O navegador não permitiu abrir em tela cheia."
      );
    }
  }

  // ===================================================
  // CRONÔMETRO E CHAT
  // ===================================================

  useEffect(() => {
    if (
      salaEncerrada ||
      !midiaPermitida
    ) {
      return;
    }

    const intervalo = window.setInterval(() => {
      setSegundos((valor) => valor + 1);
    }, 1000);

    return () => {
      window.clearInterval(intervalo);
    };
  }, [
    salaEncerrada,
    midiaPermitida,
  ]);

  useEffect(() => {
    chatFimRef.current?.scrollIntoView({
      behavior: "smooth",

      block: "end",
    });
  }, [
    mensagens.length,
    abaLateral,
  ]);

  // ===================================================
  // CONTROLES DE MÍDIA
  // ===================================================

  function alternarMicrofone() { return alterarDispositivo("audio"); }
  function alternarCamera() { return alterarDispositivo("video"); }
  function alternarCameraDispositivo() {
    if (!cameraAtiva) return;
    return alterarDispositivo("video", cameraModoRef.current === "user" ? "environment" : "user");
  }

  async function tentarReproduzirRemoto() {
    const video = videoRemotoRef.current;

    if (!video) return;

    try {
      await video.play();
      setErroReproducaoRemota("");
    } catch {
      setErroReproducaoRemota(
        "O navegador ainda não permitiu reproduzir o áudio e o vídeo."
      );
    }
  }

  // ===================================================
  // RECONECTAR VIDEOCHAMADA
  //
  // A reconexão não exige câmera ou microfone ativos.
  // Se houver mídia local, as faixas habilitadas são
  // reaproveitadas; caso contrário, reconecta sem mídia.
  // ===================================================

  async function reconectar() {
    if (
      midiaBloqueada ||
      preparandoRef.current ||
      !acessoMidiaRef.current ||
      encerradaRef.current ||
      finalizandoRef.current ||
      saindoRef.current
    ) {
      return;
    }

    preparandoRef.current = true;
    setPreparando(true);
    setErroMidia("");

    try {
      const streamEnvio = criarStreamEnvio(
        midiaRef.current,
        micAtivo,
        cameraAtiva
      );

      await onMidiaLocal?.(
        streamEnvio,
        {
          reconectar: true,
        }
      );

      setErroMidia("");

    } catch (falha) {
      if (montadoRef.current) {
        setErroMidia(
          falha?.message ||
          "Não foi possível reconectar."
        );
      }

    } finally {
      preparandoRef.current = false;

      if (montadoRef.current) {
        setPreparando(false);
      }
    }
  }

  // ===================================================
  // ENVIAR MENSAGEM
  // ===================================================

  async function enviarMensagem(evento) {
    evento.preventDefault();

    const conteudo = texto.trim();

    if (
      !conteudo ||
      conteudo.length > 2000 ||
      enviandoRef.current ||
      midiaBloqueada ||
      !acessoMidiaRef.current
    ) {
      return;
    }

    enviandoRef.current = true;

    setEnviando(true);

    try {
      if (onEnviarMensagem) {
        await onEnviarMensagem(conteudo);

      } else if (demonstracao) {
        setChatLocal((lista) => [
          ...lista,

          {
            id: `${Date.now()}-${lista.length}`,

            autor: "voce",

            texto: conteudo,

            hora: new Date().toLocaleTimeString(
              "pt-BR",
              {
                hour: "2-digit",
                minute: "2-digit",
              }
            ),
          },
        ]);

      } else {
        throw new Error(
          "Chat indisponível."
        );
      }

      if (montadoRef.current) {
        setTexto("");
      }

    } catch {
      if (montadoRef.current) {
        setErroMidia(
          "Não foi possível enviar a mensagem."
        );
      }

    } finally {
      enviandoRef.current = false;

      if (montadoRef.current) {
        setEnviando(false);
      }
    }
  }

  // ===================================================
  // ATUALIZAR ANOTAÇÕES
  // ===================================================

  function atualizarNotas(campo, valor) {
    if (
      !profissional ||
      editorBloqueado ||
      finalizandoRef.current ||
      saindoRef.current ||
      encerradaRef.current
    ) {
      return;
    }

    const novas = {
      ...notasRef.current,

      [campo]: valor,
    };

    notasRef.current = novas;

    versaoLocalRef.current += 1;

    setNotas(novas);

    setNotasAlteradas(true);

    setErroSalvamento("");

    setMensagemNotas(
      "Alterações aguardando salvamento..."
    );
  }

  // ===================================================
  // SALVAR RASCUNHO
  // ===================================================

  const salvarNotas = useCallback(async () => {
    if (
      !profissional ||
      demonstracao ||
      !onSalvarNotas ||
      salaEncerrada ||
      encerradaRef.current ||
      finalizandoRef.current
    ) {
      return false;
    }

    if (salvamentoRef.current) {
      return salvamentoRef.current;
    }

    if (
      versaoLocalRef.current ===
      versaoSalvaRef.current
    ) {
      return true;
    }

    const conteudo = {
      ...notasRef.current,
    };

    if (
      tamanhoAnotacoes(conteudo) >
      MAX_ANOTACOES
    ) {
      setErroSalvamento(
        "O limite de anotações foi ultrapassado."
      );

      return false;
    }

    const versaoEnviada =
      versaoLocalRef.current;

    setSalvandoNotas(true);

    setErroSalvamento("");

    setMensagemNotas(
      "Salvando anotações..."
    );

    const tarefa = (async () => {
      try {
        const resultado = await onSalvarNotas({
          ...conteudo,

          revisao: revisaoRef.current,
        });

        if (
          resultado?.sucesso !== true ||
          !Number.isSafeInteger(resultado.revisao)
        ) {
          throw new Error(
            "O servidor não confirmou o salvamento."
          );
        }

        revisaoRef.current =
          resultado.revisao;

        versaoSalvaRef.current =
          versaoEnviada;

        const houveNovasAlteracoes =
          versaoLocalRef.current !== versaoEnviada;

        if (montadoRef.current) {
          setNotasAlteradas(
            houveNovasAlteracoes
          );

          setMensagemNotas(
            houveNovasAlteracoes

              ? "Existem novas alterações aguardando salvamento."

              : "Anotações salvas no Firebase."
          );
        }

        return true;

      } catch (falha) {
        if (montadoRef.current) {
          setErroSalvamento(
            falha?.message ||
            "Falha no salvamento. Tente novamente."
          );

          setMensagemNotas(
            "Alterações não salvas. Mantenha esta tela aberta."
          );
        }

        return false;
      }
    })();

    salvamentoRef.current = tarefa;

    try {
      return await tarefa;

    } finally {
      salvamentoRef.current = null;

      if (montadoRef.current) {
        setSalvandoNotas(false);
      }
    }
  }, [
    profissional,
    demonstracao,
    onSalvarNotas,
    salaEncerrada,
  ]);

  // ===================================================
  // SALVAMENTO AUTOMÁTICO
  // ===================================================

  useEffect(() => {
    if (
      !profissional ||
      demonstracao ||
      !onSalvarNotas ||
      !notasAlteradas ||
      notasExcedidas ||
      salvandoNotas ||
      erroSalvamento ||
      salaEncerrada ||
      finalizando ||
      saindo ||
      confirmarFinalizacao
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      void salvarNotas();
    }, INTERVALO_AUTOSAVE);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    notas,
    notasAlteradas,
    notasExcedidas,
    profissional,
    demonstracao,
    onSalvarNotas,
    salvandoNotas,
    erroSalvamento,
    salaEncerrada,
    finalizando,
    saindo,
    confirmarFinalizacao,
    salvarNotas,
  ]);

  // ===================================================
  // CONFIRMAR FINALIZAÇÃO
  // ===================================================

  function abrirFinalizacao() {
    if (
      !podeFinalizar ||
      finalizandoRef.current ||
      salvamentoRef.current ||
      saindoRef.current ||
      encerradaRef.current
    ) {
      return;
    }

    if (notasExcedidas) {
      setErroFinalizacao(
        "Reduza o tamanho das anotações antes de finalizar."
      );

      return;
    }

    setErroFinalizacao("");

    setConfirmarFinalizacao(true);
  }

  async function finalizarDefinitivamente() {
    if (
      !podeFinalizar ||
      finalizandoRef.current ||
      salvamentoRef.current ||
      saindoRef.current ||
      encerradaRef.current
    ) {
      return;
    }

    const conteudo = {
      ...notasRef.current,
    };

    if (
      tamanhoAnotacoes(conteudo) >
      MAX_ANOTACOES
    ) {
      setErroFinalizacao(
        "O limite de anotações foi ultrapassado."
      );

      return;
    }

    finalizandoRef.current = true;

    setFinalizando(true);

    setErroFinalizacao("");

    setMensagemNotas(
      "Salvando relatório e concluindo atendimento..."
    );

    try {
      const resultado =
        await onFinalizarAtendimento({
          ...conteudo,

          revisao: revisaoRef.current,
        });

      if (resultado?.sucesso !== true) {
        throw new Error(
          "O servidor não confirmou a finalização."
        );
      }

      if (!montadoRef.current) return;

      if (resultado.jaFinalizado) {
        setRascunhoConfirmado(false);

        setMensagemNotas(
          "Este atendimento já havia sido finalizado em outra sessão. Confira o relatório antes de descartar suas alterações."
        );

      } else {
        versaoSalvaRef.current =
          versaoLocalRef.current;

        setNotasAlteradas(false);

        setErroSalvamento("");

        setRascunhoConfirmado(true);

        setMensagemNotas(
          "Rascunho salvo na área de relatórios."
        );
      }

      encerrarLocalmente(
        "O atendimento foi concluído definitivamente.",
        true
      );

    } catch (falha) {
      if (montadoRef.current) {
        setErroFinalizacao(
          falha?.message ||
          "Não foi possível finalizar o atendimento."
        );

        setMensagemNotas(
          "Finalização não confirmada. Suas anotações continuam nesta tela."
        );
      }

    } finally {
      finalizandoRef.current = false;

      if (montadoRef.current) {
        setFinalizando(false);

        setConfirmarFinalizacao(false);
      }
    }
  }

  // ===================================================
  // SAÍDA TEMPORÁRIA
  // ===================================================

  function voltar() {
    if (onFechar) {
      onFechar();

      return;
    }

    navigate(
      profissional

        ? "/psicologo"

        : "/cliente/atendimentos"
    );
  }

  async function sair() {
    if (
      saindoRef.current ||
      finalizandoRef.current
    ) {
      return;
    }

    if (
      !salaEncerrada &&
      !window.confirm(
        demonstracao

          ? "Deseja sair da demonstração?"

          : "Deseja sair do atendimento sem finalizá-lo?"
      )
    ) {
      return;
    }

    saindoRef.current = true;

    setSaindo(true);

    try {
      if (salvamentoRef.current) {
        await salvamentoRef.current;
      }

      const alteracoesPendentes =
        versaoLocalRef.current !==
        versaoSalvaRef.current;

      if (
        profissional &&
        alteracoesPendentes
      ) {
        if (
          onSalvarNotas &&
          !salaEncerrada &&
          !encerradaRef.current
        ) {
          const salvo =
            await salvarNotas();

          if (
            !salvo ||
            versaoLocalRef.current !==
            versaoSalvaRef.current
          ) {
            return;
          }

        } else {
          const confirmou = window.confirm(
            "Existem anotações sem salvamento confirmado. Deseja sair e descartar essas alterações?"
          );

          if (!confirmou) return;
        }
      }

      encerradaRef.current = true;

      acessoMidiaRef.current = false;

      pararMidia();

      sairTelaCheia();

      voltar();

    } finally {
      saindoRef.current = false;

      if (montadoRef.current) {
        setSaindo(false);
      }
    }
  }

  const rotuloStatus = finalizado

    ? "Concluído"

    : salaEncerrada

      ? "Encerrado"

      : finalizando

        ? "Finalizando..."

        : !midiaPermitida

          ? "Vídeo indisponível"

          : conectada

            ? "Conectado"

            : estadoConexao === "desconectado" || estadoConexao === "erro"
              ? "Desconectado"
              : estadoConexao === "conectando" ? "Conectando" : "Aguardando conexão";

  // ===================================================
  // INTERFACE
  // ===================================================

  return (
    <div className="sa-overlay">

      <section
        ref={janelaRef}
        className={`sa-janela ${
          profissional
            ? "sa-profissional"
            : "sa-paciente"
        } ${ampliada ? "sa-ampliada" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Sala de atendimento online"
        aria-busy={finalizando || saindo}
      >

        {/* CABEÇALHO */}

        <header className="sa-topo">

          <div className="sa-marca">
            <img
              src="/images/logo-elora.png"
              alt=""
            />

            <strong>elora</strong>

            <span className="sa-marca-divisor" />

            <div>
              <h1>Atendimento online</h1>

              <p>{nomeRemoto}</p>
            </div>
          </div>

          <div className="sa-topo-acoes">

            <span
              className={`sa-status ${
                conectada
                  ? "sa-status-ok"
                  : ""
              } ${
                salaEncerrada || !midiaPermitida
                  ? "sa-status-encerrado"
                  : ""
              }`}
            >
              <span className="sa-status-ponto" />

              {rotuloStatus}
            </span>

            <span className="sa-cronometro">
              <Icon name="clock" size={17} />

              {duracaoTexto(segundos)}
            </span>

            <button
              type="button"
              className="sa-botao-icone"
              onClick={alternarTelaCheia}
              disabled={finalizando}
              title={
                telaCheia
                  ? "Sair da tela cheia"
                  : "Tela cheia"
              }
              aria-label="Alternar tela cheia"
            >
              <Icon
                name={
                  telaCheia
                    ? "minimize"
                    : "maximize"
                }
              />
            </button>

            <button
              type="button"
              className="sa-botao-icone"
              onClick={sair}
              disabled={finalizando || saindo}
              title="Fechar sala"
              aria-label="Fechar sala"
            >
              <Icon name="close" />
            </button>

          </div>
        </header>

        {/* CORPO PRINCIPAL */}

        <div className="sa-corpo">

          <div className="sa-principal">

            <div className="sa-tela-video">

              {midiaPermitida && !salaEncerrada && (
                <video
                  ref={videoRemotoRef}
                  autoPlay
                  playsInline
                  className="sa-remoto"
                  style={{
                    opacity: videoRemotoAtivo ? 1 : 0,
                  }}
                  aria-label={`Vídeo de ${nomeRemoto || "outro participante"}`}
                />
              )}

              {(!conectada || !videoRemotoAtivo) && (
                <div className="sa-sem-video">

                  <span className="sa-icone-pessoa">
                    <Icon
                      size={43}
                      name={
                        finalizado

                          ? "check"

                          : salaEncerrada

                            ? "lock"

                            : !midiaPermitida

                              ? "file"

                              : "user"
                      }
                    />
                  </span>

                  <h2>
                    {finalizado

                      ? "Atendimento concluído"

                      : salaEncerrada

                        ? "Atendimento encerrado"

                        : !midiaPermitida

                          ? "Revisão do atendimento"

                          : nomeRemoto ||
                            "Outro participante"}
                  </h2>

                  <p>
                    {salaEncerrada

                      ? motivoEncerramento ||
                        "Esta sala não está mais disponível."

                      : !midiaPermitida

                        ? mensagemAcesso ||
                          "A videochamada está indisponível."

                        : conectada && audioRemotoAtivo
                          ? "O participante está conectado. A câmera dele está desligada."
                          : conectada
                            ? "Conexão estabelecida. Aguardando o participante ativar a câmera."
                            : estadoConexao === "conectando"
                              ? "Estabelecendo conexão segura entre os participantes..."
                              : estadoConexao === "desconectado" || estadoConexao === "erro"
                                ? "Conexão interrompida. Use Reconectar."
                                : "Aguardando o outro participante entrar na sala."}
                  </p>

                  {finalizado && (
                    <small>
                      Esta sala não permite novos acessos.
                    </small>
                  )}

                  {!salaEncerrada &&
                    !midiaPermitida &&
                    profissional && (
                      <small>
                        Você ainda pode revisar e salvar suas
                        anotações, enquanto estiver autorizado.
                      </small>
                    )}

                  {midiaPermitida &&
                    !salaEncerrada && (
                      <small>
                        {midiaPronta
                          ? "Sua mídia está preparada. A chamada funciona mesmo que o outro participante ainda esteja com a câmera desligada."
                          : "A chamada já está sendo conectada. Ative sua câmera e seu microfone quando quiser."}
                      </small>
                    )}

                  {finalizado &&
                    profissional &&
                    rascunhoConfirmado && (
                      <div className="sa-rascunho-confirmado">

                        <Icon name="file" size={20} />

                        <span>
                          Seu rascunho foi salvo na área de relatórios.
                        </span>

                      </div>
                    )}

                </div>

              )}

              <span className="sa-legenda-video">
                {nomeRemoto || "Participante"}
              </span>

              {!salaEncerrada && (
                <div className="sa-controles-video-superior">

                  <button
                    type="button"
                    onClick={() =>
                      setAmpliada(
                        (valor) => !valor
                      )
                    }
                  >
                    <Icon
                      name={
                        ampliada
                          ? "minimize"
                          : "expand"
                      }
                    />

                    {ampliada
                      ? "Painéis"
                      : "Ampliar"}
                  </button>

                  <button
                    type="button"
                    onClick={alternarTelaCheia}
                  >
                    <Icon name="maximize" />

                    Tela cheia
                  </button>

                </div>
              )}

              {erroReproducaoRemota && conectada && (
                <button
                  type="button"
                  className="sa-ativar-reproducao"
                  onClick={tentarReproduzirRemoto}
                >
                  Ativar áudio e vídeo
                </button>
              )}

              {midiaPermitida &&
                !salaEncerrada && (

                  <div
                    className={`sa-video-local ${
                      cameraModo === "environment"
                        ? "sa-camera-traseira"
                        : ""
                    }`}
                  >

                    <video
                      ref={videoLocalRef}
                      autoPlay
                      muted
                      playsInline
                      style={{
                        visibility:
                          midiaPronta && cameraAtiva

                            ? "visible"

                            : "hidden",
                      }}
                    />

                    {(!midiaPronta || !cameraAtiva) && (
                      <div className="sa-local-sem-video">

                        <Icon name="videoOff" />

                        <span>
                          Câmera desligada
                        </span>

                      </div>
                    )}

                    <span>Você</span>

                  </div>

                )}

            </div>

            {/* CONTROLES */}

            <div className="sa-controles">

              {!salaEncerrada ? (

                <>

                  {midiaPermitida && (

                    <>

                      <button
                        type="button"
                        className={`sa-controle ${
                          !micAtivo
                            ? "sa-desligado"
                            : ""
                        }`}
                        disabled={
                          midiaBloqueada ||
                          preparando
                        }
                        onClick={alternarMicrofone}
                      >
                        <Icon
                          name={
                            micAtivo
                              ? "mic"
                              : "micOff"
                          }
                        />

                        {micAtivo

                          ? "Desativar microfone"

                          : "Ativar microfone"}
                      </button>

                      <button
                        type="button"
                        className={`sa-controle ${
                          !cameraAtiva
                            ? "sa-desligado"
                            : ""
                        }`}
                        disabled={
                          midiaBloqueada ||
                          preparando
                        }
                        onClick={alternarCamera}
                      >
                        <Icon
                          name={
                            cameraAtiva
                              ? "video"
                              : "videoOff"
                          }
                        />

                        {cameraAtiva

                          ? "Desativar câmera"

                          : "Ativar câmera"}
                      </button>

                      {cameraAtiva && (
                        <button
                          type="button"
                          className="sa-controle"
                          disabled={
                            midiaBloqueada ||
                            preparando
                          }
                          onClick={alternarCameraDispositivo}
                          title={
                            cameraModo === "user"
                              ? "Alternar para câmera traseira"
                              : "Alternar para câmera frontal"
                          }
                        >
                          <Icon name="refresh" />
                          {cameraModo === "user"
                            ? "Câmera traseira"
                            : "Câmera frontal"}
                        </button>
                      )}

                      <button
                        type="button"
                        className="sa-controle"
                        disabled={
                          midiaBloqueada ||
                          preparando
                        }
                        onClick={reconectar}
                      >
                        <Icon name="refresh" />

                        Reconectar
                      </button>

                    </>

                  )}

                  <button
                    type="button"
                    className="sa-controle sa-sair"
                    disabled={
                      finalizando ||
                      saindo
                    }
                    onClick={sair}
                  >
                    <Icon name="logout" />

                    {saindo

                      ? "Salvando e saindo..."

                      : midiaPermitida

                        ? "Sair da chamada"

                        : "Salvar e sair"}
                  </button>

                  {profissional &&
                    !demonstracao && (

                      <button
                        type="button"
                        className="sa-controle sa-encerrar sa-finalizar"
                        disabled={
                          !podeFinalizar ||
                          finalizando ||
                          saindo ||
                          salvandoNotas ||
                          notasExcedidas
                        }
                        onClick={abrirFinalizacao}
                        title={
                          podeFinalizar

                            ? "Salvar relatório e concluir atendimento"

                            : "Finalização indisponível neste momento"
                        }
                      >
                        <Icon name="phone" />

                        {finalizando

                          ? "Finalizando..."

                          : "Finalizar atendimento"}
                      </button>

                    )}

                </>

              ) : (

                <>

                  {finalizado &&
                    avaliacaoDisponivel &&
                    !demonstracao && (

                      <button
                        type="button"
                        className="sa-controle sa-ativar"
                        disabled={
                          finalizando ||
                          saindo ||
                          avaliacaoEnviada ||
                          avaliacaoAberta
                        }
                        onClick={() => {
                          sairTelaCheia();

                          setAvaliacaoAberta(true);
                        }}
                      >
                        <Icon
                          name={
                            avaliacaoEnviada
                              ? "check"
                              : "file"
                          }
                        />

                        {avaliacaoEnviada

                          ? profissional

                            ? "Registro enviado"

                            : "Avaliação enviada"

                          : profissional

                            ? "Registro pós-atendimento"

                            : "Avaliar atendimento"}
                      </button>

                    )}

                  <button
                    type="button"
                    className="sa-controle sa-ativar"
                    onClick={sair}
                    disabled={
                      finalizando ||
                      saindo
                    }
                  >
                    <Icon name="logout" />

                    {profissional

                      ? "Voltar ao painel"

                      : "Voltar aos atendimentos"}
                  </button>

                </>

              )}

            </div>

            {erroPrevia && <p className="sa-erro" role="alert">{erroPrevia}</p>}

            {erroMidia && (
              <p
                className="sa-erro"
                role="alert"
              >
                {erroMidia}
              </p>
            )}


            {erroFinalizacao && (
              <p
                className="sa-erro"
                role="alert"
              >
                {erroFinalizacao}
              </p>
            )}

          </div>

          {/* PAINEL LATERAL */}

          <button type="button" className="sa-toggle-painel" aria-expanded={painelMobile}
            onClick={() => setPainelMobile(v => !v)}>
            {painelMobile ? "Recolher painéis" : profissional ? "Chat e anotações" : "Abrir chat"}
          </button>
          <div className={`sa-lateral ${painelMobile || salaEncerrada || !midiaPermitida ? "sa-painel-aberto" : ""}`}>

            {ampliada && (

              <nav
                className="sa-abas"
                aria-label="Painéis da sessão"
              >

                <button
                  type="button"
                  className={
                    abaLateral === "chat"
                      ? "ativo"
                      : ""
                  }
                  onClick={() =>
                    setAbaLateral("chat")
                  }
                >
                  Chat
                </button>

                {profissional && (

                  <>

                    <button
                      type="button"
                      className={
                        abaLateral === "rascunho"
                          ? "ativo"
                          : ""
                      }
                      onClick={() =>
                        setAbaLateral("rascunho")
                      }
                    >
                      Rascunho
                    </button>

                    <button
                      type="button"
                      className={
                        abaLateral === "observacoes"
                          ? "ativo"
                          : ""
                      }
                      onClick={() =>
                        setAbaLateral("observacoes")
                      }
                    >
                      Observações
                    </button>

                  </>

                )}

              </nav>

            )}

            {/* CHAT */}

            <section
              className={`sa-painel sa-chat ${
                ampliada && abaLateral !== "chat"

                  ? "sa-oculto"

                  : ""
              }`}
              aria-label="Chat da sessão"
            >

              <h2>
                <Icon name="message" />

                Chat da sessão
              </h2>

              <div className="sa-mensagens">

                {mensagens.length === 0 && (
                  <div className="sa-chat-vazio">

                    <Icon name="message" size={29} />

                    <p>
                      {salaEncerrada || !midiaPermitida

                        ? "Chat indisponível."

                        : "Mensagens da sessão aparecerão aqui."}
                    </p>

                    <small>
                      {demonstracao

                        ? "Modo demonstração. Mensagens mantidas nesta tela."

                        : "Conversa entre os participantes autorizados."}
                    </small>

                  </div>
                )}

                {mensagens.map((msg, indice) => {
                  const minha =
                    msg.autor === "voce" ||

                    (
                      atendimento.usuarioUid &&
                      msg.autorUid ===
                        atendimento.usuarioUid
                    );

                  return (
                    <div
                      key={msg.id || indice}
                      className={`sa-mensagem ${
                        minha
                          ? "minha"
                          : "outra"
                      }`}
                    >

                      <small>

                        {minha

                          ? "Você"

                          : msg.autorNome ||
                            "Participante"}

                        {" · "}

                        {msg.hora || ""}

                      </small>

                      <span>{msg.texto}</span>

                    </div>
                  );
                })}

                <div ref={chatFimRef} />

              </div>

              {!salaEncerrada && midiaPermitida ? (

                <form
                  className="sa-form-chat"
                  onSubmit={enviarMensagem}
                >

                  <input
                    value={texto}
                    onChange={(evento) =>
                      setTexto(
                        evento.target.value
                      )
                    }
                    maxLength={2000}
                    disabled={midiaBloqueada}
                    placeholder="Digite uma mensagem..."
                    aria-label="Mensagem"
                  />

                  <button
                    type="submit"
                    disabled={
                      !texto.trim() ||
                      enviando ||
                      midiaBloqueada
                    }
                    aria-label="Enviar mensagem"
                  >
                    <Icon name="send" />
                  </button>

                </form>

              ) : (

                <div className="sa-chat-encerrado">
                  <Icon name="lock" size={16} />

                  O chat está indisponível.
                </div>

              )}

              {demonstracao && (
                <small className="sa-aviso-chat">
                  Modo de prévia: chat não transmitido.
                </small>
              )}

            </section>

            {/* ANOTAÇÕES PROFISSIONAIS */}

            {profissional && (

              <div
                className={`sa-notas ${
                  ampliada

                    ? "sa-notas-ampliadas"

                    : ""
                }`}
              >

                <section
                  className={`sa-painel sa-nota ${
                    ampliada &&
                    abaLateral !== "rascunho"

                      ? "sa-oculto"

                      : ""
                  }`}
                >

                  <h2>
                    <Icon name="pen" />

                    Rascunho de atendimento
                  </h2>

                  <p className="sa-privado">
                    <Icon name="shield" size={15} />

                    Privado — somente psicólogo
                  </p>

                  <textarea
                    value={rascunho}
                    onChange={(evento) =>
                      atualizarNotas(
                        "rascunho",

                        evento.target.value
                      )
                    }
                    maxLength={MAX_ANOTACOES}
                    disabled={editorBloqueado}
                    placeholder="Registre pontos do atendimento, tópicos a retomar e encaminhamentos..."
                    aria-label="Rascunho do atendimento"
                  />

                </section>

                <section
                  className={`sa-painel sa-nota ${
                    ampliada &&
                    abaLateral !== "observacoes"

                      ? "sa-oculto"

                      : ""
                  }`}
                >

                  <h2>
                    <Icon name="pen" />

                    Observações do psicólogo
                  </h2>

                  <p className="sa-privado">
                    <Icon name="shield" size={15} />

                    Campo confidencial — não enviado ao paciente
                  </p>

                  <textarea
                    value={observacoes}
                    onChange={(evento) =>
                      atualizarNotas(
                        "observacoes",

                        evento.target.value
                      )
                    }
                    maxLength={MAX_ANOTACOES}
                    disabled={editorBloqueado}
                    placeholder="Observações profissionais e próximos passos..."
                    aria-label="Observações do psicólogo"
                  />

                </section>

                <div
                  className={`sa-salvar-notas ${
                    ampliada && abaLateral === "chat"

                      ? "sa-oculto"

                      : ""
                  }`}
                >

                  <small
                    className={`sa-contador-notas ${
                      notasExcedidas

                        ? "sa-contador-excedido"

                        : ""
                    }`}
                  >
                    {tamanhoTotalNotas.toLocaleString("pt-BR")}

                    {" / "}

                    {MAX_ANOTACOES.toLocaleString("pt-BR")}

                    {" caracteres"}
                  </small>

                  <small
                    className="sa-status-notas"
                    role="status"
                  >

                    {finalizando

                      ? "Salvando e finalizando..."

                      : salvandoNotas

                        ? "Salvando automaticamente..."

                        : mensagemNotas ||

                          (
                            demonstracao

                              ? "Anotações de demonstração."

                              : notasAlteradas

                                ? "Alterações aguardando salvamento."

                                : "Salvamento automático ativo."
                          )}

                  </small>

                  {erroSalvamento && (
                    <small
                      className="sa-erro"
                      role="alert"
                    >
                      {erroSalvamento}
                    </small>
                  )}

                  {notasExcedidas && (
                    <small
                      className="sa-erro"
                      role="alert"
                    >
                      Reduza as anotações para respeitar o limite permitido.
                    </small>
                  )}

                  {onSalvarNotas &&
                    !salaEncerrada && (

                      <button
                        type="button"
                        onClick={() =>
                          void salvarNotas()
                        }
                        disabled={
                          !notasAlteradas ||
                          salvandoNotas ||
                          finalizando ||
                          saindo ||
                          confirmarFinalizacao ||
                          notasExcedidas
                        }
                      >

                        {salvandoNotas

                          ? "Salvando..."

                          : erroSalvamento

                            ? "Tentar salvar novamente"

                            : "Salvar anotações agora"}

                      </button>

                    )}

                  {!demonstracao &&
                    !salaEncerrada && (
                      <small>
                        Salvamento após 3 segundos sem digitação.
                      </small>
                    )}

                </div>

              </div>

            )}

          </div>

        </div>

        {/* RODAPÉ */}

        <footer className="sa-rodape">

          <Icon name="info" size={18} />

          <span>

            {finalizado

              ? "Atendimento concluído. Novos acessos à sala não são permitidos."

              : salaEncerrada

                ? "Este atendimento foi encerrado."

                : demonstracao

                  ? "Modo de demonstração. Nenhuma anotação será enviada ao Firebase."

                  : !midiaPermitida && profissional

                    ? "Videochamada indisponível. O registro poderá ser concluído pelo profissional autorizado."

                    : profissional

                      ? "Utilize somente dados fictícios nesta versão BETA. Suas anotações serão salvas automaticamente."

                      : "Sala vinculada ao agendamento. Utilize somente dados fictícios nesta versão BETA."}

          </span>

        </footer>

        {/* MODAL DE FINALIZAÇÃO */}

        {confirmarFinalizacao &&
          !salaEncerrada && (

            <div className="sa-finalizacao-overlay">

              <section
                className="sa-finalizacao-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="sa-finalizacao-titulo"
              >

                <div className="sa-finalizacao-icone">
                  <Icon name="phone" size={36} />
                </div>

                <h2 id="sa-finalizacao-titulo">
                  Finalizar atendimento?
                </h2>

                <p>
                  Você está prestes a encerrar definitivamente
                  este atendimento.
                </p>

                <div className="sa-finalizacao-informacoes">

                  <div>

                    <Icon name="lock" />

                    <span>
                      A sala será bloqueada para novos acessos.
                    </span>

                  </div>

                  <div>

                    <Icon name="phone" />

                    <span>
                      A conexão dos participantes será encerrada
                      na interface.
                    </span>

                  </div>

                  <div>

                    <Icon name="file" />

                    <span>
                      Seu rascunho e suas observações serão
                      salvos na área de relatórios.
                    </span>

                  </div>

                </div>

                {!rascunho.trim() &&
                  !observacoes.trim() && (

                    <div className="sa-finalizacao-aviso">

                      <Icon name="alert" size={19} />

                      <span>
                        Nenhuma anotação foi preenchida.
                        Será criado um rascunho vazio.
                      </span>

                    </div>

                  )}

                <small className="sa-finalizacao-nota">
                  O encerramento definitivo não poderá ser desfeito.
                </small>

                <div className="sa-finalizacao-acoes">

                  <button
                    type="button"
                    className="sa-finalizacao-cancelar"
                    disabled={finalizando}
                    onClick={() =>
                      setConfirmarFinalizacao(false)
                    }
                  >
                    Continuar atendimento
                  </button>

                  <button
                    type="button"
                    className="sa-finalizacao-confirmar"
                    disabled={
                      finalizando ||
                      salvandoNotas ||
                      notasExcedidas ||
                      !podeFinalizar
                    }
                    onClick={finalizarDefinitivamente}
                  >

                    <Icon name="phone" />

                    {finalizando

                      ? "Salvando e finalizando..."

                      : "Confirmar finalização"}

                  </button>

                </div>

              </section>

            </div>

          )}

      </section>

      {/* AVALIAÇÃO PÓS-ATENDIMENTO */}

      {avaliacaoAberta &&
        finalizado &&
        !demonstracao &&

        createPortal(
          <AvaliacaoAtendimento
            perfil={perfil}
            atendimento={atendimento}
            onConcluido={() =>
              setAvaliacaoEnviada(true)
            }
            onFechar={() =>
              setAvaliacaoAberta(false)
            }
          />,

          document.body
        )}

    </div>
  );
}

// =====================================================
// MODO DEMONSTRAÇÃO
// =====================================================

export default function SalaAtendimentoDemo() {
  const [searchParams] = useSearchParams();

  const perfil =
    searchParams.get("perfil") === "psicologo"

      ? "psicologo"

      : "paciente";

  return (
    <SalaAtendimento
      perfil={perfil}
      atendimento={DADOS_DEMO}
    />
  );
}