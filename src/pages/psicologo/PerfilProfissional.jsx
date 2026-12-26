import "./PerfilProfissional.css";

// =====================================================
// ELORA — MEU PERFIL (psicólogo)
// Exibe os dados declarados no cadastro profissional.
// Somente leitura: a edição será tratada à parte.
// =====================================================

const NAO_INFORMADO = "Não informado";

function iniciais(nome = "") {
  return (
    nome
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(p => p[0])
      .join("")
      .toUpperCase() || "?"
  );
}

function dataBR(valor) {
  if (!valor) return NAO_INFORMADO;

  const bruto =
    typeof valor?.toDate === "function"
      ? valor.toDate().toISOString().slice(0, 10)
      : String(valor);

  const m = bruto.match(/^(\d{4})-(\d{2})-(\d{2})/);

  if (m) return `${m[3]}/${m[2]}/${m[1]}`;

  return /^\d{2}\/\d{2}\/\d{4}$/.test(bruto) ? bruto : NAO_INFORMADO;
}

function mascararCPF(cpf) {
  const n = String(cpf || "").replace(/\D/g, "");

  return n.length === 11
    ? `•••.•••.•••-${n.slice(9)}`
    : NAO_INFORMADO;
}

function formatarTelefone(tel) {
  const n = String(tel || "").replace(/\D/g, "");

  if (n.length === 11) {
    return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  }

  if (n.length === 10) {
    return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  }

  return tel || NAO_INFORMADO;
}

function formatarEndereco(e) {
  if (!e || typeof e !== "object") return NAO_INFORMADO;

  const cep = String(e.cep || "").replace(/\D/g, "");
  const linha1 = [
    [e.rua, e.numero].filter(Boolean).join(", "),
    e.complemento,
  ]
    .filter(Boolean)
    .join(" — ");
  const linha2 = [
    e.bairro,
    [e.cidade, e.uf].filter(Boolean).join("/"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    [
      linha1,
      linha2,
      cep.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : "",
    ]
      .filter(Boolean)
      .join("\n") || NAO_INFORMADO
  );
}

const STATUS_VERIFICACAO = {
  pendente: ["Verificação pendente", "pendente"],
  verificado: ["CRP verificado", "ok"],
  aprovado: ["CRP verificado", "ok"],
  recusado: ["Verificação recusada", "erro"],
};

function Campo({ rotulo, children, largo = false }) {
  return (
    <div className={`pf-campo ${largo ? "largo" : ""}`}>
      <span>{rotulo}</span>
      <strong>{children}</strong>
    </div>
  );
}

function Lista({ itens, vazio }) {
  return Array.isArray(itens) && itens.length ? (
    <span className="pf-chips">
      {itens.map(i => (
        <em key={i}>{i}</em>
      ))}
    </span>
  ) : (
    <span className="pf-vazio">{vazio}</span>
  );
}

export default function PerfilProfissional({
  usuario,
  profissional,
  progresso,
  verificacao,
}) {
  const u = usuario || {};
  const p = profissional || {};

  const nome = u.nome || "Profissional Elora";
  const nomeSocial = u.nomeSocial || p.nomePublico;
  const [rotuloStatus, classeStatus] =
    STATUS_VERIFICACAO[verificacao] || STATUS_VERIFICACAO.pendente;

  return (
    <div className="pf">
      <section className="pf-cabecalho">
        {p.fotoURL ? (
          <img className="pf-avatar" src={p.fotoURL} alt="" />
        ) : (
          <span className="pf-avatar" aria-hidden="true">
            {iniciais(nome)}
          </span>
        )}

        <div className="pf-id">
          <h3>{nome}</h3>

          <p>
            CRP {u.crp || p.crp || NAO_INFORMADO}
            {(u.areaAtuacao || p.areaAtuacao) &&
              ` · ${u.areaAtuacao || p.areaAtuacao}`}
          </p>

          <div className="pf-etiquetas">
            <span className={`pf-status ${classeStatus}`}>
              {rotuloStatus}
            </span>

            {p.contaTeste && (
              <span className="pf-status teste">Conta de teste</span>
            )}
          </div>
        </div>

        <div
          className="pf-progresso"
          aria-label={`Perfil ${progresso}% preenchido`}
        >
          <span>Perfil preenchido</span>

          <div role="progressbar" aria-valuenow={progresso}>
            <i style={{ width: `${progresso}%` }} />
          </div>

          <strong>{progresso}%</strong>
        </div>
      </section>

      <section className="pf-bloco">
        <h4>Dados pessoais</h4>

        <div className="pf-grade">
          <Campo rotulo="Nome completo">{nome}</Campo>

          <Campo rotulo="Nome social / público">
            {nomeSocial || NAO_INFORMADO}
          </Campo>

          <Campo rotulo="Data de nascimento">
            {dataBR(u.nascimento)}
          </Campo>

          <Campo rotulo="Gênero">{u.genero || NAO_INFORMADO}</Campo>

          <Campo rotulo="CPF">{mascararCPF(u.cpf)}</Campo>
        </div>
      </section>

      <section className="pf-bloco">
        <h4>Contato e endereço</h4>

        <div className="pf-grade">
          <Campo rotulo="E-mail">{u.email || NAO_INFORMADO}</Campo>

          <Campo rotulo="Telefone">
            {formatarTelefone(u.telefone)}
          </Campo>

          <Campo rotulo="Endereço" largo>
            <span className="pf-multilinha">
              {formatarEndereco(u.endereco)}
            </span>
          </Campo>
        </div>
      </section>

      <section className="pf-bloco">
        <h4>Atuação profissional</h4>

        <div className="pf-grade">
          <Campo rotulo="CRP">{u.crp || p.crp || NAO_INFORMADO}</Campo>

          <Campo rotulo="Área de atuação">
            {u.areaAtuacao || p.areaAtuacao || NAO_INFORMADO}
          </Campo>

          <Campo rotulo="Modalidades">
            <Lista itens={p.modalidades} vazio={NAO_INFORMADO} />
          </Campo>

          <Campo rotulo="Aceita novos agendamentos">
            {p.aceitaAgendamentos === false ? "Não" : "Sim"}
          </Campo>

          <Campo rotulo="Especialidades" largo>
            <Lista
              itens={p.especialidades}
              vazio="Ainda não preenchido"
            />
          </Campo>

          <Campo rotulo="Abordagens" largo>
            <Lista
              itens={p.abordagens}
              vazio="Ainda não preenchido"
            />
          </Campo>

          <Campo rotulo="Biografia" largo>
            {p.biografia ? (
              <span className="pf-multilinha">{p.biografia}</span>
            ) : (
              <span className="pf-vazio">Ainda não preenchido</span>
            )}
          </Campo>
        </div>
      </section>

      <section className="pf-bloco">
        <h4>Conta</h4>

        <div className="pf-grade">
          <Campo rotulo="Cadastro criado em">
            {dataBR(u.criadoEm)}
          </Campo>

          <Campo rotulo="Perfil público">
            {p.publicarPerfil ? "Publicado" : "Não publicado"}
          </Campo>
        </div>
      </section>

      <p className="pf-nota">
        Estes são os dados informados no seu cadastro. A edição do
        perfil e a validação administrativa do CRP serão tratadas em
        uma próxima etapa. O CPF é exibido parcialmente por segurança.
      </p>
    </div>
  );
}
