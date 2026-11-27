import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  browserLocalPersistence,
  setPersistence,
  reload,
  signOut,
} from "firebase/auth";

import {
  doc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import { auth, db } from "../firebase";

import {
  cadastrarPsicologoNoFirebase,
} from "./cadastroProfissionalFirebase";

import {
  iniciarSessaoElora,
  limparSessaoElora,
} from "./sessaoElora";

// =====================================================
// 1. FUNÇÕES AUXILIARES
// =====================================================

const numeros = (valor) =>
  String(valor ?? "").replace(/\D/g, "");

const texto = (valor) =>
  String(valor ?? "").trim();

function normalizarNascimento(valor) {
  const data = texto(valor);

  if (data.includes("/")) {
    const [dia, mes, ano] = data.split("/");

    return `${ano}-${mes}-${dia}`;
  }

  return data;
}

function normalizarNomeBusca(valor = "") {
  return String(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// =====================================================
// 2. CADASTRO NO FIREBASE
// =====================================================

export async function cadastrarNoFirebase(form, tipo) {

  // Cadastro profissional possui serviço próprio.

  if (tipo === "psicologo") {
    return cadastrarPsicologoNoFirebase(form);
  }

  if (tipo !== "paciente") {
    throw new Error("Tipo de conta inválido.");
  }

  const email = texto(form.email).toLowerCase();

  let usuario = null;

  try {

    await setPersistence(
      auth,
      browserLocalPersistence
    );

    // =================================================
    // CRIAR OU RECUPERAR CONTA
    // =================================================

    try {
      const resultado =
        await createUserWithEmailAndPassword(
          auth,
          email,
          form.senha
        );

      usuario = resultado.user;

    } catch (erro) {

      if (
        erro.code !== "auth/email-already-in-use"
      ) {
        throw erro;
      }

      const resultado =
        await signInWithEmailAndPassword(
          auth,
          email,
          form.senha
        );

      usuario = resultado.user;
    }

    // =================================================
    // VERIFICAR PERFIL EXISTENTE
    // =================================================

    const referencia = doc(
      db,
      "usuarios",
      usuario.uid
    );

    const existente =
      await getDocFromServer(referencia);

    if (existente.exists()) {
      throw new Error(
        "Este e-mail já tem um perfil na Elora. " +
        "Use a tela de login."
      );
    }

    // =================================================
    // DADOS DO PACIENTE
    // =================================================

    const perfil = {
      nome: texto(form.nome),

      cpf: numeros(form.cpf),

      nascimento: normalizarNascimento(
        form.nascimento
      ),

      email: usuario.email,

      telefone: numeros(form.telefone),

      tipo: "paciente",

      criadoEm: serverTimestamp(),
    };

    // =================================================
    // NOME SOCIAL E GÊNERO
    // =================================================

    if (texto(form.nomeSocial)) {

      perfil.nomeSocial =
        texto(form.nomeSocial);

      perfil.nomePublico =
        texto(form.nomeSocial);
    }

    if (texto(form.genero)) {

      perfil.genero =
        texto(form.genero);
    }

    // =================================================
    // LOCALIZAÇÃO OPCIONAL
    // =================================================

    if (texto(form.cidade)) {

      perfil.cidade =
        texto(form.cidade);
    }

    if (texto(form.uf)) {

      perfil.uf =
        texto(form.uf).toUpperCase();
    }

    // =================================================
    // SALVAR PERFIL PRINCIPAL
    // =================================================

    await setDoc(
      referencia,
      perfil
    );

    // =================================================
    // ÍNDICE DE BUSCA DOS PACIENTES
    // =================================================

    const pacienteBusca = {
      uid: usuario.uid,

      nome: perfil.nome,

      nomeBusca: normalizarNomeBusca(
        perfil.nome
      ),
    };

    try {

      await setDoc(
        doc(
          db,
          "pacientesBusca",
          usuario.uid
        ),
        pacienteBusca
      );

    } catch (erroIndice) {

      console.error(
        "Não foi possível criar o índice do paciente:",
        erroIndice
      );
    }

    // =================================================
    // ENVIAR E-MAIL DE VERIFICAÇÃO
    // =================================================

    if (!usuario.emailVerified) {

      try {

        await sendEmailVerification(usuario);

      } catch (erroEmail) {

        // O cadastro já foi concluído.
        // O usuário pode solicitar o reenvio no login.

        console.warn(
          "Conta criada, mas não foi possível enviar " +
          "o e-mail de verificação:",
          erroEmail.code
        );
      }
    }

    return perfil;

  } finally {

    // Cadastro não inicia sessão privada.
    // O usuário deverá realizar login.

    if (
      usuario &&
      auth.currentUser?.uid === usuario.uid
    ) {

      limparSessaoElora();

      await signOut(auth);
    }
  }
}

// =====================================================
// 3. LOGIN NO FIREBASE
// =====================================================

export async function entrarNoFirebase(
  email,
  senha,
  tipoEsperado
) {

  let usuario = null;

  try {

    // =================================================
    // PERSISTÊNCIA DA AUTENTICAÇÃO
    // =================================================

    await setPersistence(
      auth,
      browserLocalPersistence
    );

    // =================================================
    // AUTENTICAR USUÁRIO
    // =================================================

    const resultado =
      await signInWithEmailAndPassword(
        auth,
        texto(email).toLowerCase(),
        senha
      );

    usuario = resultado.user;

    // =================================================
    // ATUALIZAR INFORMAÇÕES DO FIREBASE
    // =================================================

    await reload(usuario);

    // =================================================
    // VERIFICAR CONFIRMAÇÃO DO E-MAIL
    // =================================================

    if (!usuario.emailVerified) {

      const erro = new Error(
        "Confirme seu e-mail antes de continuar."
      );

      erro.code = "elora/email-nao-verificado";

      throw erro;
    }

    // Atualiza o token de autenticação após
    // a confirmação do e-mail.

    await usuario.getIdToken(true);

    // =================================================
    // CONSULTAR PERFIL NO FIRESTORE
    // =================================================

    const referencia = doc(
      db,
      "usuarios",
      usuario.uid
    );

    const documento =
      await getDocFromServer(referencia);

    if (!documento.exists()) {

      const erro = new Error(
        "Seu perfil ainda não está disponível."
      );

      erro.code = "elora/perfil-nao-encontrado";

      throw erro;
    }

    const perfil = documento.data();

    // =================================================
    // VALIDAR TIPO DE CONTA
    // =================================================

    if (
      !["paciente", "psicologo"].includes(
        perfil.tipo
      )
    ) {

      const erro = new Error(
        "O tipo desta conta é inválido."
      );

      erro.code = "elora/tipo-invalido";

      throw erro;
    }

    if (
      tipoEsperado &&
      perfil.tipo !== tipoEsperado
    ) {

      const erro = new Error(
        "Este login não corresponde ao seu tipo de conta."
      );

      erro.code = "elora/tipo-incorreto";

      throw erro;
    }

    // =================================================
    // INICIAR SESSÃO INTERNA DA ELORA
    // =================================================
    // ESSENCIAL PARA O ControleSessaoElora.jsx
    // =================================================

    iniciarSessaoElora(
      usuario.uid,
      perfil.tipo
    );

    // =================================================
    // LOGIN CONCLUÍDO
    // =================================================

    return {
      usuario,
      perfil,
    };

  } catch (erro) {

    // Em caso de falha após autenticar,
    // não mantém uma sessão inválida.

    if (
      usuario &&
      auth.currentUser?.uid === usuario.uid
    ) {

      limparSessaoElora();

      await signOut(auth);
    }

    throw erro;
  }
}

// =====================================================
// 4. REENVIAR E-MAIL DE VERIFICAÇÃO
// =====================================================

export async function reenviarVerificacaoNoFirebase(
  email,
  senha
) {

  const credencial =
    await signInWithEmailAndPassword(
      auth,
      texto(email).toLowerCase(),
      senha
    );

  const usuario = credencial.user;

  try {

    await reload(usuario);

    if (usuario.emailVerified) {

      return "ja_confirmado";
    }

    await sendEmailVerification(usuario);

    return "reenviado";

  } finally {

    if (
      auth.currentUser?.uid === usuario.uid
    ) {

      limparSessaoElora();

      await signOut(auth);
    }
  }
}

// =====================================================
// 5. MENSAGENS DE ERRO DO LOGIN
// =====================================================

export function mensagemErroLogin(erro) {

  switch (erro.code) {

    case "elora/email-nao-verificado":

      return (
        "Confirme seu e-mail antes de continuar. " +
        "Confira também sua caixa de spam."
      );

    case "elora/perfil-nao-encontrado":

      return (
        "Seu cadastro não foi encontrado na Elora."
      );

    case "elora/tipo-incorreto":

      return (
        "Este login não corresponde ao seu tipo de conta."
      );

    case "elora/tipo-invalido":

      return (
        "Não foi possível identificar seu tipo de conta."
      );

    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":

      return "E-mail ou senha incorretos.";

    case "auth/invalid-email":

      return "Informe um e-mail válido.";

    case "auth/user-disabled":

      return "Esta conta está desativada.";

    case "auth/user-token-expired":
    case "auth/invalid-user-token":

      return (
        "Sua autenticação expirou. Entre novamente."
      );

    case "auth/too-many-requests":

      return (
        "Muitas tentativas de acesso. " +
        "Aguarde antes de tentar novamente."
      );

    case "auth/network-request-failed":
    case "unavailable":

      return (
        "Sem conexão. Verifique sua internet " +
        "e tente novamente."
      );

    case "permission-denied":

      return (
        "O Firestore não permitiu consultar seu perfil."
      );

    default:

      return erro.code
        ? "Não foi possível entrar na conta."
        : erro.message ||
          "Não foi possível entrar na conta.";
  }
}

// =====================================================
// 6. MENSAGENS DE ERRO DO CADASTRO
// =====================================================

export function mensagemErroCadastro(erro) {

  switch (erro.code) {

    case "permission-denied":

      return (
        "O Firestore recusou o cadastro. " +
        "Revise as regras de acesso e os campos permitidos."
      );

    case "auth/invalid-credential":
    case "auth/wrong-password":

      return (
        "Não foi possível continuar com esse e-mail " +
        "e senha. Confira os dados."
      );

    case "auth/email-already-in-use":

      return (
        "Já existe uma conta com este e-mail. " +
        "Utilize a página de login."
      );

    case "auth/invalid-email":

      return "Informe um e-mail válido.";

    case "auth/weak-password":

      return "Escolha uma senha mais forte.";

    case "auth/operation-not-allowed":

      return (
        "Habilite E-mail/senha no Firebase Authentication."
      );

    case "auth/too-many-requests":

      return (
        "Muitas tentativas. Tente novamente mais tarde."
      );

    case "auth/network-request-failed":
    case "unavailable":

      return (
        "Falha de conexão. Tente novamente " +
        "com o mesmo e-mail e senha."
      );

    default:

      return erro.code
        ? "Não foi possível concluir o cadastro."
        : erro.message ||
          "Não foi possível concluir o cadastro.";
  }
}