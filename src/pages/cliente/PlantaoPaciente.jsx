import { useEffect, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../../firebase";
import BotaoEntrarSessao from "../atendimento/BotaoEntrarSessao";
import { Link } from "react-router-dom";
import "./PlantaoPaciente.css";

const TITULOS = {
  pendente: "Aguardando o profissional",
  aceito: "Atendimento aceito",
  recusado: "Atendimento recusado",
  cancelado: "Solicitação cancelada",
  expirado: "Prazo de resposta encerrado",
};
export function tituloPlantao(pedido) {
  return TITULOS[pedido?.status] || "Plantão Psicológico";
}
function chaveLida(uid, pedido) {
  return pedido ? `elora:plantao:lido:${uid}:${pedido.id}:${pedido.status}` : "";
}
function foiLida(chave) {
  try { return Boolean(chave && sessionStorage.getItem(chave)); }
  catch { return false; }
}
function marcarLida(chave) {
  try { if (chave) sessionStorage.setItem(chave, "1"); }
  catch { /* Estado local continua funcionando. */ }
}

export default function PlantaoPaciente({ uid, controle, profissional = null, abrirEstado = false, onFechar, bloqueado = false }) {
  const { pedido, verificado, carregando, erro, erroAcao, ocupado } = controle;
  const [motivo, setMotivo] = useState("");
  const [confirmado, setConfirmado] = useState(false);
  const [agora, setAgora] = useState(Date.now);
  const [lido, setLido] = useState("");
  const [registro, setRegistro] = useState(null);
  const [erroSala, setErroSala] = useState("");
  const dialogo = useRef(null);
  const chave = chaveLida(uid, pedido);
  const pendente = pedido?.status === "pendente";
  const recente = pedido && (pendente || agora - pedido.expiraEm < 5 * 60000);
  const automatico = verificado && recente && chave !== lido && !foiLida(chave);
  const aberto = !bloqueado && Boolean(profissional || abrirEstado || automatico);
  const formulario = Boolean(profissional && !pendente);
  const aceitoId = !formulario && pedido?.status === "aceito" ? pedido.agendamentoId : null;
  const atendimento = registro?.id === aceitoId && registro?.pacienteUid === uid ? registro : null;
  useEffect(() => {
    setMotivo("");
    setConfirmado(false);
  }, [profissional?.id, uid]);
  useEffect(() => {
    const timer = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const el = dialogo.current;
    if (aberto && el && !el.open) el.showModal();
    if (!aberto && el?.open) el.close();
  }, [aberto]);
  useEffect(() => {
    setRegistro(null);
    setErroSala("");
    if (!uid || !aceitoId || !aberto || !verificado) return;
    let vivo = true;
    const parar = onSnapshot(doc(db, "agendamentos", aceitoId), { includeMetadataChanges: true }, snap => {
      if (!vivo || auth.currentUser?.uid !== uid) return;
      const a = snap.data();
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) {
        setRegistro(null);
        return;
      }
      if (!snap.exists() || a.pacienteUid !== uid || a.tipoAtendimento !== "espontaneo" ||
          a.solicitacaoPlantaoId !== pedido.id || a.psicologoUid !== pedido.psicologoUid) {
        setRegistro(null);
        setErroSala("Não foi possível confirmar o atendimento no Firebase.");
        return;
      }
      setRegistro({ ...a, id: snap.id });
      setErroSala("");
    }, () => {
      if (vivo) { setRegistro(null); setErroSala("Não foi possível confirmar a sala. Consulte Meus Atendimentos."); }
    });
    return () => { vivo = false; parar(); };
  }, [uid, aceitoId, aberto, verificado, pedido?.id, pedido?.psicologoUid]);
  function fechar() {
    if (ocupado) return;
    marcarLida(chave);
    setLido(chave);
    controle.limparErro();
    onFechar?.();
  }
  async function enviar(evento) {
    evento.preventDefault();
    if (!formulario || !confirmado || !verificado || ocupado || pendente) return;
    const ok = await controle.solicitar(profissional, motivo.trim());
    if (ok) onFechar?.(); // O status pendente abre o modal automaticamente.
  }
  const segundos = Math.max(0, Math.ceil(((pedido?.expiraEm || 0) - agora) / 1000));
  const contagem = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
  return (
    <dialog ref={dialogo} className="epp-dialogo" aria-labelledby="epp-titulo" onCancel={e => { e.preventDefault(); fechar(); }}>
      {aberto && <div className="epp-conteudo">
        <button type="button" className="epp-fechar" aria-label="Fechar" onClick={fechar} disabled={ocupado}>×</button>
        <p className="epp-sobretitulo">ELORA · BETA 0.1</p>
        <h2 id="epp-titulo">{formulario ? "Solicitar atendimento" : tituloPlantao(pedido)}</h2>
        {formulario ? <form onSubmit={enviar}>
          <p><strong>{profissional.nome}</strong></p>
          <p>Atendimento online {profissional.duracaoPlantao ? `· ${profissional.duracaoPlantao} minutos` : ""}.</p>
          <p className="epp-aviso">Ambiente de testes, sem verificação de CRP. Não utilize este recurso para emergências ou atendimentos clínicos reais.</p>
          <label htmlFor="epp-motivo">Motivo fictício (opcional)</label>
          <textarea id="epp-motivo" maxLength={300} rows={3} value={motivo} disabled={ocupado} onChange={e => setMotivo(e.target.value)} placeholder="Descreva uma situação de teste, sem informações clínicas reais." />
          <small>{motivo.length}/300</small>
          <label className="epp-confirmacao"><input type="checkbox" checked={confirmado} disabled={ocupado} onChange={e => setConfirmado(e.target.checked)} /> Confirmo que este atendimento utiliza relatos fictícios.</label>
          <button type="submit" className="epp-principal" disabled={!confirmado || !verificado || ocupado}>{ocupado ? "Enviando..." : "Solicitar atendimento"}</button>
        </form> : pedido ? <>
          <p><strong>{pedido.psicologoNome || "Profissional da Elora"}</strong></p>
          {pendente ? <>
            <p>Seu pedido foi enviado. Você pode fechar esta janela e acompanhar a resposta pelas notificações.</p>
            <p className="epp-tempo" aria-label="Tempo restante">{contagem}</p>
            <p>{segundos === 0 ? "Verificando o encerramento do prazo..." : "Prazo para o profissional responder."}</p>
            <button type="button" className="epp-secundario" disabled={ocupado || !verificado} onClick={() => void controle.cancelar()}>{ocupado ? "Cancelando..." : "Cancelar solicitação"}</button>
          </> : <>
            <p role="status">{pedido.mensagem || tituloPlantao(pedido)}</p>
            {pedido.status === "aceito" && <>
              {verificado && atendimento ? <div onClickCapture={() => marcarLida(chave)}><BotaoEntrarSessao agendamento={atendimento} className="epp-principal" /></div> : <p>{erroSala || "Confirmando acesso à sala no Firebase..."}</p>}
              <Link className="epp-secundario" to="/cliente/atendimentos" onClick={fechar}>Meus atendimentos</Link>
            </>}
          </>}
        </> : <p>{carregando ? "Consultando solicitação..." : "Nenhuma solicitação de plantão registrada."}</p>}
        {(erro || erroAcao) && <p className="epp-erro" role="alert">{erroAcao || erro}</p>}
        {!verificado && <button type="button" className="epp-secundario" disabled={ocupado} onClick={controle.atualizar}>Consultar estado novamente</button>}
        <button type="button" className="epp-secundario" disabled={ocupado} onClick={fechar}>Fechar</button>
      </div>}
    </dialog>
  );
}