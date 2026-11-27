import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";

import {
  doc,
  getDocFromServer,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";

import { auth, db } from "../firebase";

import {
  limparSessaoElora,
} from "./sessaoElora";

// =====================================================
// ELORA — CADASTRO PROFISSIONAL
// BETA 0.1
//
// Cadastro real pelo Firebase.
// CRP informado, mas sem verificação externa.
// Habilitação automática no ambiente de homologação.
// =====================================================

const texto = valor =>
  String(valor ?? "").trim();

const numeros = valor =>
  texto(valor).replace(/\D/g, "");

// =====================================================
// VALIDAÇÃO DO CPF
// =====================================================

function cpfValido(valor) {
  const n = numeros(valor);

  if (
    n.length !== 11 ||
    /^(\d)\1{10}$/.test(n)
  ) {
    return false;
  }

  return [9, 10].every(posicao => {
    let soma = 0;

    for (
      let i = 0;
      i < posicao;
      i += 1
    ) {
      soma +=
        Number(n[i]) *
        (posicao + 1 - i);
    }

    const resto =
      (soma * 10) % 11;

    return (
      (resto === 10 ? 0 : resto) ===
      Number(n[posicao])
    );
  });
}

// =====================================================
// VALIDAR DATA DE NASCIMENTO
// =====================================================

function dataNascimentoValida(valor) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(valor)
  ) {
    return false;
  }

  const [ano, mes, dia] =
    valor.split("-").map(Number);

  const data =
    new Date(ano, mes - 1, dia);

  return (
    ano >= 1900 &&

    data.getFullYear() === ano &&

    data.getMonth() === mes - 1 &&

    data.getDate() === dia &&

    data <= new Date()
  );
}

// =====================================================
// VALIDAR SENHA
// =====================================================

function senhaValida(valor) {
  const senha =
    String(valor || "");

  return (
    senha.length >= 8 &&

    /[A-Z]/.test(senha) &&

    /[a-z]/.test(senha) &&

    /[0-9]/.test(senha) &&

    [...senha].some(c =>
      "^$*.[]{}()?\"!@#%&/\\,><':;|_~".includes(c)
    )
  );
}

// =====================================================
// NORMALIZAR DATA DE NASCIMENTO
// =====================================================

function nascimentoISO(valor) {
  const data = texto(valor);

  if (
    /^\d{2}\/\d{2}\/\d{4}$/.test(data)
  ) {
    const [dia, mes, ano] =
      data.split("/");

    return `${ano}-${mes}-${dia}`;
  }

  return data;
}

// =====================================================
// VALIDAR DADOS DO FORMULÁRIO
// =====================================================

function validarDados(dados) {
  const nome = texto(dados.nome);

  const email =
    texto(dados.email).toLowerCase();

  const cpf =
    numeros(dados.cpf);

  const telefone =
    numeros(dados.telefone);

  const nascimento =
    nascimentoISO(dados.nascimento);

  const crp =
    texto(dados.crp);

  const areaAtuacao =
    texto(dados.areaAtuacao);

  const nomeSocial =
    texto(dados.nomeSocial);

  const genero =
    texto(dados.genero);

  if (
    nome.length < 3 ||
    nome.length > 150
  ) {
    throw new Error(
      "Informe seu nome completo."
    );
  }

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new Error(
      "Informe um e-mail válido."
    );
  }

  if (!cpfValido(cpf)) {
    throw new Error(
      "Informe um CPF válido."
    );
  }

  if (!/^\d{10,11}$/.test(telefone)) {
    throw new Error(
      "Informe um telefone com DDD."
    );
  }

  if (!dataNascimentoValida(nascimento)) {
    throw new Error(
      "Informe uma data de nascimento válida."
    );
  }

  // Apenas validação do formato.
  // Nenhuma consulta externa de CRP.

  if (!/^\d{2}\/\d{4,7}$/.test(crp)) {
    throw new Error(
      "Informe o CRP no formato 00/00000."
    );
  }

  if (
    !areaAtuacao ||
    areaAtuacao.length > 200
  ) {
    throw new Error(
      "Selecione sua área de atuação."
    );
  }

  if (
    nomeSocial.length > 150 ||
    genero.length > 60
  ) {
    throw new Error(
      "Revise o nome social ou a identificação de gênero."
    );
  }

  if (!senhaValida(dados.senha)) {
    throw new Error(
      "Informe uma senha com 8 caracteres, maiúscula, minúscula, número e símbolo."
    );
  }

  // ===================================================
  // ENDEREÇO OPCIONAL
  // ===================================================

  let endereco = null;

  if (dados.endereco) {
    const origem =
      dados.endereco;

    endereco = {
      cep: numeros(origem.cep),

      rua: texto(origem.rua),

      numero: texto(origem.numero),

      complemento:
        texto(origem.complemento),

      bairro: texto(origem.bairro),

      cidade: texto(origem.cidade),

      uf:
        texto(origem.uf).toUpperCase(),
    };

    if (
      !/^\d{8}$/.test(endereco.cep) ||

      !endereco.rua ||

      !endereco.numero ||

      !endereco.bairro ||

      !endereco.cidade ||

      !/^[A-Z]{2}$/.test(endereco.uf)
    ) {
      throw new Error(
        "Revise os dados do endereço profissional."
      );
    }
  }

  return {
    nome,

    email,

    cpf,

    telefone,

    nascimento,

    crp,

    areaAtuacao,

    nomeSocial,

    genero,

    endereco,
  };
}

// =====================================================
// CRIAR CONTA E DOCUMENTOS DO PSICÓLOGO
// =====================================================

export async function cadastrarPsicologoNoFirebase(form) {
  const dados =
    validarDados(form);

  let usuario = null;

  let perfilSalvo = false;

  try {
    await setPersistence(
      auth,
      browserLocalPersistence
    );

    try {
      const resultado =
        await createUserWithEmailAndPassword(
          auth,

          dados.email,

          form.senha
        );

      usuario =
        resultado.user;

    } catch (erro) {
      if (
        erro.code !==
        "auth/email-already-in-use"
      ) {
        throw erro;
      }

      // Recuperação de conta Auth órfã.
      // Exige a senha correta.

      const resultado =
        await signInWithEmailAndPassword(
          auth,

          dados.email,

          form.senha
        );

      usuario =
        resultado.user;
    }

    const referenciaUsuario =
      doc(
        db,
        "usuarios",
        usuario.uid
      );

    const referenciaPsicologo =
      doc(
        db,
        "psicologos",
        usuario.uid
      );

    const [
      existenteUsuario,

      existenteProfissional,
    ] = await Promise.all([
      getDocFromServer(
        referenciaUsuario
      ),

      getDocFromServer(
        referenciaPsicologo
      ),
    ]);

    if (
      existenteUsuario.exists() &&

      existenteProfissional.exists()
    ) {
      throw new Error(
        "Esta conta já está cadastrada. Utilize a tela de login."
      );
    }

    if (
      existenteUsuario.exists() ||

      existenteProfissional.exists()
    ) {
      throw new Error(
        "Encontramos um cadastro anterior incompleto. Não alteramos seus dados. " +
        "É necessário revisar os documentos desta conta antes de continuar."
      );
    }

    // =================================================
    // DOCUMENTO PRIVADO
    // usuarios/{uid}
    // =================================================

    const privado = {
      nome: dados.nome,

      cpf: dados.cpf,

      nascimento: dados.nascimento,

      email:
        usuario.email ||
        dados.email,

      telefone: dados.telefone,

      tipo: "psicologo",

      crp: dados.crp,

      status: "pendente",

      endereco: dados.endereco,

      areaAtuacao:
        dados.areaAtuacao,

      criadoEm:
        serverTimestamp(),
    };

    if (dados.nomeSocial) {
      privado.nomeSocial =
        dados.nomeSocial;

      privado.nomePublico =
        dados.nomeSocial;
    }

    if (dados.genero) {
      privado.genero =
        dados.genero;
    }

    // =================================================
    // PERFIL PROFISSIONAL
    // psicologos/{uid}
    //
    // Não contém CPF, telefone, e-mail ou endereço.
    // =================================================

    const publico = {
      uid: usuario.uid,

      nomePublico:
        dados.nomeSocial ||
        dados.nome,

      nomeProfissional:
        dados.nome,

      crp:
        dados.crp,

      areaAtuacao:
        dados.areaAtuacao,

      especialidades: [],

      abordagens: [],

      modalidades: ["Online"],

      biografia: "",

      fotoURL: "",

      // CRP permanece sem verificação externa.

      statusVerificacao: "pendente",

      // Habilitação automática na BETA.

      contaTeste: true,

      // Não publicar como profissional verificado.

      publicarPerfil: false,

      ativo: true,

      // Poderá receber solicitações após
      // configurar sua disponibilidade.

      aceitaAgendamentos: true,

      // Plantão começa desativado.

      atendimentoEspontaneo: false,

      disponivelAgora: false,

      criadoEm:
        serverTimestamp(),
    };

    // =================================================
    // GRAVAÇÃO ATÔMICA
    // =================================================

    const lote =
      writeBatch(db);

    lote.set(
      referenciaUsuario,
      privado
    );

    lote.set(
      referenciaPsicologo,
      publico
    );

    await lote.commit();

    perfilSalvo = true;

    // =================================================
    // CONFIRMAÇÃO POR E-MAIL
    // =================================================

    let emailVerificacaoEnviado =
      false;

    try {
      await sendEmailVerification(
        usuario
      );

      emailVerificacaoEnviado =
        true;

    } catch (falhaEnvio) {
      console.warn(
        "A conta foi criada, mas o e-mail de verificação não foi enviado:",

        falhaEnvio
      );

      // O usuário poderá reenviar pelo login.
    }

    return {
      uid: usuario.uid,

      emailVerificacaoEnviado,

      statusVerificacao:
        "pendente",
    };

  } catch (erro) {
    if (
      usuario &&
      !perfilSalvo
    ) {
      console.error(
        "O cadastro profissional não foi finalizado no Firestore:",

        erro
      );
    }

    throw erro;

  } finally {
    limparSessaoElora();

    if (
      usuario &&

      auth.currentUser?.uid ===
        usuario.uid
    ) {
      await signOut(auth);
    }
  }
}