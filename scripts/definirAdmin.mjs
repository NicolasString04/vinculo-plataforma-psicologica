// Concede ou remove a permissão de administrador (custom claim).
//
// A conta precisa JÁ EXISTIR no Firebase Authentication
// (Console do Firebase > Authentication > Usuários > Adicionar usuário).
//
// Uso (com credenciais do Google configuradas):
//   FIREBASE_PROJECT_ID=elora-tcc node scripts/definirAdmin.mjs email@dominio.com
//   FIREBASE_PROJECT_ID=elora-tcc node scripts/definirAdmin.mjs email@dominio.com --verificar
//   FIREBASE_PROJECT_ID=elora-tcc node scripts/definirAdmin.mjs email@dominio.com --remover
//
// --verificar  também marca o e-mail como confirmado (use só em
//              contas suas, cujo e-mail você controla).
//
// A pessoa precisa sair e entrar de novo para o token receber a permissão.

import {
  initializeApp,
  applicationDefault,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";

const [email, ...flags] = process.argv.slice(2);

if (!email || !email.includes("@")) {
  console.error("Informe o e-mail da conta.");
  process.exit(1);
}

const app = initializeApp({
  credential: applicationDefault(),
  projectId: process.env.FIREBASE_PROJECT_ID,
});

const auth = getAuth(app);
const conta = await auth.getUserByEmail(email);
const remover = flags.includes("--remover");

if (flags.includes("--verificar") && !conta.emailVerified) {
  await auth.updateUser(conta.uid, { emailVerified: true });
  console.log("E-mail marcado como verificado.");
}

await auth.setCustomUserClaims(conta.uid, {
  ...(conta.customClaims ?? {}),
  admin: remover ? null : true,
});

await auth.revokeRefreshTokens(conta.uid);

console.log(
  remover
    ? "Permissão de administrador removida."
    : "Permissão de administrador concedida."
);
