import { useState } from "react";

import { sendPasswordResetEmail } from "firebase/auth";

import { auth } from "../../firebase";

import "./ConfiguracoesPsicologo.css";

// =====================================================
// ELORA — CONFIGURAÇÕES (psicólogo) — ESBOÇO
//
// Itens com selo "Em breve" são apenas o desenho da tela:
// ainda não gravam nada. Funcionais agora:
//   • enviar e-mail de redefinição de senha
//   • atalho para a disponibilidade (Minha Agenda)
//   • consentimento do ditado por voz
// =====================================================

const CHAVE_VOZ = "elora:consentimentoVoz";

function lerConsentimentoVoz() {
  try {
    return localStorage.getItem(CHAVE_VOZ) === "1";
  } catch {
    return false;
  }
}

function Selo({ children = "Em breve" }) {
  return <span className="cf-selo">{children}</span>;
}

function Interruptor({ ligado, desativado, rotulo, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={desativado}
      className={`cf-switch ${ligado ? "on" : ""}`}
      onClick={() => onChange?.(!ligado)}
    >
      <i />
    </button>
  );
}

function Linha({ titulo, descricao, children, breve = false }) {
  return (
    <div className={`cf-linha ${breve ? "breve" : ""}`}>
      <div className="cf-texto">
        <strong>
          {titulo}
          {breve && <Selo />}
        </strong>

        {descricao && <small>{descricao}</small>}
      </div>

      <div className="cf-controle">{children}</div>
    </div>
  );
}

function Bloco({ titulo, subtitulo, children }) {
  return (
    <section className="cf-bloco">
      <header>
        <h3>{titulo}</h3>
        {subtitulo && <p>{subtitulo}</p>}
      </header>

      <div className="cf-linhas">{children}</div>
    </section>
  );
}

export default function ConfiguracoesPsicologo({
  email,
  emailVerificado,
  podeAgenda,
  onAbrirDisponibilidade,
}) {
  const [msgSenha, setMsgSenha] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [voz, setVoz] = useState(lerConsentimentoVoz);

  async function redefinirSenha() {
    if (!email || enviando) return;

    setEnviando(true);
    setMsgSenha("");

    try {
      await sendPasswordResetEmail(auth, email);

      setMsgSenha(`Enviamos o link de redefinição para ${email}.`);
    } catch {
      setMsgSenha(
        "Não foi possível enviar agora. Tente novamente em instantes."
      );
    } finally {
      setEnviando(false);
    }
  }

  function revogarVoz() {
    try {
      localStorage.removeItem(CHAVE_VOZ);
    } catch {
      /* nada a remover */
    }

    setVoz(false);
  }

  return (
    <div className="cf">
      <Bloco
        titulo="Conta e segurança"
        subtitulo="Acesso e proteção da sua conta profissional."
      >
        <Linha
          titulo="E-mail da conta"
          descricao={emailVerificado ? "E-mail confirmado" : "E-mail ainda não confirmado"}
        >
          <span className="cf-valor">{email || "—"}</span>
        </Linha>

        <Linha
          titulo="Senha"
          descricao="Enviamos um link seguro para o seu e-mail cadastrado."
        >
          <button
            type="button"
            className="cf-botao"
            disabled={!email || enviando}
            onClick={redefinirSenha}
          >
            {enviando ? "Enviando..." : "Redefinir senha"}
          </button>
        </Linha>

        {msgSenha && (
          <p className="cf-aviso" role="status">
            {msgSenha}
          </p>
        )}

        <Linha
          breve
          titulo="Encerrar sessão em outros dispositivos"
          descricao="Sai da conta em todos os aparelhos, exceto este."
        >
          <button type="button" className="cf-botao" disabled>
            Encerrar
          </button>
        </Linha>
      </Bloco>

      <Bloco
        titulo="Atendimento e agenda"
        subtitulo="Como você recebe novos pacientes."
      >
        <Linha
          titulo="Disponibilidade"
          descricao="Dias, horários, duração e intervalos das sessões."
        >
          <button
            type="button"
            className="cf-botao principal"
            disabled={!podeAgenda}
            onClick={onAbrirDisponibilidade}
          >
            Gerenciar
          </button>
        </Linha>

        <Linha
          breve
          titulo="Aceitar novos agendamentos"
          descricao="Pause temporariamente sem apagar sua agenda."
        >
          <Interruptor ligado desativado rotulo="Aceitar novos agendamentos" />
        </Linha>

        <Linha
          breve
          titulo="Antecedência mínima para agendar"
          descricao="Evita marcações em cima da hora."
        >
          <select disabled defaultValue="2" aria-label="Antecedência mínima">
            <option value="0">Sem mínimo</option>
            <option value="2">2 horas</option>
            <option value="12">12 horas</option>
            <option value="24">24 horas</option>
          </select>
        </Linha>

        <Linha
          breve
          titulo="Pronto-socorro psicológico"
          descricao="Horários em que você pode ser acionado no plantão."
        >
          <Interruptor desativado rotulo="Plantão" />
        </Linha>
      </Bloco>

      <Bloco
        titulo="Notificações"
        subtitulo="Escolha o que deve avisar você."
      >
        <Linha breve titulo="Nova solicitação de atendimento">
          <Interruptor ligado desativado rotulo="Nova solicitação" />
        </Linha>

        <Linha breve titulo="Lembrete de sessão (1 hora antes)">
          <Interruptor ligado desativado rotulo="Lembrete de sessão" />
        </Linha>

        <Linha breve titulo="Cancelamentos e remarcações">
          <Interruptor ligado desativado rotulo="Cancelamentos" />
        </Linha>

        <Linha breve titulo="Receber também por e-mail">
          <Interruptor desativado rotulo="E-mail" />
        </Linha>
      </Bloco>

      <Bloco
        titulo="Privacidade e dados"
        subtitulo="Controle do uso dos seus dados e recursos de voz."
      >
        <Linha
          titulo="Transcrição por voz"
          descricao={
            voz
              ? "Você aceitou o aviso: o áudio é processado pelo serviço de voz do navegador."
              : "Você será avisado antes do primeiro uso do ditado."
          }
        >
          {voz ? (
            <button
              type="button"
              className="cf-botao"
              onClick={revogarVoz}
            >
              Revogar consentimento
            </button>
          ) : (
            <span className="cf-valor">Não autorizado</span>
          )}
        </Linha>

        <Linha
          breve
          titulo="Baixar meus dados"
          descricao="Exporta as informações da sua conta (LGPD)."
        >
          <button type="button" className="cf-botao" disabled>
            Solicitar
          </button>
        </Linha>

        <Linha
          breve
          titulo="Encerrar minha conta"
          descricao="Pedido de desativação do perfil profissional."
        >
          <button type="button" className="cf-botao perigo" disabled>
            Solicitar
          </button>
        </Linha>
      </Bloco>

      <Bloco
        titulo="Aparência"
        subtitulo="Ajustes de leitura e conforto visual."
      >
        <Linha breve titulo="Tema">
          <select disabled defaultValue="escuro" aria-label="Tema">
            <option value="escuro">Escuro (atual)</option>
            <option value="claro">Claro</option>
            <option value="auto">Seguir o sistema</option>
          </select>
        </Linha>

        <Linha breve titulo="Tamanho do texto">
          <select disabled defaultValue="normal" aria-label="Tamanho do texto">
            <option value="normal">Normal</option>
            <option value="grande">Grande</option>
          </select>
        </Linha>

        <Linha breve titulo="Reduzir animações">
          <Interruptor desativado rotulo="Reduzir animações" />
        </Linha>
      </Bloco>
    </div>
  );
}
