import { useEffect, useState } from "react";
import { request } from "./api";
import type { Usuario } from "./Identidade";
type Lista = { itens: Usuario[]; total: number };
const vazio = {
  nome: "",
  login: "",
  email: "",
  senha: "",
  ativo: true,
  administrador: false,
};
export function Usuarios() {
  const [lista, setLista] = useState<Lista>({ itens: [], total: 0 }),
    [busca, setBusca] = useState(""),
    [pagina, setPagina] = useState(1),
    [erro, setErro] = useState(""),
    [loading, setLoading] = useState(true),
    [edit, setEdit] = useState<Usuario | null | undefined>(),
    [form, setForm] = useState(vazio),
    [busy, setBusy] = useState(false),
    [atualizar, setAtualizar] = useState(0),
    [msg, setMsg] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setErro("");
    const t = setTimeout(() => {
      request<Lista>(
        `/api/usuarios?busca=${encodeURIComponent(busca)}&pagina=${pagina}`,
        { signal: c.signal },
      )
        .then(setLista)
        .catch((e) => {
          if (!c.signal.aborted) setErro(e.message);
        })
        .finally(() => {
          if (!c.signal.aborted) setLoading(false);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [busca, pagina, atualizar]);
  function abrir(u: Usuario | null) {
    setEdit(u);
    setForm(
      u
        ? {
            nome: u.nome,
            login: u.login || "",
            email: u.email || "",
            senha: "",
            ativo: u.ativo,
            administrador: u.administrador,
          }
        : vazio,
    );
    setMsg("");
  }
  return (
    <section className="users-panel">
      <div className="tickets-toolbar">
        <label className="search-field">
          Buscar usuários
          <input
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setPagina(1);
            }}
            placeholder="Nome, login ou e-mail"
            maxLength={150}
          />
        </label>
        <button className="primary-button" onClick={() => abrir(null)}>
          + Novo usuário
        </button>
      </div>
      {loading ? (
        <p role="status">Carregando usuários…</p>
      ) : erro ? (
        <p role="alert">
          {erro}{" "}
          <button onClick={() => setAtualizar((v) => v + 1)}>
            Tentar novamente
          </button>
        </p>
      ) : (
        <>
          <p>{lista.total} usuário(s)</p>
          <div className="user-grid">
            {lista.itens.map((u) => (
              <article className="user-card" key={u.id}>
                <h2>{u.nome}</h2>
                <p>{u.login || "Cadastro anterior, sem login"}</p>
                <p>{u.email || "Sem e-mail"}</p>
                <p>
                  {u.administrador ? "Administrador" : "Usuário"} ·{" "}
                  {u.ativo ? "Ativo" : "Inativo"}
                </p>
                <button onClick={() => abrir(u)}>Editar {u.nome}</button>
              </article>
            ))}
          </div>
          {!lista.itens.length && <p>Nenhum usuário encontrado.</p>}
          <div className="pagination">
            <button
              disabled={pagina === 1}
              onClick={() => setPagina((v) => v - 1)}
            >
              Anterior
            </button>
            <span>Página {pagina}</span>
            <button
              disabled={pagina * 50 >= lista.total}
              onClick={() => setPagina((v) => v + 1)}
            >
              Próxima
            </button>
          </div>
        </>
      )}
      {edit !== undefined && (
        <div className="user-editor">
          <section aria-labelledby="user-title">
            <h2 id="user-title">{edit ? "Editar usuário" : "Novo usuário"}</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setMsg("");
                try {
                  await request(
                    edit ? `/api/usuarios/${edit.id}` : "/api/usuarios",
                    {
                      method: edit ? "PUT" : "POST",
                      body: JSON.stringify({
                        ...form,
                        email: form.email || null,
                        senha: form.senha || null,
                        versao: edit?.versao,
                      }),
                    },
                  );
                  setForm(vazio);
                  setEdit(undefined);
                  setAtualizar((v) => v + 1);
                } catch (e) {
                  setMsg((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Nome
                <input
                  autoFocus
                  required
                  maxLength={150}
                  value={form.nome}
                  onChange={(e) => setForm({ ...form, nome: e.target.value })}
                />
              </label>
              <label>
                Login
                <input
                  required
                  pattern="[A-Za-z0-9._-]{3,64}"
                  maxLength={64}
                  autoComplete="off"
                  value={form.login}
                  onChange={(e) => setForm({ ...form, login: e.target.value })}
                />
              </label>
              <label>
                E-mail (opcional)
                <input
                  type="email"
                  maxLength={254}
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </label>
              <label>
                {edit
                  ? "Nova senha (deixe em branco para manter)"
                  : "Senha inicial"}
                <input
                  type="password"
                  required={!edit}
                  minLength={8}
                  maxLength={256}
                  autoComplete="new-password"
                  value={form.senha}
                  onChange={(e) => setForm({ ...form, senha: e.target.value })}
                />
              </label>
              <p className="form-hint">
                Use pelo menos 8 caracteres, com letras minúsculas e números.
                Alterar acesso, login, e-mail ou senha encerra as sessões do
                usuário.
              </p>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={form.ativo}
                  onChange={(e) =>
                    setForm({ ...form, ativo: e.target.checked })
                  }
                />
                Ativo
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={form.administrador}
                  onChange={(e) =>
                    setForm({ ...form, administrador: e.target.checked })
                  }
                />
                Administrador
              </label>
              {msg && <p role="alert">{msg}</p>}
              <div className="form-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEdit(undefined);
                    setForm(vazio);
                  }}
                >
                  Cancelar
                </button>
                <button className="primary-button" disabled={busy}>
                  {busy ? "Salvando…" : "Salvar usuário"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
