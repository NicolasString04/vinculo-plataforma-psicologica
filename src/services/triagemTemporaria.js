import {
  useEffect,
  useState,
} from "react";

import {
  onAuthStateChanged,
} from "firebase/auth";

import {
  doc,
  getDocFromServer,
} from "firebase/firestore";

import {
  auth,
  db,
} from "../firebase";

// =====================================================
// ELORA — SERVIÇO DE TRIAGEM PERSISTENTE
// BETA 0.4
// =====================================================

let proprietario = null;

let registros = [];

// =====================================================
// CONTROLE DO CACHE
// =====================================================

function sincronizarProprietario(uid) {
  const novoUid = uid || null;

  if (proprietario !== novoUid) {
    registros = [];

    proprietario = novoUid;
  }
}

const cancelarObservador =
  onAuthStateChanged(
    auth,

    usuario => {
      sincronizarProprietario(
        usuario?.emailVerified
          ? usuario.uid
          : null
      );
    }
  );

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cancelarObservador();

    registros = [];

    proprietario = null;
  });
}

// =====================================================
// COMUNICAÇÃO AUTENTICADA COM A API
// =====================================================

export async function requisitarTriagem(
  rota,
  dados = {},
  signal
) {
  const usuario = auth.currentUser;

  if (
    !usuario ||
    !usuario.emailVerified
  ) {
    throw Object.assign(
      new Error(
        "Faça login com seu e-mail confirmado."
      ),

      { status: 401 }
    );
  }

  const token = await usuario.getIdToken();

  if (
    auth.currentUser?.uid !== usuario.uid
  ) {
    throw Object.assign(
      new Error(
        "Sua sessão foi alterada."
      ),

      { status: 401 }
    );
  }

  const controle =
    new AbortController();

  const abortar =
    () => controle.abort();

  if (signal?.aborted) {
    controle.abort();

  } else {
    signal?.addEventListener(
      "abort",
      abortar,
      { once: true }
    );
  }

  // Prazo de comunicação, distinto do prazo da IA.
  // A finalização também grava no Firestore.

  const temporizador = setTimeout(
    abortar,

    rota === "finalizar"
      ? 30000
      : 15000
  );

  try {
    const resposta = await fetch(
      `/api/triagem/${rota}`,

      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",

          Authorization:
            `Bearer ${token}`,
        },

        cache: "no-store",

        body: JSON.stringify(dados),

        signal: controle.signal,
      }
    );

    let payload;

    try {
      payload = await resposta.json();

    } catch {
      throw Object.assign(
        new Error(
          "Resposta inválida do servidor."
        ),

        {
          comunicacaoIncerta: true,
        }
      );
    }

    if (!resposta.ok) {
      throw Object.assign(
        new Error(
          payload.erro ||
          `Falha na solicitação (${resposta.status}).`
        ),

        {
          status: resposta.status,

          comunicacaoIncerta:
            resposta.status >= 500,
        }
      );
    }

    if (
      auth.currentUser?.uid !==
        usuario.uid
    ) {
      throw Object.assign(
        new Error(
          "A sessão do paciente foi alterada."
        ),

        { status: 401 }
      );
    }

    return payload;

  } catch (erro) {
    if (
      erro.name === "AbortError" ||
      erro instanceof TypeError
    ) {
      throw Object.assign(
        new Error(
          "Não foi possível confirmar a comunicação com a Elora."
        ),

        {
          comunicacaoIncerta: true,
        }
      );
    }

    throw erro;

  } finally {
    clearTimeout(temporizador);

    signal?.removeEventListener(
      "abort",
      abortar
    );
  }
}

// =====================================================
// VALIDAR ACESSO AO CACHE
// =====================================================

function acessoValido(uid) {
  return Boolean(
    uid &&

    auth.currentUser?.uid === uid &&

    auth.currentUser?.emailVerified &&

    proprietario === uid
  );
}

// =====================================================
// NORMALIZAÇÃO
// =====================================================

function texto(valor, limite = 20000) {
  return typeof valor === "string"
    ? valor.trim().slice(0, limite)
    : "";
}

function listaTextos(valor) {
  return Array.isArray(valor)

    ? valor
        .filter(
          item =>
            typeof item === "string"
        )

        .slice(0, 30)

        .map(
          item => texto(item, 3000)
        )

    : [];
}

function normalizarRegistro(
  registro,
  uid
) {
  if (
    !registro ||

    registro.pacienteUid !== uid ||

    typeof registro.id !== "string" ||

    registro.status !== "concluida" ||

    !registro.resumo
  ) {
    throw new Error(
      "Registro de triagem inválido."
    );
  }

  const resumo = registro.resumo;

  if (!texto(resumo.sintese)) {
    throw new Error(
      "O registro não possui uma síntese válida."
    );
  }

  return {
    id: registro.id,

    pacienteUid: uid,

    criadoEm: registro.criadoEm,

    status: "concluida",

    totalRelatos:
      Number.isInteger(registro.totalRelatos)
        ? registro.totalRelatos
        : 0,

    resumo: {
      sintese:
        texto(resumo.sintese),

      contexto:
        texto(resumo.contexto),

      manifestacoes:
        Array.isArray(resumo.manifestacoes)

          ? resumo.manifestacoes

              .filter(
                item =>
                  item &&
                  typeof item === "object"
              )

              .slice(0, 30)

              .map(item => ({
                descricao:
                  texto(
                    item.descricao,
                    1000
                  ),

                evidenciasDoRelato:
                  listaTextos(
                    item.evidenciasDoRelato
                  ),

                ressalva:
                  texto(
                    item.ressalva,
                    1500
                  ),
              }))

          : [],

      lacunas:
        listaTextos(resumo.lacunas),

      aviso:
        texto(resumo.aviso, 2000),

      avisoTeste:
        texto(resumo.avisoTeste, 2000),
    },
  };
}

// =====================================================
// CARREGAR HISTÓRICO PERMANENTE
// =====================================================

async function carregarRegistros(
  uid,
  signal
) {
  if (!acessoValido(uid)) {
    throw new Error(
      "Sessão indisponível."
    );
  }

  const resposta =
    await requisitarTriagem(
      "historico",
      {},
      signal
    );

  if (
    signal?.aborted ||
    !acessoValido(uid)
  ) {
    return;
  }

  if (
    !Array.isArray(resposta.registros)
  ) {
    throw new Error(
      "Não foi possível consultar as triagens."
    );
  }

  registros = resposta.registros
    .map(registro =>
      normalizarRegistro(
        registro,
        uid
      )
    )

    .sort(
      (a, b) =>
        new Date(b.criadoEm).getTime() -
        new Date(a.criadoEm).getTime()
    );
}

// =====================================================
// VALIDAR ACESSO DO PACIENTE
// =====================================================

export function useAcessoTriagem(
  carregarHistorico = true
) {
  const [acesso, setAcesso] =
    useState({
      status: "verificando",

      usuario: null,

      erro: "",
    });

  useEffect(() => {
    let ativo = true;

    let versao = 0;

    let controle = null;

    const cancelar =
      onAuthStateChanged(
        auth,

        async usuario => {
          if (!ativo) return;

          const atual = ++versao;

          controle?.abort();

          controle =
            new AbortController();

          const signal =
            controle.signal;

          sincronizarProprietario(
            usuario?.emailVerified
              ? usuario.uid
              : null
          );

          if (!usuario) {
            setAcesso({
              status: "login",

              usuario: null,

              erro: "",
            });

            return;
          }

          if (!usuario.emailVerified) {
            setAcesso({
              status: "email",

              usuario: null,

              erro: "",
            });

            return;
          }

          setAcesso({
            status: "verificando",

            usuario: null,

            erro: "",
          });

          try {
            const documento =
              await getDocFromServer(
                doc(
                  db,
                  "usuarios",
                  usuario.uid
                )
              );

            if (
              !ativo ||
              atual !== versao ||
              signal.aborted ||

              auth.currentUser?.uid !==
                usuario.uid
            ) {
              return;
            }

            if (
              !documento.exists() ||

              documento.data().tipo !==
                "paciente" ||

              documento.data().ativo === false
            ) {
              setAcesso({
                status: "negado",

                usuario: null,

                erro: "",
              });

              return;
            }

            const perfil =
              documento.data();

            if (carregarHistorico) {
              await carregarRegistros(
                usuario.uid,
                signal
              );
            }

            if (
              !ativo ||
              atual !== versao ||
              signal.aborted
            ) {
              return;
            }

            setAcesso({
              status: "autorizado",

              usuario: {
                uid: usuario.uid,

                nome:
                  perfil.nomeSocial ||
                  perfil.nome ||
                  usuario.displayName ||
                  "",

                email:
                  perfil.email ||
                  usuario.email ||
                  "",

                emailVerified:
                  usuario.emailVerified,
              },

              erro: "",
            });

          } catch (erro) {
            if (
              !ativo ||
              atual !== versao ||
              signal.aborted
            ) {
              return;
            }

            setAcesso({
              status: "erro",

              usuario: null,

              erro:
                erro.message ||
                "Não foi possível consultar suas triagens.",
            });
          }
        }
      );

    return () => {
      ativo = false;

      versao++;

      controle?.abort();

      cancelar();
    };

  }, [carregarHistorico]);

  return acesso;
}

// =====================================================
// RECEBER TRIAGEM CONFIRMADA PELO BACKEND
//
// Nome antigo preservado por compatibilidade.
// Não gera novo ID nem cria registro fictício.
// =====================================================

export function registrarTriagemTemporaria({
  uid,
  resumo,
}) {
  if (!acessoValido(uid)) {
    throw new Error(
      "A sessão do paciente foi encerrada."
    );
  }

  const registro =
    normalizarRegistro(
      resumo?.registro,
      uid
    );

  registros = [
    registro,

    ...registros.filter(
      item =>
        item.id !== registro.id
    ),
  ];

  return registro.id;
}

// =====================================================
// LISTAR HISTÓRICO
// =====================================================

export function listarTriagensTemporarias(uid) {
  if (!acessoValido(uid)) {
    return [];
  }

  return registros.map(
    registro => ({
      id: registro.id,

      criadoEm: registro.criadoEm,

      status: registro.status,

      totalRelatos: registro.totalRelatos,
    })
  );
}

// =====================================================
// OBTER REGISTRO
// =====================================================

export function obterTriagemTemporaria(
  uid,
  id
) {
  if (
    !acessoValido(uid) ||
    !id
  ) {
    return null;
  }

  return registros.find(
    registro => registro.id === id
  ) || null;
}

// =====================================================
// FORMATAR DATA
// =====================================================

export function formatarDataTriagem(valor) {
  const data = new Date(valor);

  if (
    Number.isNaN(data.getTime())
  ) {
    return "Data não informada";
  }

  return data.toLocaleString(
    "pt-BR",

    {
      dateStyle: "short",

      timeStyle: "short",

      timeZone: "America/Sao_Paulo",
    }
  );
}