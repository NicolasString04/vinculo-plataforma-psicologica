import { lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
} from "react-router-dom";

import Home from "./pages/Home";

import ControleSessaoElora
  from "./components/ControleSessaoElora";

// =====================================================
// CARREGAMENTO SOB DEMANDA
//
// Cada página vira um arquivo separado, baixado só
// quando a rota é aberta. A Home continua no pacote
// principal para a primeira tela abrir sem espera.
// =====================================================

const Cadastro = lazy(() => import("./pages/Cadastro"));
const CadastroPsicologo = lazy(() => import("./pages/CadastroPsicologo"));
const Login = lazy(() => import("./pages/Login"));
const LoginPsicologo = lazy(() => import("./pages/LoginPsicologo"));
const MinhaConta = lazy(() => import("./pages/MinhaConta"));

const Triagem = lazy(() => import("./pages/Triagem"));
const TriagemPerguntas = lazy(() => import("./pages/TriagemPerguntas"));
const TriagemResumo = lazy(() => import("./pages/TriagemResumo"));
const PosTriagem = lazy(() =>
  import("./pages/Portais").then(m => ({ default: m.PosTriagem }))
);

const ClienteHome = lazy(() => import("./pages/cliente/ClienteHome"));
const MeusAtendimentos = lazy(() => import("./pages/cliente/MeusAtendimentos"));
const PsicologoHome = lazy(() => import("./pages/psicologo/PsicologoHome"));
const AdminHome = lazy(() => import("./pages/admin/AdminHome"));
const AdminLogin = lazy(() => import("./pages/admin/AdminLogin"));

const SalaAtendimentoDemo = lazy(() =>
  import("./pages/atendimento/SalaAtendimento")
);
const AtendimentoAgendado = lazy(() =>
  import("./pages/atendimento/AtendimentoAgendado")
);

// =====================================================
// ELORA — BETA 0.4
//
// Interface e histórico disponíveis em produção.
//
// A disponibilidade da geração por IA é controlada
// pelo backend, através de /api/triagem/saude.
// =====================================================

export default function App() {
  return (
    <BrowserRouter>
      <ControleSessaoElora>
        <Suspense fallback={null}>
        <Routes>

          <Route
            path="/"
            element={<Home />}
          />

          <Route
            path="/cadastro"
            element={<Cadastro />}
          />

          <Route
            path="/login"
            element={<Login />}
          />

          <Route
            path="/minha-conta"
            element={<MinhaConta />}
          />

          <Route
            path="/cliente"
            element={<ClienteHome />}
          />

          <Route
            path="/cliente/atendimentos"
            element={<MeusAtendimentos />}
          />

          <Route
            path="/cadastro/psicologo"
            element={<CadastroPsicologo />}
          />

          <Route
            path="/login/psicologo"
            element={<LoginPsicologo />}
          />

          <Route
            path="/psicologo"
            element={<PsicologoHome />}
          />

          {/* PAINEL ADMINISTRATIVO */}

          <Route
            path="/admin/login"
            element={<AdminLogin />}
          />

          <Route
            path="/admin/:aba?"
            element={<AdminHome />}
          />

          {/* CENTRAL DE TRIAGEM */}

          <Route
            path="/triagem"
            element={<Triagem />}
          />

          {/* ENTREVISTA COM IA */}

          <Route
            path="/triagem/perguntas"
            element={<TriagemPerguntas />}
          />

          {/* RESUMO E HISTÓRICO */}

          <Route
            path="/triagem/resumo"
            element={<TriagemResumo />}
          />

          <Route
            path="/triagem/concluida"
            element={<PosTriagem />}
          />

          {/* SALA DEMONSTRATIVA */}

          <Route
            path="/atendimento/demo"
            element={<SalaAtendimentoDemo />}
          />

          {/* SALA VINCULADA AO AGENDAMENTO */}

          <Route
            path="/atendimento/:id"
            element={<AtendimentoAgendado />}
          />

          {/* ROTA NÃO ENCONTRADA */}

          <Route
            path="*"
            element={
              <main
                style={{
                  padding: "60px 24px",
                  textAlign: "center",
                }}
              >
                <h1>
                  Página não encontrada
                </h1>

                <Link to="/">
                  Voltar ao início
                </Link>
              </main>
            }
          />

        </Routes>
        </Suspense>
      </ControleSessaoElora>
    </BrowserRouter>
  );
}