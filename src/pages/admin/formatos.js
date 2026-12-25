export function dataCurta(iso) {
  return iso
    ? new Date(iso).toLocaleDateString("pt-BR")
    : "—";
}

export function dataHora(iso) {
  return iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
}

export function horaRelativa(iso) {
  if (!iso) return "";

  const d = new Date(iso);
  const hoje = new Date();
  const hora = d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (d.toDateString() === hoje.toDateString()) {
    return `Hoje às ${hora}`;
  }

  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);

  if (d.toDateString() === ontem.toDateString()) {
    return `Ontem às ${hora}`;
  }

  return `${d.toLocaleDateString("pt-BR")} às ${hora}`;
}

export const ROTULO_STATUS_ATENDIMENTO = {
  solicitado: "Solicitado",
  pendente: "Pendente",
  aceito: "Aceito",
  confirmado: "Confirmado",
  recusado: "Recusado",
  cancelado: "Cancelado",
  encerrado: "Encerrado",
  expirado: "Expirado",
};
