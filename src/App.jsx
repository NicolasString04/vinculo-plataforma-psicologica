import {
  BrowserRouter,
  Routes,
  Route,
  Link,
} from "react-router-dom";

import Home from "./pages/Home";
import Cadastro from "./pages/Cadastro";
import CadastroPsicologo from "./pages/CadastroPsicologo";
import Login from "./pages/Login";
import LoginPsicologo from "./pages/LoginPsicologo";
import MinhaConta from "./pages/MinhaConta";

import Triagem from "./pages/Triagem";
import TriagemPerguntas from "./pages/TriagemPerguntas";
import TriagemResumo from "./pages/TriagemResumo";
import { PosTriagem } from "./pages/Portais";

import ClienteHome from "./pages/cliente/ClienteHome";
import MeusAtendimentos from "./pages/cliente/MeusAtendimentos";
import PsicologoHome from "./pages/psicologo/PsicologoHome";
import AdminHome from "./pages/admin/AdminHome";
import AdminLogin from "./pages/admin/AdminLogin";

import SalaAtendimentoDemo
  from "./pages/atendimento/SalaAtendimento";

import AtendimentoAgendado
  from "./pages/atendimento/AtendimentoAgendado";

import ControleSessaoElora
  from "./components/ControleSessaoElora";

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
      </ControleSessaoElora>
    </BrowserRouter>
  );
}