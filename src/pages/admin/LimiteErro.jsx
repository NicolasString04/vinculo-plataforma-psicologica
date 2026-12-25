import { Component } from "react";

// Evita que um erro de renderização derrube o painel inteiro
// (tela branca). Mostra o erro e permite tentar de novo.
export default class LimiteErro extends Component {
  state = { erro: null };

  static getDerivedStateFromError(erro) {
    return { erro };
  }

  componentDidCatch(erro, info) {
    console.error("[painel-admin]", erro, info?.componentStack);
  }

  render() {
    const { erro } = this.state;

    if (!erro) return this.props.children;

    return (
      <div className="adm-erro" role="alert">
        <div>
          <strong>Esta seção não conseguiu abrir.</strong>
          <div>{String(erro?.message ?? erro)}</div>
        </div>
        <button
          type="button"
          onClick={() => this.setState({ erro: null })}
        >
          Tentar de novo
        </button>
      </div>
    );
  }
}
