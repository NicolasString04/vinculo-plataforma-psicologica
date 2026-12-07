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

import SalaAtendimentoDemo
  from "./pages/atendimento/SalaAtendimento";

import AtendimentoAgendado
  from "./pages/atendimento/AtendimentoAgendado";

import ControleSessaoElora
  from "./components/ControleSessaoElora";

// =====================================================
// ELORA — CONTROLE DE FUNCIONALIDADES BETA
//
// Desenvolvimento local: triagem disponível.
// Produção: triagem temporariamente desabilitada.
// =====================================================

const triagemHabilitada = !import.meta.env.PROD;

// =====================================================
// TRIAGEM TEMPORARIAMENTE INDISPONÍVEL
// =====================================================

function TriagemIndisponivel() {
  return (
    <main
      style={{
        padding: "60px 24px",
        textAlign: "center",
      }}
    >
      <h1>
        Triagem em desenvolvimento
      </h1>

      <p>
        A triagem com inteligência artificial
        chegará em uma próxima atualização
        da Elora BETA.
      </p>

      <p>
        Este ambiente é um protótipo acadêmico.
        Utilize somente dados fictícios.
      </p>

      <Link to="/cliente">
        Continuar para a área do paciente
      </Link>
    </main>
  );
}

// =====================================================
// ROTAS PRINCIPAIS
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

          {/* TRIAGEM */}

          <Route
            path="/triagem"
            element={
              triagemHabilitada
                ? <Triagem />
                : <TriagemIndisponivel />
            }
          />

          <Route
            path="/triagem/perguntas"
            element={
              triagemHabilitada
                ? <TriagemPerguntas />
                : <TriagemIndisponivel />
            }
          />

          <Route
            path="/triagem/resumo"
            element={
              triagemHabilitada
                ? <TriagemResumo />
                : <TriagemIndisponivel />
            }
          />

          <Route
            path="/triagem/concluida"
            element={
              triagemHabilitada
                ? <PosTriagem />
                : <TriagemIndisponivel />
            }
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