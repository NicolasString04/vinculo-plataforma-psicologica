/**
 * ELORA — Sinalização WebRTC e chat em tempo real.
 * BETA 0.2.1 — SDP BIDIRECIONAL / MÍDIA INDEPENDENTE
 *
 * Controle de conexão, reconexão e encerramento.
 * Firestore: sinalização e mensagens.
 * WebRTC: transmissão de áudio e vídeo.
 */

import {
  addDoc,
  collection,
  doc,
  getDocFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";

import { auth, db } from "../firebase";

// =====================================================
// CONFIGURAÇÃO ICE
// =====================================================

const STUN_PUBLICO = [
  {
    urls: "stun:stun.l.google.com:19302",
  },
];

// =====================================================
// VALIDAR AUTENTICAÇÃO
// =====================================================

function exigirConta() {
  const usuario = auth.currentUser;

  if (!usuario) {
    throw new Error(
      "Faça login para acessar a sala."
    );
  }

  if (!usuario.emailVerified) {
    throw new Error(
      "Confirme seu e-mail antes de acessar a sala."
    );
  }

  return usuario;
}

// =====================================================
// VALIDAR IDENTIFICADOR DO ATENDIMENTO
// =====================================================

function validarAgendamentoId(agendamentoId) {
  if (
    typeof agendamentoId !== "string" ||
    !agendamentoId.trim() ||
    agendamentoId.includes("/") ||
    agendamentoId.length > 128 ||
    agendamentoId === "demo"
  ) {
    throw new Error(
      "Identificador de atendimento inválido."
    );
  }
}

// =====================================================
// CONFIGURAÇÃO SEGURA DE ICE / TURN
// =====================================================

// Em produção, utilizar credenciais TURN temporárias.
// Nunca colocar credenciais TURN nas variáveis VITE_.

async function configuracaoICE(signal) {
  const endpoint =
    import.meta.env.VITE_ELORA_ICE_ENDPOINT;

  if (!endpoint) {
    return {
      iceServers: STUN_PUBLICO,
    };
  }

  const token =
    await exigirConta().getIdToken();

  const resposta = await fetch(endpoint, {
    method: "GET",

    signal,

    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!resposta.ok) {
    throw new Error(
      "Falha ao obter configuração segura da chamada."
    );
  }

  const dados = await resposta.json();

  if (
    !Array.isArray(dados.iceServers) ||
    !dados.iceServers.length
  ) {
    throw new Error(
      "O servidor não retornou configuração ICE válida."
    );
  }

  return {
    iceServers: dados.iceServers,
  };
}

// =====================================================
// CHAT — ESCUTAR MENSAGENS
// =====================================================

export function escutarMensagensSala(
  agendamentoId,
  aoReceber,
  aoErro
) {
  exigirConta();
  validarAgendamentoId(agendamentoId);

  let ativo = true;

  const referencia = collection(
    db,
    "salas",
    agendamentoId,
    "mensagens"
  );

  const consulta = query(
    referencia,
    orderBy("criadoEm", "desc"),
    limit(100)
  );

  const unsubscribe = onSnapshot(
    consulta,

    (snapshot) => {
      if (!ativo) {
        return;
      }

      const mensagens = snapshot.docs
        .map((documento) => {
          const dados = documento.data();

          const data =
            dados.criadoEm?.toDate?.();

          return {
            ...dados,

            id: documento.id,

            hora: data
              ? data.toLocaleTimeString(
                  "pt-BR",
                  {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone:
                      "America/Sao_Paulo",
                  }
                )
              : "Enviando...",
          };
        })
        .reverse();

      aoReceber?.(mensagens);
    },

    (erro) => {
      if (!ativo) {
        return;
      }

      aoErro?.(erro);
    }
  );

  return () => {
    if (!ativo) {
      return;
    }

    ativo = false;

    unsubscribe();
  };
}

// =====================================================
// CHAT — ENVIAR MENSAGEM
// =====================================================

export async function enviarMensagemSala(
  agendamentoId,
  texto
) {
  const usuario = exigirConta();

  validarAgendamentoId(agendamentoId);

  if (typeof texto !== "string") {
    throw new Error(
      "Mensagem inválida."
    );
  }

  const mensagem = texto.trim();

  if (
    !mensagem ||
    mensagem.length > 2000
  ) {
    throw new Error(
      "A mensagem deve conter entre 1 e 2000 caracteres."
    );
  }

  await addDoc(
    collection(
      db,
      "salas",
      agendamentoId,
      "mensagens"
    ),

    {
      autorUid: usuario.uid,
      texto: mensagem,
      criadoEm: serverTimestamp(),
    }
  );
}

// =====================================================
// CONEXÃO WEBRTC
//
// O psicólogo permanece responsável pela oferta.
// O paciente pode solicitar uma nova oferta.
// Ambos podem iniciar uma reconexão.
//
// O encerramento definitivo do atendimento é
// responsabilidade de finalizacaoAtendimentoFirebase.js.
// =====================================================

export function iniciarConexaoSala({
  agendamentoId,
  perfil,
  streamLocal = null,
  reconectar = false,
  aoRemoto,
  aoMidiaRemota,
  aoEstado,
  aoErro,
}) {
  const usuario = exigirConta();

  validarAgendamentoId(agendamentoId);

  if (
    !["paciente", "psicologo"].includes(perfil)
  ) {
    throw new Error(
      "Perfil de participante inválido."
    );
  }

  if (
    streamLocal !== null &&
    typeof streamLocal?.getTracks !== "function"
  ) {
    throw new Error(
      "A mídia local informada é inválida."
    );
  }

  if (
    typeof RTCPeerConnection === "undefined"
  ) {
    throw new Error(
      "Seu navegador não possui suporte à videochamada."
    );
  }

  // ===================================================
  // REFERÊNCIAS FIREBASE
  // ===================================================

  const salaRef = doc(
    db,
    "salas",
    agendamentoId
  );

  // Documento separado para solicitações de reconexão.
  // O paciente não altera diretamente a oferta SDP.

  const reconexaoRef = doc(
    db,
    "salas",
    agendamentoId,
    "reconexao",
    "paciente"
  );

  const souPsicologo =
    perfil === "psicologo";

  const ladoLocal = souPsicologo
    ? "candidatosPsicologo"
    : "candidatosPaciente";

  const ladoRemoto = souPsicologo
    ? "candidatosPaciente"
    : "candidatosPsicologo";

  // ===================================================
  // CONTROLE INTERNO
  // ===================================================

  const abortador =
    new AbortController();

  let encerrada = false;
  let peer = null;
  let geracao = null;
  let streamLocalAtual = streamLocal;
  let streamRemotoAtual = null;
  let canalMidia = null;
  let filaMidia = Promise.resolve();

  let transceptoresAtuais = {
    audio: null,
    video: null,
  };

  let unsubscribeSala = () => {};
  let unsubscribeReconexao = () => {};
  let unsubscribeCandidatos = () => {};

  let pedirOfertaInicial =
    !souPsicologo && reconectar === true;

  let geracaoSolicitada = null;
  let processandoReconexao = false;
  let pedidoReconexaoPendente = null;

  let processandoOfertas = false;
  let ofertaPendente = null;

  let aplicandoResposta = false;
  let respostaAplicada = false;

  let pendentes = [];

  let candidatosVistos = new Set();

  // ===================================================
  // VALIDAR CONEXÃO ATUAL
  // ===================================================

  function conexaoAtiva() {
    return (
      !encerrada &&
      auth.currentUser?.uid === usuario.uid
    );
  }

  function peerAtivo(atual, g) {
    return (
      conexaoAtiva() &&
      peer === atual &&
      geracao === g &&
      Boolean(atual) &&
      atual.signalingState !== "closed"
    );
  }

  // ===================================================
  // ENCERRAR PEER ATUAL
  // ===================================================

  function fecharPeer() {
    const pararCandidatos =
      unsubscribeCandidatos;

    unsubscribeCandidatos = () => {};

    pararCandidatos();

    const atual = peer;

    peer = null;
    canalMidia = null;
    filaMidia = Promise.resolve();
    aoMidiaRemota?.(null);

    if (atual) {
      atual.ontrack = null;
      atual.onicecandidate = null;
      atual.onconnectionstatechange = null;
      atual.oniceconnectionstatechange = null;
      atual.ondatachannel = null;
      atual.onicecandidateerror = null;

      try {
        atual.close();
      } catch {
        // A conexão pode já estar encerrada.
      }
    }

    if (streamRemotoAtual) {
      streamRemotoAtual
        .getTracks()
        .forEach((track) => {
          track.stop();
        });
    }

    streamRemotoAtual = null;

    transceptoresAtuais = {
      audio: null,
      video: null,
    };

    pendentes = [];

    candidatosVistos = new Set();

    respostaAplicada = false;
    aplicandoResposta = false;

    aoRemoto?.(null);
  }

  // ===================================================
  // ENCERRAMENTO COMPLETO
  // ===================================================

  function encerrar() {
    if (encerrada) {
      return;
    }

    encerrada = true;

    abortador.abort();

    ofertaPendente = null;

    const pararSala =
      unsubscribeSala;

    unsubscribeSala = () => {};

    pararSala();

    unsubscribeReconexao();

    unsubscribeReconexao = () => {};

    pedidoReconexaoPendente = null;

    fecharPeer();

    geracao = null;

    aoEstado?.("desconectado");

    // O MediaStream local pertence à interface.
    // SalaAtendimento.jsx libera a câmera e o microfone.
  }

  // ===================================================
  // TRATAMENTO DE ERROS
  // ===================================================

  function informarErro(erro) {
    if (
      !conexaoAtiva() ||
      erro?.name === "AbortError"
    ) {
      return;
    }

    if (
      erro?.code === "permission-denied"
    ) {
      encerrar();

      aoErro?.(
        "O acesso à sala foi encerrado ou não está mais autorizado."
      );

      return;
    }

    aoErro?.(
      erro?.message ||
      "Falha na conexão de vídeo."
    );

    aoEstado?.("erro");
  }

  function informarErroPeer(
    erro,
    atual,
    g
  ) {
    if (!peerAtivo(atual, g)) {
      return;
    }

    informarErro(erro);
  }

  // ===================================================
  // RECEBER CANDIDATO ICE REMOTO
  // ===================================================

  async function adicionarCandidato(
    dados,
    atual,
    g
  ) {
    if (!peerAtivo(atual, g)) {
      return;
    }

    if (!atual.remoteDescription) {
      pendentes.push({
        dados,
        geracao: g,
      });

      return;
    }

    try {
      await atual.addIceCandidate(
        new RTCIceCandidate(dados)
      );

    } catch (erro) {
      if (peerAtivo(atual, g)) {
        console.warn(
          "Falha ao aplicar candidato ICE:",
          erro?.name || "Erro ICE"
        );
      }
    }
  }

  // ===================================================
  // DESCARREGAR CANDIDATOS PENDENTES
  // ===================================================

  async function descarregarPendentes(
    atual,
    g
  ) {
    if (!peerAtivo(atual, g)) {
      return;
    }

    const lista = pendentes;

    pendentes = [];

    for (const item of lista) {
      if (!peerAtivo(atual, g)) {
        return;
      }

      if (item.geracao === g) {
        await adicionarCandidato(
          item.dados,
          atual,
          g
        );
      }
    }
  }

  // ===================================================
  // ESCUTAR CANDIDATOS ICE
  // ===================================================

  function escutarCandidatos(
    atual,
    g
  ) {
    unsubscribeCandidatos();

    candidatosVistos.clear();

    const referencia = collection(
      db,
      "salas",
      agendamentoId,
      ladoRemoto
    );

    const consulta = query(
      referencia,
      where("geracao", "==", g),
      limit(100)
    );

    unsubscribeCandidatos = onSnapshot(
      consulta,

      (snapshot) => {
        if (!peerAtivo(atual, g)) {
          return;
        }

        for (const documento of snapshot.docs) {
          if (!peerAtivo(atual, g)) {
            return;
          }

          if (
            candidatosVistos.has(documento.id)
          ) {
            continue;
          }

          candidatosVistos.add(
            documento.id
          );

          const dados =
            documento.data();

          if (
            dados.geracao === g &&
            dados.autorUid !== usuario.uid &&
            dados.candidato
          ) {
            void adicionarCandidato(
              dados.candidato,
              atual,
              g
            );
          }
        }
      },

      (erro) => {
        informarErroPeer(
          erro,
          atual,
          g
        );
      }
    );
  }

  // ===================================================
  // CRIAR CONEXÃO WEBRTC
  //
  // A conexão é criada independentemente da câmera e
  // do microfone. Os dois transceivers são negociados
  // desde o início, permitindo ativar ou substituir as
  // faixas locais posteriormente, sem nova oferta SDP.
  // ===================================================

  function faixaLocal(tipo) {
    return streamLocalAtual?.getTracks().find(t =>
      t.kind === tipo && t.readyState === "live" && t.enabled
    ) || null;
  }

  function publicarEstadoMidia() {
    if (canalMidia?.readyState !== "open") return;
    try {
      canalMidia.send(JSON.stringify({
        tipo: "midia",
        audio: Boolean(transceptoresAtuais.audio?.sender.track?.readyState === "live" && transceptoresAtuais.audio.sender.track.enabled),
        video: Boolean(transceptoresAtuais.video?.sender.track?.readyState === "live" && transceptoresAtuais.video.sender.track.enabled),
      }));
    } catch { /* canal em encerramento */ }
  }

  function configurarCanal(canal, atual, g) {
    if (!peerAtivo(atual, g) || canal.label !== "elora-midia") {
      canal.close();
      return;
    }
    canalMidia = canal;
    canal.onopen = () => { if (peerAtivo(atual, g)) publicarEstadoMidia(); };
    if (canal.readyState === "open") publicarEstadoMidia();
    canal.onmessage = ({ data }) => {
      if (!peerAtivo(atual, g) || typeof data !== "string" || data.length > 200) return;
      try {
        const valor = JSON.parse(data);
        if (valor.tipo === "midia" && typeof valor.audio === "boolean" && typeof valor.video === "boolean") {
          aoMidiaRemota?.({ audio: valor.audio, video: valor.video });
        }
      } catch { /* mensagem inválida */ }
    };
    canal.onclose = () => {
      if (peerAtivo(atual, g) && canalMidia === canal) {
        canalMidia = null;
        aoMidiaRemota?.(null);
      }
    };
  }

  // Ajusta qualidade/fluidez do que enviamos: prioriza movimento
  // contínuo (menos travadas) e limita o bitrate para não saturar
  // redes móveis. Falhas aqui nunca derrubam a chamada.
  async function otimizarEnvio(transceptor, tipo) {
    const sender = transceptor?.sender;
    const track = sender?.track;
    if (!sender || !track) return;
    try {
      track.contentHint = tipo === "video" ? "motion" : "speech";
    } catch { /* navegador sem contentHint */ }
    try {
      const params = sender.getParameters();
      if (!params.encodings?.length) params.encodings = [{}];
      const movel = window.matchMedia?.("(max-width: 760px)").matches;
      const alvo = tipo === "video"
        ? { maxBitrate: movel ? 900_000 : 1_800_000, maxFramerate: 30, priority: "high", networkPriority: "high" }
        : { maxBitrate: 48_000, priority: "high", networkPriority: "high" };
      let mudou = false;
      for (const [k, v] of Object.entries(alvo)) {
        if (params.encodings[0][k] !== v) { params.encodings[0][k] = v; mudou = true; }
      }
      if (tipo === "video" && params.degradationPreference !== "maintain-framerate") {
        params.degradationPreference = "maintain-framerate";
        mudou = true;
      }
      if (mudou) await sender.setParameters(params);
    } catch { /* parâmetros não suportados */ }
  }

  function otimizarTodosEnvios() {
    for (const tipo of ["audio", "video"]) {
      void otimizarEnvio(transceptoresAtuais[tipo], tipo);
    }
  }

  function sincronizarFaixas(atual, g) {
    const tarefa = filaMidia.catch(() => {}).then(async () => {
      if (!peerAtivo(atual, g)) return false;
      const { audio, video } = transceptoresAtuais;
      // O paciente pode ativar a mídia antes da oferta chegar.
      if (!audio || !video) return true;
      for (const [tipo, transceptor] of [["audio", audio], ["video", video]]) {
        if (!peerAtivo(atual, g)) return false;
        const track = faixaLocal(tipo);
        if (transceptor.sender.track !== track) await transceptor.sender.replaceTrack(track);
        await otimizarEnvio(transceptor, tipo);
      }
      if (!peerAtivo(atual, g)) return false;
      publicarEstadoMidia();
      return true;
    });
    filaMidia = tarefa;
    return tarefa;
  }

  async function associarOfertaRecebida(atual, g) {
    if (!peerAtivo(atual, g)) return;
    const negociados = atual.getTransceivers();
    for (const tipo of ["audio", "video"]) {
      const transceptor = negociados.find(t => t.receiver.track.kind === tipo && t.mid !== null);
      if (!transceptor) throw new Error(`Oferta SDP sem canal de ${tipo}. Reconecte ambos os participantes.`);
      transceptor.direction = "sendrecv";
      transceptoresAtuais[tipo] = transceptor;
    }
    await sincronizarFaixas(atual, g);
  }

  async function criarPeer(ice, g) {
    if (!conexaoAtiva()) {
      throw new Error(
        "A conexão já foi encerrada."
      );
    }

    fecharPeer();

    const atual =
      new RTCPeerConnection({
        ...ice,
        // Candidatos ICE coletados antes: a chamada conecta mais rápido.
        iceCandidatePoolSize: 4,
        bundlePolicy: "max-bundle",
      });

    peer = atual;

    geracao = g;

    let salaPublicada =
      !souPsicologo;

    let aguardandoPublicacao = [];

    aoEstado?.("conectando");

    // =================================================
    // RESERVAR CANAIS DE ÁUDIO E VÍDEO
    // =================================================

    if (souPsicologo) {
      transceptoresAtuais = {
        audio: atual.addTransceiver("audio", { direction: "sendrecv" }),
        video: atual.addTransceiver("video", { direction: "sendrecv" }),
      };
      configurarCanal(atual.createDataChannel("elora-midia"), atual, g);
    } else {
      // Nenhum addTransceiver antes de setRemoteDescription no paciente.
      atual.ondatachannel = ({ channel }) => configurarCanal(channel, atual, g);
    }

    // =================================================
    // RECEBER MÍDIA REMOTA
    // =================================================

    // Não dependemos de evento.streams[0], pois as faixas
    // são associadas a transceivers sem MediaStream remoto
    // obrigatório. Mantemos um único stream remoto estável.

    const remoto = new MediaStream();

    atual.ontrack = (evento) => {
      if (!peerAtivo(atual, g)) {
        return;
      }

      const track = evento.track;

      if (
        track &&
        !remoto
          .getTracks()
          .some((existente) => existente.id === track.id)
      ) {
        remoto.addTrack(track);
      }

      streamRemotoAtual = remoto;

      aoRemoto?.(new MediaStream(remoto.getTracks()));

      // Atualizar a interface quando o navegador sinalizar
      // que a faixa remota começou ou parou de receber mídia.
      track.onmute = () => {
        if (peerAtivo(atual, g)) {
          aoRemoto?.(new MediaStream(remoto.getTracks()));
        }
      };

      track.onunmute = () => {
        if (peerAtivo(atual, g)) {
          aoRemoto?.(new MediaStream(remoto.getTracks()));
        }
      };

      track.onended = () => {
        if (peerAtivo(atual, g)) {
          aoRemoto?.(new MediaStream(remoto.getTracks()));
        }
      };
    };

    // =================================================
    // ESTADO DA CONEXÃO
    // =================================================

    function atualizarEstado() {
      if (!peerAtivo(atual, g)) return;
      const estado = atual.connectionState;
      const iceEstado = atual.iceConnectionState;
      if (estado === "failed" || iceEstado === "failed") {
        aoEstado?.("desconectado");
        aoErro?.("Falha na conexão de rede. Tente reconectar.");
      } else if (estado === "closed" || estado === "disconnected" || iceEstado === "disconnected") {
        aoEstado?.("desconectado");
      } else if (estado === "connected" || (!estado && ["connected", "completed"].includes(iceEstado))) {
        aoEstado?.("conectado");
        otimizarTodosEnvios();
      } else {
        aoEstado?.("conectando");
      }
    }
    atual.onconnectionstatechange = atualizarEstado;
    atual.oniceconnectionstatechange = atualizarEstado;
    atual.onicecandidateerror = evento => {
      if (peerAtivo(atual, g)) console.warn("[ELORA WebRTC] ICE:", evento.errorCode);
    };
    if (souPsicologo) await sincronizarFaixas(atual, g);

    // =================================================
    // PUBLICAR CANDIDATO LOCAL
    // =================================================

    async function publicarCandidato(
      candidato
    ) {
      if (!peerAtivo(atual, g)) {
        return;
      }

      await addDoc(
        collection(
          db,
          "salas",
          agendamentoId,
          ladoLocal
        ),

        {
          autorUid: usuario.uid,
          geracao: g,
          candidato,
          criadoEm: serverTimestamp(),
        }
      );
    }

    // =================================================
    // RECEBER CANDIDATO LOCAL
    // =================================================

    atual.onicecandidate = (evento) => {
      if (
        !peerAtivo(atual, g) ||
        !evento.candidate
      ) {
        return;
      }

      const candidato =
        evento.candidate.toJSON();

      // O psicólogo só pode publicar candidatos
      // após criar a oferta no Firestore.

      if (!salaPublicada) {
        aguardandoPublicacao.push(
          candidato
        );

        return;
      }

      void publicarCandidato(
        candidato
      ).catch(async (erro) => {
        if (!peerAtivo(atual, g)) {
          return;
        }

        // Uma nova geração pode ter sido publicada
        // antes de um candidato anterior chegar.

        if (erro?.code === "permission-denied") {
          try {
            const sala =
              await getDocFromServer(salaRef);

            if (!peerAtivo(atual, g)) {
              return;
            }

            if (
              sala.exists() &&
              sala.data().geracao !== g
            ) {
              return;
            }

          } catch {
            // Manter o tratamento de autorização
            // caso a sala não esteja mais acessível.
          }
        }

        informarErroPeer(
          erro,
          atual,
          g
        );
      });
    };

    // =================================================
    // PUBLICAR CANDIDATOS ACUMULADOS
    // =================================================

    async function publicarPendentes() {
      if (!peerAtivo(atual, g)) {
        return;
      }

      salaPublicada = true;

      const lista =
        aguardandoPublicacao;

      aguardandoPublicacao = [];

      for (const candidato of lista) {
        if (!peerAtivo(atual, g)) {
          return;
        }

        await publicarCandidato(
          candidato
        );
      }
    }

    return {
      atual,
      publicarPendentes,
    };
  }

  // ===================================================
  // PACIENTE — SOLICITAR NOVA OFERTA
  //
  // Uma única solicitação por geração.
  // Confirmação realizada pelo servidor.
  // ===================================================

  async function solicitarNovaOferta(g) {
    if (
      !conexaoAtiva() ||
      souPsicologo ||
      geracaoSolicitada === g
    ) {
      return;
    }

    geracaoSolicitada = g;

    aoEstado?.("aguardando");

    try {
      await runTransaction(
        db,

        async transacao => {
          const sala =
            await transacao.get(salaRef);

          const pedido =
            await transacao.get(reconexaoRef);

          if (!conexaoAtiva()) {
            throw new Error(
              "Conexão encerrada."
            );
          }

          // Se outra oferta já chegou,
          // o listener será responsável por processá-la.

          if (
            !sala.exists() ||
            sala.data().geracao !== g
          ) {
            return;
          }

          if (
            pedido.exists() &&
            pedido.data().geracao === g
          ) {
            return;
          }

          transacao.set(reconexaoRef, {
            autorUid: usuario.uid,
            geracao: g,
            criadoEm: serverTimestamp(),
          });
        }
      );

    } catch (erro) {
      if (geracaoSolicitada === g) {
        geracaoSolicitada = null;
      }

      informarErro(erro);
    }
  }

  // ===================================================
  // PACIENTE — RESPONDER À OFERTA
  // ===================================================

  async function responderOferta(
    dados,
    ice
  ) {
    if (
      !conexaoAtiva() ||
      !dados?.oferta ||
      !dados?.geracao
    ) {
      return;
    }

    const g =
      dados.geracao;

    if (
      peer &&
      geracao === g
    ) {
      return;
    }

    // Uma oferta já respondida não pode
    // ser reutilizada.
    //
    // Em uma reconexão explícita, solicitar
    // também a renovação de ofertas sem resposta.

    const pedirNova =
      pedirOfertaInicial ||
      Boolean(dados.resposta);

    pedirOfertaInicial = false;

    if (
      pedirNova ||
      geracaoSolicitada === g
    ) {
      await solicitarNovaOferta(g);

      return;
    }

    let atual = null;

    try {
      const criada =
        await criarPeer(ice, g);

      atual = criada.atual;

      escutarCandidatos(
        atual,
        g
      );

      // Aplicar oferta remota.

      await atual.setRemoteDescription(
        dados.oferta
      );
      await associarOfertaRecebida(atual, g);

      if (!peerAtivo(atual, g)) {
        return;
      }

      await descarregarPendentes(
        atual,
        g
      );

      if (!peerAtivo(atual, g)) {
        return;
      }

      // Criar resposta.

      const resposta =
        await atual.createAnswer();

      if (!peerAtivo(atual, g)) {
        return;
      }

      await atual.setLocalDescription(
        resposta
      );

      if (!peerAtivo(atual, g)) {
        return;
      }

      // ===============================================
      // PUBLICAR RESPOSTA
      // ===============================================

      await runTransaction(
        db,

        async (transacao) => {
          const atualSala =
            await transacao.get(
              salaRef
            );

          if (!peerAtivo(atual, g)) {
            throw new Error(
              "Conexão encerrada."
            );
          }

          if (
            !atualSala.exists() ||
            atualSala.data().geracao !== g
          ) {
            throw Object.assign(
              new Error("Oferta substituída."),
              {
                code: "oferta-substituida",
              }
            );
          }

          if (atualSala.data().resposta) {
            throw Object.assign(
              new Error("Oferta já respondida."),
              {
                code: "oferta-respondida",
              }
            );
          }

          transacao.update(
            salaRef,

            {
              resposta: {
                type: resposta.type,
                sdp: resposta.sdp,
                geracao: g,
              },

              atualizadoEm:
                serverTimestamp(),
            }
          );
        }
      );

    } catch (erro) {
      if (atual && peerAtivo(atual, g)) {
        if (
          erro?.code === "oferta-substituida" ||
          erro?.code === "oferta-respondida"
        ) {
          fecharPeer();

          aoEstado?.("aguardando");

          if (
            erro.code === "oferta-respondida"
          ) {
            await solicitarNovaOferta(g);
          }

          return;
        }

        informarErro(erro);

      } else if (!atual && conexaoAtiva()) {
        informarErro(erro);
      }
    }
  }

  // ===================================================
  // PROCESSAR OFERTAS SEQUENCIALMENTE
  // ===================================================

  async function processarOfertas(ice) {
    if (
      processandoOfertas ||
      !conexaoAtiva()
    ) {
      return;
    }

    processandoOfertas = true;

    try {
      while (
        ofertaPendente &&
        conexaoAtiva()
      ) {
        const dados =
          ofertaPendente;

        ofertaPendente = null;

        await responderOferta(
          dados,
          ice
        );
      }

    } finally {
      processandoOfertas = false;
    }
  }

  // ===================================================
  // PSICÓLOGO — RECEBER RESPOSTA
  // ===================================================

  async function receberResposta(dados) {
    const atual = peer;

    const g = geracao;

    if (
      !peerAtivo(atual, g) ||
      !dados?.resposta ||
      dados.geracao !== g ||
      dados.resposta.geracao !== g ||
      respostaAplicada ||
      aplicandoResposta
    ) {
      return;
    }

    aplicandoResposta = true;

    try {
      await atual.setRemoteDescription({
        type: dados.resposta.type,
        sdp: dados.resposta.sdp,
      });

      if (!peerAtivo(atual, g)) {
        return;
      }

      respostaAplicada = true;

      await descarregarPendentes(
        atual,
        g
      );

    } catch (erro) {
      informarErroPeer(
        erro,
        atual,
        g
      );

    } finally {
      if (peerAtivo(atual, g)) {
        aplicandoResposta = false;
      }
    }
  }

  // ===================================================
  // PSICÓLOGO — PUBLICAR NOVA OFERTA
  // ===================================================

  async function criarOfertaPsicologo(ice) {
    if (!conexaoAtiva()) {
      return;
    }

    const g =
      crypto.randomUUID();

    const {
      atual,
      publicarPendentes,
    } = await criarPeer(ice, g);

    escutarCandidatos(
      atual,
      g
    );

    const oferta =
      await atual.createOffer();

    if (!peerAtivo(atual, g)) {
      return;
    }

    await atual.setLocalDescription(
      oferta
    );

    if (!peerAtivo(atual, g)) {
      return;
    }

    // =================================================
    // CRIAR OU ATUALIZAR DOCUMENTO DA SALA
    // =================================================

    await runTransaction(
      db,

      async (transacao) => {
        const sala =
          await transacao.get(
            salaRef
          );

        if (!peerAtivo(atual, g)) {
          throw new Error(
            "Conexão encerrada."
          );
        }

        const dados = {
          geracao: g,

          oferta: {
            type: oferta.type,
            sdp: oferta.sdp,
          },

          resposta: null,

          atualizadoEm:
            serverTimestamp(),
        };

        if (sala.exists()) {
          transacao.update(
            salaRef,
            dados
          );

        } else {
          transacao.set(
            salaRef,

            {
              ...dados,

              criadoEm:
                serverTimestamp(),
            }
          );
        }
      }
    );

    if (!peerAtivo(atual, g)) {
      return;
    }

    await publicarPendentes();
  }

  // ===================================================
  // PSICÓLOGO — ATENDER PEDIDOS DE RECONEXÃO
  // ===================================================

  async function processarReconexoes(ice) {
    if (
      processandoReconexao ||
      !conexaoAtiva()
    ) {
      return;
    }

    processandoReconexao = true;

    try {
      while (
        pedidoReconexaoPendente &&
        conexaoAtiva()
      ) {
        const pedido =
          pedidoReconexaoPendente;

        pedidoReconexaoPendente = null;

        if (pedido.geracao !== geracao) {
          continue;
        }

        await criarOfertaPsicologo(ice);
      }

    } catch (erro) {
      informarErro(erro);

    } finally {
      processandoReconexao = false;
    }
  }

  // ===================================================
  // ESCUTAR PEDIDOS DE RECONEXÃO
  // ===================================================

  function escutarReconexao(ice) {
    if (
      !souPsicologo ||
      !conexaoAtiva()
    ) {
      return;
    }

    const parar = onSnapshot(
      reconexaoRef,

      {
        includeMetadataChanges: true,
      },

      snapshot => {
        if (
          !conexaoAtiva() ||
          !snapshot.exists() ||
          snapshot.metadata.fromCache ||
          snapshot.metadata.hasPendingWrites
        ) {
          return;
        }

        const pedido =
          snapshot.data();

        if (
          pedido.geracao !== geracao ||
          pedido.autorUid === usuario.uid
        ) {
          return;
        }

        pedidoReconexaoPendente =
          pedido;

        void processarReconexoes(ice);
      },

      informarErro
    );

    if (!conexaoAtiva()) {
      parar();

    } else {
      unsubscribeReconexao =
        parar;
    }
  }

  // ===================================================
  // ESCUTAR DOCUMENTO DA SALA
  // ===================================================

  function escutarSala(ice) {
    if (!conexaoAtiva()) {
      return;
    }

    const parar = onSnapshot(
      salaRef,

      {
        includeMetadataChanges: true,
      },

      (snapshot) => {
        if (!conexaoAtiva()) {
          return;
        }

        if (
          snapshot.metadata.fromCache ||
          snapshot.metadata.hasPendingWrites
        ) {
          return;
        }

        if (!snapshot.exists()) {
          pedirOfertaInicial = false;

          return;
        }

        const dados =
          snapshot.data();

        if (souPsicologo) {
          void receberResposta(
            dados
          );

        } else {
          ofertaPendente =
            dados;

          void processarOfertas(
            ice
          );
        }
      },

      informarErro
    );

    if (!conexaoAtiva()) {
      parar();

      return;
    }

    unsubscribeSala = parar;
  }

  // ===================================================
  // INICIAR NEGOCIAÇÃO
  // ===================================================

  async function iniciar() {
    try {
      const ice =
        await configuracaoICE(
          abortador.signal
        );

      if (!conexaoAtiva()) {
        return;
      }

      aoEstado?.("aguardando");

      if (souPsicologo) {
        await criarOfertaPsicologo(
          ice
        );
      }

      if (!conexaoAtiva()) {
        return;
      }

      escutarSala(ice);

      escutarReconexao(ice);

    } catch (erro) {
      informarErro(erro);
    }
  }

  // ===================================================
  // EXECUTAR CONEXÃO
  // ===================================================

  void iniciar();

  // ===================================================
  // ATUALIZAR MÍDIA LOCAL
  //
  // Pode ser chamado antes ou depois da conexão WebRTC.
  // Se o PeerConnection ainda não existir, guardamos o
  // stream para associá-lo quando os transceivers forem
  // criados. Se já existir, substituímos as faixas sem
  // renegociar a sessão.
  // ===================================================

  async function definirMidiaLocal(novoStream) {
    if (!conexaoAtiva()) {
      throw new Error(
        "A conexão não está mais ativa."
      );
    }

    if (
      novoStream !== null &&
      typeof novoStream?.getTracks !== "function"
    ) {
      throw new Error(
        "O stream de mídia informado é inválido."
      );
    }

    streamLocalAtual = novoStream;

    const atual = peer;
    const g = geracao;
    if (!peerAtivo(atual, g)) return true;
    return sincronizarFaixas(atual, g);
  }

  // ===================================================
  // DIAGNÓSTICO DA CONEXÃO
  // ===================================================

  async function obterDiagnostico() {
    const atual = peer;

    if (!atual || atual.signalingState === "closed") {
      return {
        disponivel: false,
        connectionState: "closed",
        iceConnectionState: "closed",
        signalingState: "closed",
        tipoCandidatoLocal: null,
        tipoCandidatoRemoto: null,
        rttMs: null,
        perdaPacotes: null,
      };
    }

    const relatorio = await atual.getStats();

    let parSelecionado = null;
    let candidatoLocal = null;
    let candidatoRemoto = null;
    let pacotesRecebidos = 0;
    let pacotesPerdidos = 0;

    relatorio.forEach((item) => {
      if (
        item.type === "candidate-pair" &&
        item.state === "succeeded" &&
        (item.nominated || item.selected)
      ) {
        parSelecionado = item;
      }
    });

    relatorio.forEach(item => {
      if (item.type === "transport" && item.selectedCandidatePairId) {
        parSelecionado = relatorio.get(item.selectedCandidatePairId) || parSelecionado;
      }
    });

    if (parSelecionado) {
      candidatoLocal = relatorio.get(
        parSelecionado.localCandidateId
      );

      candidatoRemoto = relatorio.get(
        parSelecionado.remoteCandidateId
      );
    }

    relatorio.forEach((item) => {
      if (
        item.type === "inbound-rtp" &&
        !item.isRemote
      ) {
        pacotesRecebidos += item.packetsReceived || 0;
        pacotesPerdidos += item.packetsLost || 0;
      }
    });

    const totalPacotes =
      pacotesRecebidos + pacotesPerdidos;

    return {
      disponivel: true,
      connectionState: atual.connectionState,
      iceConnectionState: atual.iceConnectionState,
      iceGatheringState: atual.iceGatheringState,
      signalingState: atual.signalingState,
      canais: atual.getTransceivers().map(t => ({ tipo: t.receiver.track.kind, mid: t.mid, direction: t.direction, currentDirection: t.currentDirection, enviando: Boolean(t.sender.track), recebendo: !t.receiver.track.muted })),
      tipoCandidatoLocal:
        candidatoLocal?.candidateType || null,
      tipoCandidatoRemoto:
        candidatoRemoto?.candidateType || null,
      protocoloLocal:
        candidatoLocal?.protocol || null,
      rttMs: Number.isFinite(
        parSelecionado?.currentRoundTripTime
      )
        ? Math.round(
            parSelecionado.currentRoundTripTime * 1000
          )
        : null,
      bitrateSaida:
        parSelecionado?.availableOutgoingBitrate || null,
      pacotesRecebidos,
      pacotesPerdidos,
      percentualPerda: totalPacotes > 0
        ? Number(
            (pacotesPerdidos / totalPacotes * 100).toFixed(2)
          )
        : null,
    };
  }

  // ===================================================
  // CONTROLADOR PÚBLICO
  // ===================================================

  return {
    encerrar,

    definirMidiaLocal,

    obterDiagnostico,

    estaEncerrada() {
      return encerrada;
    },
  };
}