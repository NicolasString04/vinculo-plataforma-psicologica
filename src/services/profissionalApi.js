import { auth } from "../firebase";

// =====================================================
// ELORA — API AUTENTICADA
// Compartilhada entre pacientes e profissionais.
// =====================================================

export async function profissionalApi(
  caminho,
  {
    uid,
    corpo,
    signal,
  } = {}
) {
  const conta = auth.currentUser;

  if (
    !conta ||
    conta.uid !== uid ||
    !conta.emailVerified
  ) {
    throw new Error(
      "Entre na sua conta com e-mail confirmado."
    );
  }

  if (
    typeof caminho !== "string" ||
    !/^[a-z]+(?:\/[a-z]+)*$/.test(caminho)
  ) {
    throw new Error("Rota inválida.");
  }

  const token =
    await conta.getIdToken();

  if (auth.currentUser?.uid !== uid) {
    throw new Error("Sessão alterada.");
  }

  const controle =
    new AbortController();

  const abortar = () =>
    controle.abort(signal?.reason);

  if (signal?.aborted) {
    abortar();
  } else {
    signal?.addEventListener(
      "abort",
      abortar,
      { once: true }
    );
  }

  const timer = setTimeout(
    () =>
      controle.abort(
        new DOMException(
          "Tempo limite",
          "TimeoutError"
        )
      ),
    15000
  );

  try {
    const post =
      corpo !== undefined;

    const resposta = await fetch(
      `/api/profissional/${caminho}`,

      {
        method: post ? "POST" : "GET",

        headers: {
          Authorization: `Bearer ${token}`,

          ...(post
            ? {
                "Content-Type":
                  "application/json",
              }
            : {}),
        },

        ...(post
          ? {
              body: JSON.stringify(corpo),
            }
          : {}),

        cache: "no-store",

        signal: controle.signal,
      }
    );

    const dados =
      await resposta.json().catch(
        () => null
      );

    if (auth.currentUser?.uid !== uid) {
      throw new Error("Sessão alterada.");
    }

    if (
      !resposta.ok ||
      !dados ||
      typeof dados !== "object" ||
      Array.isArray(dados)
    ) {
      const erro = new Error(
        dados?.erro ||
        "Não foi possível consultar o servidor da Elora."
      );

      erro.status = resposta.status;

      throw erro;
    }

    return dados;

  } finally {
    clearTimeout(timer);

    signal?.removeEventListener(
      "abort",
      abortar
    );
  }
}