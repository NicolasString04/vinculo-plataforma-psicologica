import { auth } from "../firebase";

// =====================================================
// ELORA — API ADMINISTRATIVA
//
// O servidor confere a permissão `admin` no token.
// Esta verificação no navegador serve só para a interface.
// =====================================================

export async function ehAdmin(usuario) {
  if (!usuario) return false;

  // Força a renovação para receber permissões novas.
  const resultado =
    await usuario.getIdTokenResult(true);

  return (
    resultado.claims.admin === true &&
    usuario.emailVerified === true
  );
}

async function chamar(caminho, corpo) {
  const conta = auth.currentUser;

  if (!conta) {
    throw new Error("Entre na sua conta.");
  }

  const token = await conta.getIdToken();
  const post = corpo !== undefined;

  let resposta;

  try {
    resposta = await fetch(`/api/admin/${caminho}`, {
      method: post ? "POST" : "GET",

      headers: {
        Authorization: `Bearer ${token}`,

        ...(post
          ? { "Content-Type": "application/json" }
          : {}),
      },

      ...(post ? { body: JSON.stringify(corpo) } : {}),

      cache: "no-store",

      signal: AbortSignal.timeout(30_000),
    });
  } catch (erro) {
    throw new Error(
      erro?.name === "TimeoutError"
        ? "O servidor demorou demais para responder. Tente de novo."
        : "Não foi possível falar com o servidor. Verifique sua conexão."
    );
  }

  const dados = await resposta
    .json()
    .catch(() => null);

  if (!resposta.ok) {
    throw new Error(
      dados?.erro ||
        "Não foi possível concluir a operação."
    );
  }

  // Resposta 200 que não é JSON: normalmente o servidor
  // de desenvolvimento sem o backend (proxy) ligado.
  if (dados === null) {
    throw new Error(
      "O servidor administrativo não respondeu. Confira se o backend está rodando."
    );
  }

  return dados;
}

export const carregarResumo = () => chamar("resumo");

export const listarPsicologos = () => chamar("psicologos");
export const alterarPsicologo = (uid, acao) =>
  chamar("psicologos/status", { uid, acao });

export const listarPacientes = () => chamar("pacientes");
export const alterarPaciente = (uid, acao) =>
  chamar("pacientes/status", { uid, acao });

export const listarReportes = () => chamar("reportes");
export const alterarReporte = (id, status) =>
  chamar("reportes/status", { id, status });

export const listarAtendimentos = () => chamar("atendimentos");

export const listarAdmins = () => chamar("admins");
export const alterarAdmin = (email, acao) =>
  chamar("admins/alterar", { email, acao });
