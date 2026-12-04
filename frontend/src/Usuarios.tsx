import { Avatar } from "./Avatar";
import { FotoPerfil } from "./FotoPerfil";
import { VinculoCodex } from "./VinculoCodex";
import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { request } from "./api";
import { VerificacaoEmail, type Usuario } from "./Identidade";
type Lista = { itens: Usuario[]; total: number };
const vazio = {
  nome: "",
  login: "",
  email: "",
  senha: "",
  senhaAtual: "",
  ativo: true,
  administrador: false,
};
export function Usuarios({
  proprio,
  onSalvo,
  fechar,
}: {
  proprio?: Usuario;
  onSalvo?: () => Promise<void>;
  fechar?: () => void;
}) {
  const [lista, setLista] = useState<Lista>({ itens: [], total: 0 }),
    [busca, setBusca] = useState(""),
    [pagina, setPagina] = useState(1),
    [erro, setErro] = useState(""),
    [loading, setLoading] = useState(true),
    [edit, setEdit] = useState<Usuario | null | undefined>(proprio),
    [form, setForm] = useState(
      proprio ? { ...vazio, ...proprio, email: proprio.email || "" } : vazio,
    ),
    [busy, setBusy] = useState(false),
    [atualizar, setAtualizar] = useState(0),
    [msg, setMsg] = useState("");
  useEffect(() => {
    if (proprio) return;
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
            senhaAtual: "",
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
      {!proprio && (
        <>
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
                    <div className="user-card-heading">
                      <Avatar pessoa={u} tamanho={40} />
                      <h2>{u.nome}</h2>
                    </div>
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
        </>
      )}
      {edit !== undefined && (
        <div className="user-editor">
          <section
            aria-label={proprio ? "Dados pessoais" : undefined}
            aria-labelledby={proprio ? undefined : "user-title"}
          >
            {!proprio && (
              <h2 id="user-title">
                {proprio
                  ? "Editar meu perfil"
                  : edit
                    ? "Editar usuário"
                    : "Novo usuário"}
              </h2>
            )}
            {edit && (
              <FotoPerfil
                usuario={edit}
                onAlterado={(fotoVersao) => {
                  if (proprio) void onSalvo?.();
                  setEdit((prev) => (prev ? { ...prev, fotoVersao } : prev));
                  setAtualizar((v) => v + 1);
                }}
              />
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setMsg("");
                try {
                  const salvo = await request<Usuario>(
                    proprio
                      ? "/api/auth/perfil"
                      : edit
                        ? `/api/usuarios/${edit.id}`
                        : "/api/usuarios",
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
                  if (proprio) {
                    await onSalvo?.();
                    fechar?.();
                  } else if (!edit) {
                    setEdit(salvo);
                    setForm({
                      ...vazio,
                      nome: salvo.nome,
                      login: salvo.login,
                      email: salvo.email || "",
                      ativo: salvo.ativo,
                      administrador: salvo.administrador,
                    });
                  } else {
                    setForm(vazio);
                    setEdit(undefined);
                  }
                  setAtualizar((v) => v + 1);
                } catch (e) {
                  setMsg((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="form-columns user-fields">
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
                    onChange={(e) =>
                      setForm({ ...form, login: e.target.value })
                    }
                  />
                </label>
                <label>
                  E-mail (opcional)
                  <input
                    type="email"
                    maxLength={254}
                    value={form.email}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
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
                    onChange={(e) =>
                      setForm({ ...form, senha: e.target.value })
                    }
                  />
                </label>
              </div>
              <p className="form-hint">
                Use pelo menos 8 caracteres, com letras minúsculas e números.
                Alterar acesso, login, e-mail ou senha encerra as sessões do
                usuário.
              </p>
              <VinculoCodex usuarioId={edit?.id} />
              {!proprio && (
                <div className="user-access">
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
                </div>
              )}
              {proprio && (
                <label>
                  Senha atual (para alterar login, e-mail ou senha)
                  <input
                    type="password"
                    autoComplete="current-password"
                    maxLength={256}
                    value={form.senhaAtual}
                    onChange={(e) =>
                      setForm({ ...form, senhaAtual: e.target.value })
                    }
                  />
                </label>
              )}
              {msg && <p role="alert">{msg}</p>}
              <div className="form-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    fechar?.();
                    setEdit(undefined);
                    setForm(vazio);
                  }}
                >
                  <X size={16} aria-hidden="true" /> Cancelar
                </button>
                <button className="primary-button" disabled={busy}>
                  <Check size={17} aria-hidden="true" />
                  {busy ? "Salvando…" : "Salvar usuário"}
                </button>
              </div>
            </form>
            {proprio?.email && onSalvo && (
              <VerificacaoEmail usuario={proprio} onAtualizar={onSalvo} />
            )}
          </section>
        </div>
      )}
    </section>
  );
}
