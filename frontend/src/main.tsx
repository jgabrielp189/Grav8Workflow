import { LogOut } from "lucide-react";
import { MenuPerfil } from "./Avatar";
import { Trabalho } from "./Trabalho";
import { StrictMode, useEffect, useState, lazy, Suspense, useRef } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { Login, type Usuario } from "./Identidade";
import { Usuarios } from "./Usuarios";
import { request, ApiError } from "./api";
import { Chamados } from "./Chamados";
const Helpers = lazy(() =>
  import("./Helpers").then((m) => ({ default: m.Helpers })),
);
import { Modal } from "./kanban/Modal";
import { AutorizarCodex } from "./VinculoCodex";

const sections = [
  {
    id: "trabalho",
    label: "Área de Trabalho",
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
  const cabecalho = useRef<HTMLElement>(null);
  const [perfil, setPerfil] = useState(false);
  const [usuario, setUsuario] = useState<Usuario | null>(null),
    [iniciando, setIniciando] = useState(true),
    [falha, setFalha] = useState("");
  useEffect(() => {
    const elemento = cabecalho.current;
    if (!elemento) return;
    const medir = () =>
      document.documentElement.style.setProperty(
        "--app-header-height",
        `${elemento.getBoundingClientRect().height}px`,
      );
    const observer = new ResizeObserver(medir);
    observer.observe(elemento);
    medir();
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--app-header-height");
    };
  }, [usuario?.id]);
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
  if (window.location.pathname === "/codex/autorizar")
    return <AutorizarCodex usuario={usuario} />;
  return (
    <div className="app-shell">
      <a className="skip-link" href="#conteudo">
        Ir para o conteúdo
      </a>
      <header ref={cabecalho} className="app-header">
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
            <MenuPerfil pessoa={usuario} editar={() => setPerfil(true)} />
            <span className="account-name">{usuario.nome}</span>
            <button
              aria-label="Sair"
              title="Sair"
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
              <LogOut size={18} aria-hidden="true" />
              <span className="logout-label">Sair</span>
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
      {perfil && (
        <Modal
          titulo="Meu perfil"
          className="profile-dialog"
          fechar={() => setPerfil(false)}
        >
          <Usuarios
            proprio={usuario}
            onSalvo={carregar}
            fechar={() => setPerfil(false)}
          />
        </Modal>
      )}
      <div className="workspace">
        <main
          id="conteudo"
          tabIndex={-1}
          className={section.id === "trabalho" ? "main-workspace" : undefined}
        >
          <h1 className="visually-hidden">{section.label}</h1>
          {falha && <p role="alert">{falha}</p>}
          {section.id === "usuarios" ? (
            usuario.administrador ? (
              <Usuarios />
            ) : (
              <p>Acesso exclusivo de administradores.</p>
            )
          ) : section.id === "helper" ? (
            <Suspense fallback={<p role="status">Carregando helpers…</p>}>
              <Helpers />
            </Suspense>
          ) : section.id === "chamados" ? (
            <Chamados />
          ) : (
            <Trabalho administrador={usuario.administrador} />
          )}
        </main>
        {section.id !== "trabalho" && <footer>Grav8Workflow</footer>}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
