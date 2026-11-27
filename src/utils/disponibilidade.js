// ELORA — MOTOR DE DISPONIBILIDADE
// BETA 0.1

export const DIAS_SEMANA = [
  ["dom", "Domingo"],
  ["seg", "Segunda-feira"],
  ["ter", "Terça-feira"],
  ["qua", "Quarta-feira"],
  ["qui", "Quinta-feira"],
  ["sex", "Sexta-feira"],
  ["sab", "Sábado"],
];

export const DURACOES = [
  30, 40, 45, 50, 60, 90,
];

export const INTERVALOS = [
  0, 5, 10, 15, 30,
];

export const LIMITES = [
  "ultimo_inicio",
  "fim_expediente",
];

export const FUSO_DISPONIBILIDADE =
  "America/Sao_Paulo";

// CONFIGURAÇÃO INICIAL

export function criarDisponibilidadePadrao() {
  return {
    duracao: 60,
    intervalo: 0,
    limite: "ultimo_inicio",

    dias: Object.fromEntries(
      DIAS_SEMANA.map(([id], i) => [
        id,
        {
          ativo: i >= 1 && i <= 5,
          inicio: 18 * 60,
          fim: 22 * 60,
        },
      ])
    ),
  };
}

// CONVERSÃO DE HORÁRIOS

export function formatarMinutos(valor) {
  return `${String(
    Math.floor(valor / 60)
  ).padStart(2, "0")}:${String(
    valor % 60
  ).padStart(2, "0")}`;
}

export function converterHora(hora) {
  if (hora === "24:00") return 1440;

  if (
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hora)
  ) {
    return NaN;
  }

  const [h, m] = hora.split(":").map(Number);

  return h * 60 + m;
}

function minutosValidos(valor, maximo) {
  return (
    Number.isInteger(valor) &&
    valor >= 0 &&
    valor <= maximo &&
    valor % 5 === 0
  );
}

// VALIDAÇÃO DA DISPONIBILIDADE

export function validarDisponibilidade(config) {
  if (
    !config ||
    !DURACOES.includes(config.duracao) ||
    !INTERVALOS.includes(config.intervalo) ||
    !LIMITES.includes(config.limite)
  ) {
    throw new Error(
      "Configuração de duração ou intervalo inválida."
    );
  }

  const dias = {};

  for (const [id, nome] of DIAS_SEMANA) {
    const dia = config.dias?.[id];

    if (
      !dia ||
      typeof dia.ativo !== "boolean" ||
      !minutosValidos(dia.inicio, 1435) ||
      !minutosValidos(dia.fim, 1440)
    ) {
      throw new Error(
        `Horário inválido: ${nome}.`
      );
    }

    if (
      dia.ativo &&
      (
        dia.fim < dia.inicio ||
        (
          config.limite === "ultimo_inicio" &&
          dia.fim + config.duracao > 1440
        ) ||
        (
          config.limite === "fim_expediente" &&
          dia.inicio + config.duracao > dia.fim
        )
      )
    ) {
      throw new Error(
        `Ajuste o período de ${nome}. A sessão deve caber no mesmo dia.`
      );
    }

    dias[id] = {
      ativo: dia.ativo,
      inicio: dia.inicio,
      fim: dia.fim,
    };
  }

  return {
    duracao: config.duracao,
    intervalo: config.intervalo,
    limite: config.limite,
    dias,
  };
}

// GERAR HORÁRIOS DE UM DIA DA SEMANA

export function gerarHorariosDia(config, diaId) {
  const dados = validarDisponibilidade(config);

  const dia = dados.dias[diaId];

  if (!dia?.ativo) return [];

  const ultimo =
    dados.limite === "ultimo_inicio"
      ? dia.fim
      : dia.fim - dados.duracao;

  const horarios = [];

  for (
    let inicio = dia.inicio;
    inicio <= ultimo &&
    inicio + dados.duracao <= 1440;
    inicio += dados.duracao + dados.intervalo
  ) {
    horarios.push({
      hora: formatarMinutos(inicio),

      termino: formatarMinutos(
        inicio + dados.duracao
      ),

      inicioMin: inicio,

      fimMin: inicio + dados.duracao,

      duracao: dados.duracao,
    });
  }

  return horarios;
}

// GERAR HORÁRIOS DE UMA DATA ESPECÍFICA

export function gerarHorariosParaData(
  config,
  data
) {
  if (
    typeof data !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data)
  ) {
    throw new Error("Data inválida.");
  }

  const objeto = new Date(
    `${data}T12:00:00Z`
  );

  if (
    !Number.isFinite(objeto.getTime()) ||
    objeto.toISOString().slice(0, 10) !== data
  ) {
    throw new Error("Data inválida.");
  }

  return gerarHorariosDia(
    config,
    DIAS_SEMANA[objeto.getUTCDay()][0]
  );
}