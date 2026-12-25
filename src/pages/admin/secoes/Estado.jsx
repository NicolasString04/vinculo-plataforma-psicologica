// Mensagens padrão de carregamento e erro das seções.
export default function Estado({ carregando, erro, onTentar }) {
  if (carregando) {
    return <p className="adm-estado">Carregando…</p>;
  }

  if (erro) {
    return (
      <div className="adm-erro" role="alert">
        {erro}
        {onTentar && (
          <button type="button" onClick={onTentar}>
            Tentar de novo
          </button>
        )}
      </div>
    );
  }

  return null;
}
