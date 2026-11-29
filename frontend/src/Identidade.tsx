import { useEffect, useState, type FormEvent } from "react";
import { request } from "./api";
export type Usuario = {
  id: string;
  nome: string;
  login: string;
  email: string | null;
  emailVerificado: boolean;
  ativo: boolean;
  administrador: boolean;
  versao: string;
};
export function Login({ onLogin }: { onLogin: () => Promise<void> }) {
  const [emailMode, setEmailMode] = useState(false),
    [login, setLogin] = useState(""),
    [senha, setSenha] = useState(""),
    [email, setEmail] = useState(""),
    [codigo, setCodigo] = useState(""),
    [desafio, setDesafio] = useState(""),
    [mensagem, setMensagem] = useState(""),
    [busy, setBusy] = useState(false),
    [ate, setAte] = useState(0),
    [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMensagem("");
    try {
      if (!emailMode) {
        await request("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ login, senha }),
        });
        setSenha("");
        await onLogin();
      } else if (!desafio) {
        await solicitar();
      } else {
        await request("/api/auth/codigo/entrar", {
          method: "POST",
          body: JSON.stringify({ desafioId: desafio, codigo }),
        });
        setCodigo("");
        await onLogin();
      }
    } catch (e) {
      setMensagem((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function solicitar() {
    const r = await request<{ desafioId: string; message: string }>(
      "/api/auth/codigo/solicitar",
      { method: "POST", body: JSON.stringify({ email }) },
    );
    setDesafio(r.desafioId);
    setCodigo("");
    setAte(Date.now() + 60000);
    setMensagem(r.message);
  }
  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand">
          <img
            src="/brand/grav8-symbol.svg"
            width="64"
            height="64"
            alt="Grav8Workflow"
          />
          <div>
            <p className="brand-product">GRAV8 WORKFLOW</p>
            <h1>Seja Bem Vindo</h1>
          </div>
        </div>
        <p>Entre para acompanhar seu trabalho.</p>
        <form onSubmit={enviar}>
          {emailMode ? (
            <>
              <label>
                E-mail
                <input
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  value={email}
                  disabled={!!desafio}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {desafio && (
                <label>
                  Código de acesso
                  <input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                  />
                </label>
              )}
            </>
          ) : (
            <>
              <label>
                Login
                <input
                  required
                  maxLength={64}
                  autoComplete="username"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                />
              </label>
              <label>
                Senha
                <input
                  type="password"
                  required
                  maxLength={256}
                  autoComplete="current-password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                />
              </label>
            </>
          )}
          {mensagem && <p role="status">{mensagem}</p>}
          <button className="primary-button" disabled={busy}>
            {busy
              ? "Aguarde…"
              : emailMode && !desafio
                ? "Receber código"
                : "Entrar"}
          </button>
        </form>
        {emailMode && desafio && (
          <button
            disabled={busy || agora < ate}
            onClick={() => {
              setBusy(true);
              solicitar()
                .catch((e) => setMensagem(e.message))
                .finally(() => setBusy(false));
            }}
          >
            Reenviar código{" "}
            {agora < ate ? `(${Math.ceil((ate - agora) / 1000)}s)` : ""}
          </button>
        )}
        <button
          disabled={busy}
          onClick={() => {
            setEmailMode(!emailMode);
            setDesafio("");
            setCodigo("");
            setSenha("");
            setMensagem("");
          }}
        >
          {emailMode
            ? "Entrar com login e senha"
            : "Entrar com código por e-mail"}
        </button>
        {emailMode && (
          <p className="form-hint">
            Disponível para e-mails previamente verificados. Sem acesso ao
            e-mail? Use login e senha.
          </p>
        )}
      </section>
    </main>
  );
}
export function Conta({
  usuario,
  onAtualizar,
}: {
  usuario: Usuario;
  onAtualizar: () => Promise<void>;
}) {
  const [desafio, setDesafio] = useState(""),
    [codigo, setCodigo] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false),
    [ate, setAte] = useState(0),
    [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <section className="help-panel account-panel">
      <h2>Minha conta</h2>
      <p>
        {usuario.nome} · {usuario.login}
      </p>
      <p>
        {usuario.email ||
          "E-mail não cadastrado. Solicite a inclusão a um administrador."}
      </p>
      {usuario.email && !usuario.emailVerificado && (
        <>
          <p>Verifique seu e-mail para habilitar o acesso por código.</p>
          <button
            disabled={busy || agora < ate}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await request<{ desafioId: string; message: string }>(
                  "/api/auth/email/solicitar-verificacao",
                  { method: "POST" },
                );
                setDesafio(r.desafioId);
                setMsg(r.message);
                setAte(Date.now() + 60000);
              } catch (e) {
                setMsg((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Enviar código de verificação{" "}
            {agora < ate ? `(${Math.ceil((ate - agora) / 1000)}s)` : ""}
          </button>
          {desafio && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await request("/api/auth/email/confirmar", {
                    method: "POST",
                    body: JSON.stringify({ desafioId: desafio, codigo }),
                  });
                  setCodigo("");
                  setDesafio("");
                  await onAtualizar();
                  setMsg("E-mail verificado.");
                } catch (e) {
                  setMsg((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Código de verificação
                <input
                  required
                  pattern="[0-9]{6}"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                />
              </label>
              <button disabled={busy}>Confirmar e-mail</button>
            </form>
          )}
        </>
      )}
      {usuario.emailVerificado && <p>E-mail verificado.</p>}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
