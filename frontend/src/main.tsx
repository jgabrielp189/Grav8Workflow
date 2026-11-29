import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const sections = [
  {
    id: "trabalho",
    label: "Trabalho",
    icon: "▦",
    title: "Seu trabalho, em movimento.",
    description:
      "Um espaço para acompanhar chamados e organizar cada etapa da execução.",
    empty: "Seu primeiro quadro começa aqui",
    details:
      "Em breve, crie uma área de trabalho, configure colunas e acompanhe os chamados em cards.",
    features: [
      "Quadros e colunas personalizáveis",
      "Cards vinculados a chamados",
      "Movimentação e ordenação com toque, mouse ou teclado",
    ],
  },
  {
    id: "areas",
    label: "Áreas de trabalho",
    icon: "◫",
    title: "Espaço para cada equipe.",
    description:
      "Organize os ambientes de trabalho e as pessoas que participam deles.",
    empty: "Nenhuma área disponível nesta etapa",
    details:
      "A criação de áreas, os membros e as permissões serão implementados nas próximas entregas.",
    features: [
      "Criação e configuração de áreas",
      "Membros da equipe",
      "Permissões por área",
    ],
  },
  {
    id: "chamados",
    label: "Chamados",
    icon: "▤",
    title: "Cada demanda tem seu lugar.",
    description:
      "Centralize solicitações, prioridades e o histórico da execução.",
    empty: "Os chamados chegarão em breve",
    details:
      "O cadastro e a consulta de chamados ainda não estão disponíveis. Nenhum dado de exemplo está sendo exibido.",
    features: [
      "Numeração única gerada no backend",
      "Prioridade, responsável e status",
      "Comentários e histórico",
    ],
  },
  {
    id: "anexos",
    label: "Anexos",
    icon: "↗",
    title: "O contexto faz a diferença.",
    description: "Fotos e vídeos para documentar o que precisa ser feito.",
    empty: "Envio de arquivos ainda indisponível",
    details:
      "Os anexos serão vinculados a chamados, com armazenamento privado e acesso autorizado.",
    features: [
      "Fotos com proporção preservada",
      "Vídeos com controles acessíveis",
      "Progresso e validação de envio",
    ],
  },
  {
    id: "identidade",
    label: "Usuários e acesso",
    icon: "◎",
    title: "As pessoas certas, em cada etapa.",
    description: "Gerencie usuários e permissões da empresa.",
    empty: "Autenticação em uma próxima entrega",
    details:
      "Esta interface inicial é pública e não oferece acesso a dados da empresa. Login e autorização ainda serão implementados.",
    features: ["Login e sessão", "Gestão de usuários", "Permissões gerais"],
  },
] as const;

type Health = { state: "loading" | "healthy" | "unavailable"; message: string };
function App() {
  const currentSection = () =>
    sections.find((s) => s.id === window.location.hash.slice(1)) ?? sections[0];
  const [section, setSection] =
    useState<(typeof sections)[number]>(currentSection);
  const [api, setApi] = useState<Health>({
    state: "loading",
    message: "Verificando API…",
  });
  const [database, setDatabase] = useState<Health>({
    state: "loading",
    message: "Verificando SQL Server…",
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const update = () => setSection(currentSection());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setApi({ state: "loading", message: "Verificando API…" });
    setDatabase({ state: "loading", message: "Verificando SQL Server…" });
    const check = async (
      path: string,
      setter: (value: Health) => void,
      success: string,
      failure: string,
    ) => {
      try {
        const response = await fetch(path, { signal: controller.signal });
        const body = await response.json();
        setter(
          response.ok && body.status === "healthy"
            ? { state: "healthy", message: success }
            : { state: "unavailable", message: failure },
        );
      } catch {
        setter({ state: "unavailable", message: failure });
      }
    };
    void Promise.all([
      check(
        "/api/health",
        setApi,
        "API funcionando",
        "Não foi possível conectar à API",
      ),
      check(
        "/api/health/database",
        setDatabase,
        "SQL Server acessível",
        "SQL Server indisponível ou não configurado",
      ),
    ]).finally(() => window.clearTimeout(timeout));
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [attempt]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#conteudo">
        Ir para o conteúdo
      </a>
      <aside className="sidebar">
        <a
          className="brand"
          href="#trabalho"
          aria-label="Grav8Workflow, início"
        >
          <span className="brand-mark">g8</span>
          <span>
            Grav8<span className="brand-light">Workflow</span>
          </span>
        </a>
        <p className="nav-caption">ESPAÇO DA EMPRESA</p>
        <nav aria-label="Navegação principal">
          {sections.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              aria-current={section.id === item.id ? "page" : undefined}
            >
              <span aria-hidden="true">{item.icon}</span>
              {item.label}
            </a>
          ))}
        </nav>
        <div className="sidebar-note">
          <span className="note-dot" /> Estrutura inicial{" "}
          <small>
            As funcionalidades serão liberadas nas próximas entregas.
          </small>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>
            Grav8Workflow <span aria-hidden="true">/</span>{" "}
            <strong>{section.label}</strong>
          </span>
          <span className="badge">Em construção</span>
        </header>
        <main id="conteudo" tabIndex={-1}>
          <p className="eyebrow">ORGANIZAR. ACOMPANHAR. RESOLVER.</p>
          <h1>{section.title}</h1>
          <p className="intro">{section.description}</p>
          <section className="empty-panel" aria-labelledby="empty-title">
            <div className="empty-art" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <span className="badge">Próxima etapa</span>
            <h2 id="empty-title">{section.empty}</h2>
            <p>{section.details}</p>
            <p className="pending-label">
              Recurso planejado · ainda não disponível
            </p>
          </section>
          <section aria-labelledby="planned-title" className="planned">
            <h2 id="planned-title">O que vem por aqui</h2>
            <div className="feature-grid">
              {section.features.map((feature, index) => (
                <article key={feature}>
                  <span className="feature-number">0{index + 1}</span>
                  <h3>{feature}</h3>
                  <span className="planned-tag">Planejado</span>
                </article>
              ))}
            </div>
          </section>
          <section className="system-status" aria-labelledby="status-title">
            <div>
              <h2 id="status-title">Estado dos serviços</h2>
              <p>A API pode funcionar mesmo com o banco indisponível.</p>
            </div>
            <div className="health-items" role="status" aria-live="polite">
              {[api, database].map((item, index) => (
                <span key={index} className={`health ${item.state}`}>
                  <span aria-hidden="true">●</span>
                  {item.message}
                </span>
              ))}
            </div>
            <button
              onClick={() => setAttempt((value) => value + 1)}
              disabled={api.state === "loading" || database.state === "loading"}
            >
              Verificar novamente
            </button>
          </section>
        </main>
        <footer>
          Grav8Workflow <span>Uma base para o trabalho acontecer.</span>
        </footer>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
