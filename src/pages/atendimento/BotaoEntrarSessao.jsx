/**
 * ELORA — BOTÃO ENTRAR NA SESSÃO
 * Autor: Nicolas Stringari da Silva
 * BETA 0.1
 */

import {
  useEffect,
  useState,
} from "react";

import {
  useNavigate,
} from "react-router-dom";

import { auth } from "../../firebase";

import {
  avaliarJanelaAtendimento,
  avaliarFinalizacaoAtendimento,
} from "../../utils/janelaAtendimento";

import "./AtendimentoAgendado.css";

export default function BotaoEntrarSessao({
  agendamento,
  className = "",
}) {
  const navigate = useNavigate();

  const [agora, setAgora] =
    useState(Date.now());

  // ===================================================
  // ATUALIZAR HORÁRIO
  // ===================================================

  useEffect(() => {
    function atualizar() {
      setAgora(Date.now());
    }

    atualizar();

    const intervalo =
      window.setInterval(
        atualizar,
        5000
      );

    window.addEventListener(
      "focus",
      atualizar
    );

    return () => {
      window.clearInterval(intervalo);

      window.removeEventListener(
        "focus",
        atualizar
      );
    };
  }, []);

  // ===================================================
  // VALIDAR AGENDAMENTO
  // ===================================================

  if (
    !agendamento ||
    typeof agendamento.id !== "string" ||
    !agendamento.id ||
    agendamento.id.includes("/") ||
    agendamento.id.length > 128 ||
    agendamento.id === "demo" ||
    agendamento.id.startsWith("demo-") ||
    agendamento.status !== "confirmado" ||
    agendamento.modalidade !== "online"
  ) {
    return null;
  }

  const usuario = auth.currentUser;

  if (
    !usuario ||
    !usuario.emailVerified ||
    ![
      agendamento.pacienteUid,
      agendamento.psicologoUid,
    ].includes(usuario.uid)
  ) {
    return null;
  }

  const profissional =
    usuario.uid === agendamento.psicologoUid;

  // ===================================================
  // DISPONIBILIDADE DA VIDEOCHAMADA
  // ===================================================

  const janela =
    avaliarJanelaAtendimento(
      agendamento,
      agora
    );

  // ===================================================
  // POSSIBILIDADE DE FINALIZAÇÃO
  // ===================================================

  const finalizacao =
    avaliarFinalizacaoAtendimento(
      agendamento,
      usuario.uid,
      agora
    );

  const revisarAnotacoes =
    profissional &&
    !janela.liberado &&
    finalizacao.liberado &&
    finalizacao.horarioEncerrado;

  const liberado =
    janela.liberado ||
    revisarAnotacoes;

  // ===================================================
  // NAVEGAÇÃO
  // ===================================================

  function entrar() {
    const conta = auth.currentUser;

    if (
      !conta ||
      conta.uid !== usuario.uid ||
      !conta.emailVerified
    ) {
      return;
    }

    const horarioAtual = Date.now();

    const janelaAtual =
      avaliarJanelaAtendimento(
        agendamento,
        horarioAtual
      );

    const finalizacaoAtual =
      avaliarFinalizacaoAtendimento(
        agendamento,
        conta.uid,
        horarioAtual
      );

    const podeRevisar =
      profissional &&
      finalizacaoAtual.liberado &&
      finalizacaoAtual.horarioEncerrado;

    if (
      !janelaAtual.liberado &&
      !podeRevisar
    ) {
      setAgora(horarioAtual);
      return;
    }

    navigate(
      `/atendimento/${encodeURIComponent(
        agendamento.id
      )}`
    );
  }

  // ===================================================
  // TEXTO DO BOTÃO
  // ===================================================

  const rotulo =
    janela.liberado
      ? "Entrar na sessão"
      : revisarAnotacoes
        ? "Finalizar atendimento"
        : "Sala indisponível agora";

  const motivo =
    revisarAnotacoes
      ? "O horário terminou. Você pode revisar suas anotações e concluir o atendimento."
      : janela.motivo;

  // ===================================================
  // INTERFACE
  // ===================================================

  return (
    <div className="ea-botao-wrap">
      <button
        type="button"
        className={
          className ||
          "ea-botao-entrar"
        }
        disabled={!liberado}
        title={motivo}
        onClick={entrar}
      >
        {rotulo}
      </button>

      {(!liberado || revisarAnotacoes) && (
        <small className="ea-explicacao">
          {motivo}
        </small>
      )}
    </div>
  );
}