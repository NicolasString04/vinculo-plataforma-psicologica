// Controle de "notificação do plantão já vista".
// Guardado em localStorage para não reaparecer ao reabrir o site.

const EVENTO = "elora:plantao-lido";

function chave(uid, pedido) {
  return uid && pedido
    ? `elora:plantao:lido:${uid}:${pedido.id}:${pedido.status}`
    : "";
}

export function plantaoFoiLido(uid, pedido) {
  const k = chave(uid, pedido);
  if (!k) return false;
  try {
    return Boolean(
      localStorage.getItem(k) || sessionStorage.getItem(k)
    );
  } catch {
    return false;
  }
}

export function marcarPlantaoLido(uid, pedido) {
  const k = chave(uid, pedido);
  if (!k) return;
  try {
    localStorage.setItem(k, "1");
  } catch {
    /* sem storage: o estado em memória continua valendo */
  }
  window.dispatchEvent(new Event(EVENTO));
}

export function escutarPlantaoLido(callback) {
  window.addEventListener(EVENTO, callback);
  return () => window.removeEventListener(EVENTO, callback);
}

// Pedido pendente sempre notifica; os demais só até serem vistos.
export function plantaoNotificavel(uid, pedido) {
  if (!pedido) return false;
  if (pedido.status === "pendente") return true;
  return !plantaoFoiLido(uid, pedido);
}
