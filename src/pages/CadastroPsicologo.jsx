import FormularioCadastroElora from "./FormularioCadastroElora";

import {
  cadastrarPsicologoNoFirebase,
} from "../services/cadastroProfissionalFirebase";

import {
  mensagemErroCadastro,
} from "../services/cadastroFirebase";

export default function CadastroPsicologo() {
  async function cadastrarPsicologo(dados) {
    return await cadastrarPsicologoNoFirebase(dados);
  }

  return (
    <FormularioCadastroElora
      profissional
      onCadastrar={cadastrarPsicologo}
      mensagemErro={mensagemErroCadastro}
      mensagemSucesso="Seu cadastro profissional foi recebido com sucesso. A verificação do CRP está pendente."
    />
  );
}