
 // Elora — política de sessão do navegador (camada de interface).
// NÃO substitui a validação das regras Firestore e do backend.
export const INATIVIDADE_LIMITE_MS = 30 * 60 * 1000;
export const INATIVIDADE_AVISO_MS = 25 * 60 * 1000;
export const CHAMADA_MAXIMA_MS = 75 * 60 * 1000;

export const CHAVE_SESSAO_ELORA = "elora:sessao:v1";

export function lerSessaoElora(uid) {
  if (!uid) return null;

  try {
    const registro = JSON.parse(
      window.localStorage.getItem(CHAVE_SESSAO_ELORA) || "null"
    );

    if (
      registro?.uid !== uid ||
      !Number.isFinite(registro?.ultimaAtividade) ||
      !Number.isFinite(registro?.inicio) ||
      registro.ultimaAtividade > Date.now() + 5000
    ) {
      return null;
    }

    return registro;
  } catch {
    return null;
  }
}

export function iniciarSessaoElora(uid, tipo) {
  const agora = Date.now();

  window.localStorage.setItem(
    CHAVE_SESSAO_ELORA,
    JSON.stringify({
      uid,
      tipo: tipo === "psicologo" ? "psicologo" : "paciente",
      inicio: agora,
      ultimaAtividade: agora,
    })
  );
}

export function estadoSessaoElora(uid, agora = Date.now()) {
  const registro = lerSessaoElora(uid);
  if (!registro) {
    return {
      valida: false,
      aviso: false,
      restanteMs: 0,
    };
  }

  const decorrido = Math.max(0, agora - registro.ultimaAtividade);
  const valida = decorrido < INATIVIDADE_LIMITE_MS;

  return {
    valida,
    aviso: valida && decorrido >= INATIVIDADE_AVISO_MS,
    restanteMs: Math.max(0, INATIVIDADE_LIMITE_MS - decorrido),
  };
}

export function registrarAtividadeElora(uid, agora = Date.now()) {
  if (!estadoSessaoElora(uid, agora).valida) return false;

  const registro = lerSessaoElora(uid);
  if (!registro) return false;

  try {
    window.localStorage.setItem(
      CHAVE_SESSAO_ELORA,
      JSON.stringify({
        ...registro,
        ultimaAtividade: agora,
      })
    );

    return true;
  } catch {
    return false;
  }
}

export function limparSessaoElora() {
  try {
    window.localStorage.removeItem(CHAVE_SESSAO_ELORA);
  } catch {
    // Se o armazenamento estiver indisponível,
    // o signOut ainda será executado.
  }
}
