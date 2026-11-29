import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { Login, Conta, type Usuario } from "./Identidade";
import { Usuarios } from "./Usuarios";
import { request, ApiError } from "./api";
import { Chamados } from "./Chamados";

const sections = [
  {
    id: "trabalho",
    label: "Área de Trabalho",
    empty: "Seu primeiro quadro começa aqui",
    details:
      "Em breve, crie uma área de trabalho, configure colunas e acompanhe os chamados em cards.",
  },
  {
    id: "chamados",
    label: "Chamados",
  },
  {
    id: "helper",
    label: "Helper",
  },
  { id: "usuarios", label: "Usuários" },
] as const;

function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null),
    [iniciando, setIniciando] = useState(true),
    [falha, setFalha] = useState("");
  async function carregar() {
    try {
      setUsuario(await request<Usuario>("/api/auth/sessao"));
      setFalha("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setUsuario(null);
      else setFalha((e as Error).message);
    } finally {
      setIniciando(false);
    }
  }
  useEffect(() => {
    void carregar();
    const sair = () => setUsuario(null);
    window.addEventListener("grav8:unauthorized", sair);
    return () => window.removeEventListener("grav8:unauthorized", sair);
  }, []);
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("grav8workflow-theme", theme);
    } catch {
      // A alternância continua funcionando quando o armazenamento está bloqueado.
    }
  }, [theme]);
  const currentSection = () =>
    sections.find((s) => s.id === window.location.hash.slice(1)) ?? sections[0];
  const [section, setSection] =
    useState<(typeof sections)[number]>(currentSection);
  useEffect(() => {
    const update = () => setSection(currentSection());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  const themeButton = (
    <button
      className="theme-toggle"
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"}
    >
      {theme === "dark" ? "☀ Modo claro" : "☾ Modo escuro"}
    </button>
  );
  if (iniciando)
    return (
      <main className="login-page">
        <p role="status">Verificando sessão…</p>
      </main>
    );
  if (!usuario)
    return (
      <>
        <div className="login-theme">{themeButton}</div>
        {falha ? (
          <main className="login-page">
            <section className="login-card">
              <p role="alert">{falha}</p>
              <button onClick={() => void carregar()}>Tentar novamente</button>
            </section>
          </main>
        ) : (
          <Login onLogin={carregar} />
        )}
      </>
    );
  return (
    <div className="app-shell">
      <a className="skip-link" href="#conteudo">
        Ir para o conteúdo
      </a>
      <header className="app-header">
        <div className="header-inner">
          <a
            className="brand"
            href="#trabalho"
            aria-label="Grav8Workflow, início"
          >
            <img
              className="brand-mark"
              src="/brand/grav8-symbol.svg"
              alt=""
              width="48"
              height="48"
            />
            <span className="brand-name">
              <span className="brand-wordmark">
                Grav<span className="brand-eight">8</span>
              </span>
              <span className="brand-product">WORKFLOW</span>
            </span>
          </a>
          <nav className="primary-nav" aria-label="Navegação principal">
            {sections
              .filter((item) => item.id !== "usuarios" || usuario.administrador)
              .map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={section.id === item.id ? "page" : undefined}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    {item.id === "trabalho" ? (
                      <>
                        <rect x="3" y="4" width="18" height="16" rx="3" />
                        <path d="M9 4v16M15 4v16" />
                      </>
                    ) : item.id === "chamados" ? (
                      <>
                        <rect x="4" y="3" width="16" height="18" rx="3" />
                        <path d="M8 8h8M8 12h8M8 16h4" />
                      </>
                    ) : item.id === "usuarios" ? (
                      <>
                        <circle cx="12" cy="8" r="4" />
                        <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
                      </>
                    ) : (
                      <>
                        <circle cx="12" cy="12" r="9" />
                        <path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4M12 16.5h.01" />
                      </>
                    )}
                  </svg>
                  {item.label}
                </a>
              ))}
          </nav>
          <div className="topbar-actions">
            <span className="account-name">{usuario.nome}</span>
            <button
              onClick={async () => {
                try {
                  await request("/api/auth/logout", { method: "POST" });
                  setUsuario(null);
                  setFalha("");
                } catch (e) {
                  setFalha((e as Error).message);
                }
              }}
            >
              Sair
            </button>
            <button
              className="theme-toggle"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label={
                theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"
              }
              aria-pressed={theme === "dark"}
            >
              <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
              <span className="theme-label">
                {theme === "dark" ? "Modo claro" : "Modo escuro"}
              </span>
            </button>
          </div>
        </div>
      </header>
      <div className="workspace">
        <main id="conteudo" tabIndex={-1}>
          <h1 className="visually-hidden">{section.label}</h1>
          {falha && <p role="alert">{falha}</p>}
          {section.id === "usuarios" ? (
            usuario.administrador ? (
              <Usuarios />
            ) : (
              <p>Acesso exclusivo de administradores.</p>
            )
          ) : section.id === "helper" ? (
            <>
              {" "}
              <Conta usuario={usuario} onAtualizar={carregar} />
              <section className="help-panel" aria-labelledby="help-title">
                <h2 id="help-title">O que você já pode fazer</h2>
                <details open>
                  <summary>Login, usuários e segurança</summary>
                  <p>
                    Entre com login e senha. Administradores podem criar,
                    editar, ativar e desativar usuários na aba Usuários. O
                    último administrador ativo é protegido. Em Minha conta,
                    verifique seu e-mail para entrar com código de uso único. O
                    envio depende da configuração do servidor de e-mail. Use
                    Sair para encerrar sua sessão.
                  </p>
                </details>
                <details>
                  <summary>Navegar pelo sistema</summary>
                  <p>
                    Use Área de Trabalho para conhecer a organização prevista
                    dos quadros e Chamados para consultar o escopo das
                    solicitações. Em Chamados, veja todos os registros das áreas
                    às quais você tem acesso. Use a busca para filtrar por
                    número, título, descrição, área ou responsável e Novo
                    chamado para cadastrar. Edição e movimentação ainda não
                    estão disponíveis.
                  </p>
                </details>
                <details>
                  <summary>Cadastrar um chamado</summary>
                  <p>
                    Em Chamados, clique em Novo chamado. Preencha título,
                    descrição e área, escolha a prioridade e, se desejar, um
                    responsável. Ao salvar, o sistema gera o número e registra o
                    status Aberto. A confirmação aparece somente após a
                    gravação. A lista é dividida em páginas de 50 registros; use
                    Anterior e Próxima para navegar.
                  </p>
                </details>
                <details>
                  <summary>Enviar e acessar anexos</summary>
                  <p>
                    No formulário Novo chamado, use Anexos para selecionar até 5
                    fotos, vídeos ou documentos. Ao salvar, acompanhe o
                    progresso de cada arquivo. Se algum envio falhar, use
                    Reenviar anexos sem criar outro chamado. Você também pode
                    selecionar um chamado na lista e abrir seus detalhes para
                    enviar mais arquivos, visualizar fotos, reproduzir vídeos e
                    baixar documentos. A compressão é sem perda e só é mantida
                    quando economiza espaço; formatos já comprimidos podem
                    permanecer do mesmo tamanho.
                  </p>
                </details>
                <details>
                  <summary>Alternar entre modo claro e escuro</summary>
                  <p>
                    Use o botão de tema no cabeçalho de qualquer tela. Sua
                    preferência é mantida neste navegador quando o armazenamento
                    local está disponível.
                  </p>
                </details>
                <details>
                  <summary>
                    Quais funcionalidades ainda estão pendentes?
                  </summary>
                  <p>
                    Criação de áreas, quadros interativos e inclusão de
                    comentários serão implementados nas próximas entregas.
                  </p>
                </details>
              </section>
            </>
          ) : section.id === "chamados" ? (
            <Chamados />
          ) : (
            <>
              <section className="empty-panel" aria-labelledby="empty-title">
                <div className="empty-art" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <span className="badge">Próxima etapa</span>
                <h2 id="empty-title">{sections[0].empty}</h2>
                <p>{sections[0].details}</p>
                <p className="pending-label">
                  Recurso planejado · ainda não disponível
                </p>
              </section>
            </>
          )}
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
