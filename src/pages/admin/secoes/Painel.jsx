import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import {
  carregarResumo,
} from "../../../services/adminApi";

import useCarga from "../useCarga";
import Icone from "../Icone";
import Estado from "./Estado";

import {
  BarrasHorizontais,
  GraficoBarras,
} from "../graficos";

import {
  ROTULO_STATUS_ATENDIMENTO,
  horaRelativa,
} from "../formatos";

const ETIQUETA = {
  reporte: ["Reporte", "adm-etq-azul"],
  psicologo: ["Psicólogo", "adm-etq-roxo"],
  atendimento: ["Atendimento", "adm-etq-verde"],
};

function Card({ icone, cor, titulo, valor, detalhe }) {
  return (
    <div className="adm-card">
      <span className={`adm-card-icone ${cor}`}>
        <Icone nome={icone} tamanho={26} />
      </span>
      <div>
        <strong className="adm-card-valor">{valor}</strong>
        <span className="adm-card-titulo">{titulo}</span>
        {detalhe && (
          <span className="adm-card-detalhe">{detalhe}</span>
        )}
      </div>
    </div>
  );
}

export default function Painel({ nome }) {
  const { dados: r, erro, carregando, recarregar } =
    useCarga(carregarResumo);

  const [periodo, setPeriodo] = useState(7);

  // O servidor precisa estar na mesma versão do painel.
  const desatualizado =
    r && !Array.isArray(r.serieAtendimentos);

  const barras = useMemo(() => {
    if (!r || desatualizado) return [];

    return r.serieAtendimentos.slice(-periodo).map((d) => ({
      valor: d.total,
      rotulo:
        periodo === 7
          ? new Date(`${d.data}T12:00:00`)
              .toLocaleDateString("pt-BR", {
                weekday: "short",
              })
              .replace(".", "")
          : d.data.slice(8, 10) + "/" + d.data.slice(5, 7),
    }));
  }, [r, periodo, desatualizado]);

  const totalPeriodo = barras.reduce((s, b) => s + b.valor, 0);

  return (
    <>
      <div className="adm-boasvindas">
        <h2>Bem-vindo(a) de volta, {nome}! 👋</h2>
        <p>Aqui você acompanha a Elora e gerencia a plataforma.</p>
      </div>

      <Estado
        carregando={carregando && !r}
        erro={erro}
        onTentar={recarregar}
      />

      {desatualizado && (
        <p className="adm-erro" role="alert">
          O backend em execução está desatualizado. Feche e inicie de novo o
          INICIAR_BACKEND.bat para carregar a versão nova.
        </p>
      )}

      {r && !desatualizado && (
        <>
          <section className="adm-cards" aria-label="Resumo">
            <Card
              icone="users"
              cor="adm-cor-roxo"
              valor={r.psicologos.total}
              titulo="Psicólogos cadastrados"
              detalhe={`${r.psicologos.pendentes} aguardando aprovação`}
            />
            <Card
              icone="user"
              cor="adm-cor-azul"
              valor={r.pacientes}
              titulo="Pacientes cadastrados"
            />
            <Card
              icone="calendar"
              cor="adm-cor-lilas"
              valor={r.agendamentos.realizados}
              titulo="Atendimentos realizados"
              detalhe={`${r.agendamentos.total} no total`}
            />
            <Card
              icone="dollar"
              cor="adm-cor-verde"
              valor="—"
              titulo="Renda gerada"
              detalhe="Pagamentos ainda não integrados"
            />
          </section>

          <div className="adm-duas">
            <section className="adm-painel">
              <header className="adm-painel-topo">
                <h3>
                  <Icone nome="calendar" tamanho={20} /> Atendimentos
                </h3>
                <div className="adm-abas-mini" role="tablist">
                  {[7, 30].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={periodo === n ? "ativo" : ""}
                      onClick={() => setPeriodo(n)}
                    >
                      {n} dias
                    </button>
                  ))}
                </div>
              </header>

              <p className="adm-grande">{totalPeriodo}</p>
              <p className="adm-legenda">
                atendimentos criados nos últimos {periodo} dias
              </p>

              <GraficoBarras dados={barras} />
            </section>

            <section className="adm-painel">
              <header className="adm-painel-topo">
                <h3>
                  <Icone nome="users" tamanho={20} /> Atendimentos por situação
                </h3>
              </header>

              {Object.keys(r.agendamentos.porStatus).length ? (
                <BarrasHorizontais
                  itens={Object.entries(r.agendamentos.porStatus).map(
                    ([s, n]) => ({
                      rotulo: ROTULO_STATUS_ATENDIMENTO[s] ?? s,
                      valor: n,
                    })
                  )}
                />
              ) : (
                <p className="adm-vazio-bloco">
                  Ainda não há atendimentos.
                </p>
              )}

              <header className="adm-painel-topo adm-espaco">
                <h3>
                  <Icone nome="shield" tamanho={20} /> Psicólogos por situação
                </h3>
              </header>

              <BarrasHorizontais
                itens={[
                  { rotulo: "Aprovados", valor: r.psicologos.aprovados },
                  { rotulo: "Pendentes", valor: r.psicologos.pendentes },
                  { rotulo: "Rejeitados", valor: r.psicologos.rejeitados },
                  { rotulo: "Bloqueados", valor: r.psicologos.suspensos },
                ]}
              />
            </section>
          </div>

          {r.psicologos.contasTeste > 0 && (
            <p className="adm-alerta">
              {r.psicologos.contasTeste} psicólogo(s) estão como conta de
              teste e já podem atender mesmo sem aprovação. Aprovar aqui
              registra a verificação, mas só <strong>bloquear</strong> impede
              o atendimento.
            </p>
          )}

          <div className="adm-duas">
            <section className="adm-painel">
              <header className="adm-painel-topo">
                <h3>
                  <Icone nome="settings" tamanho={20} /> Gerenciamento
                </h3>
              </header>

              <div className="adm-atalhos">
                <Link to="/admin/psicologos">
                  <span className="adm-card-icone adm-cor-roxo">
                    <Icone nome="users" />
                  </span>
                  <span>
                    <strong>Gerenciar Psicólogos</strong>
                    <small>
                      {r.psicologos.pendentes} pendente(s) de aprovação
                    </small>
                  </span>
                  <Icone nome="chevron" />
                </Link>

                <Link to="/admin/pacientes">
                  <span className="adm-card-icone adm-cor-azul">
                    <Icone nome="user" />
                  </span>
                  <span>
                    <strong>Gerenciar Pacientes</strong>
                    <small>Consulte e gerencie contas</small>
                  </span>
                  <Icone nome="chevron" />
                </Link>

                <Link to="/admin/reportes">
                  <span className="adm-card-icone adm-cor-lilas">
                    <Icone nome="flag" />
                  </span>
                  <span>
                    <strong>Avaliar Reportes</strong>
                    <small>{r.reportesNovos} novo(s) para analisar</small>
                  </span>
                  <Icone nome="chevron" />
                </Link>

                <Link to="/admin/pacientes">
                  <span className="adm-card-icone adm-cor-rosa">
                    <Icone nome="lock" />
                  </span>
                  <span>
                    <strong>Bloquear contas</strong>
                    <small>Restrinja o acesso de pacientes e psicólogos</small>
                  </span>
                  <Icone nome="chevron" />
                </Link>
              </div>
            </section>

            <section className="adm-painel">
              <header className="adm-painel-topo">
                <h3>
                  <Icone nome="clock" tamanho={20} /> Atividade recente
                </h3>
              </header>

              {r.atividade.length ? (
                <ul className="adm-atividade">
                  {r.atividade.map((a, i) => (
                    <li key={i}>
                      <span className="adm-ativ-hora">
                        {horaRelativa(a.em)}
                      </span>
                      <span className="adm-ativ-texto">{a.texto}</span>
                      <span className={`adm-etq ${ETIQUETA[a.tipo][1]}`}>
                        {ETIQUETA[a.tipo][0]}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="adm-vazio-bloco">Sem atividade recente.</p>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
