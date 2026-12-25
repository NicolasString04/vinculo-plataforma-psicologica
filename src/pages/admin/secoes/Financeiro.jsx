import Icone from "../Icone";

// A plataforma ainda não tem pagamentos, valores de sessão ou
// repasses no banco. Por isso esta seção não exibe números:
// mostrar valores inventados enganaria quem decide com eles.

export default function Financeiro() {
  return (
    <section className="adm-painel adm-vazio-grande">
      <span className="adm-card-icone adm-cor-verde">
        <Icone nome="dollar" tamanho={28} />
      </span>

      <h3>Financeiro ainda não disponível</h3>

      <p>
        A Elora ainda não registra pagamentos: não existe valor de sessão,
        cobrança nem repasse no banco de dados. Assim que a integração de
        pagamentos for criada, esta tela passa a mostrar as receitas por
        dia, semana, mês e ano.
      </p>

      <ul className="adm-lista-simples">
        <li>Valor da sessão no cadastro do psicólogo</li>
        <li>Integração com um meio de pagamento (gateway)</li>
        <li>Registro de cada pagamento vinculado ao atendimento</li>
      </ul>
    </section>
  );
}
