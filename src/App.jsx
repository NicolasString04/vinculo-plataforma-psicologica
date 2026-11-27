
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

// Sala demonstrativa já existente.
import SalaAtendimentoDemo
  from "./pages/atendimento/SalaAtendimento";

// Sala vinculada ao agendamento real.
import AtendimentoAgendado
  from "./pages/atendimento/AtendimentoAgendado";

// Protege páginas privadas e controla inatividade.
import ControleSessaoElora
  from "./components/ControleSessaoElora";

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

          <Route
            path="/triagem"
            element={<Triagem />}
          />

          <Route
            path="/triagem/perguntas"
            element={<TriagemPerguntas />}
          />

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

          <Route
            path="*"
            element={
              <main
                style={{
                  padding: "60px 24px",
                  textAlign: "center",
                }}
              >
                <h1>Página não encontrada</h1>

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
