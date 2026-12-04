import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  FolderPlus,
  Plus,
  Search,
  Save,
} from "lucide-react";
import { request } from "./api";
import { Modal, useSaida } from "./kanban/Modal";
import { EditorTexto } from "./kanban/EditorTexto";
import { AnexosChamado } from "./Anexos";
import "./kanban/kanban.css";

type Projeto = {
  id: string;
  nome: string;
  areaTrabalhoId: string;
  podeEditar: boolean;
};
type Opcoes = { projetos: Projeto[]; areas: { id: string; nome: string }[] };
type Resumo = { id: string; titulo: string; alteradoEm: string };
type Detalhe = Resumo & {
  projetoId: string;
  conteudoHtml: string;
  autor: string;
  criadoEm: string;
  versao: string;
  podeEditar: boolean;
  comentarios: { id: string; texto: string; autor: string; criadoEm: string }[];
  historico: {
    id: string;
    detalhes: string;
    usuario: string;
    criadoEm: string;
  }[];
};
const data = (s: string) => new Date(s).toLocaleString("pt-BR");
export function Helpers() {
  const [opcoes, setOpcoes] = useState<Opcoes>(),
    [projeto, setProjeto] = useState(""),
    [busca, setBusca] = useState(""),
    [pagina, setPagina] = useState(1),
    [lista, setLista] = useState<{ itens: Resumo[]; total: number }>(),
    [erro, setErro] = useState(""),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0),
    [aberto, setAberto] = useState<string | null>(null),
    [novoProjeto, setNovoProjeto] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    request<Opcoes>("/api/helpers/projetos", { signal: c.signal })
      .then(setOpcoes)
      .catch((e) => {
        if (!c.signal.aborted) setErro(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [retry]);
  useEffect(() => {
    if (!projeto) {
      setLoading(!opcoes);
      return;
    }
    const c = new AbortController();
    setLoading(true);
    setLista(undefined);
    setErro("");
    const timer = setTimeout(() => {
      request<{ itens: Resumo[]; total: number }>(
        `/api/helpers?projetoId=${projeto}&busca=${encodeURIComponent(busca)}&pagina=${pagina}`,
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
      clearTimeout(timer);
      c.abort();
    };
  }, [projeto, busca, pagina, retry, opcoes]);
  if (aberto)
    return (
      <HelperDetalhe
        key={aberto}
        id={aberto}
        projeto={projeto}
        projetos={opcoes?.projetos || []}
        voltar={() => {
          setAberto(null);
          setRetry((v) => v + 1);
        }}
      />
    );
  return (
    <section className="tickets helper-panel" aria-label="Helpers">
      <div className="section-heading">
        <div className="heading-title">
          {projeto && (
            <button
              onClick={() => {
                setProjeto("");
                setBusca("");
                setPagina(1);
                setErro("");
              }}
            >
              <ArrowLeft size={16} /> Projetos
            </button>
          )}
          <h2>
            {projeto
              ? opcoes?.projetos.find((p) => p.id === projeto)?.nome
              : "Projetos"}
          </h2>
        </div>
        {!projeto && !!opcoes?.areas.length && (
          <button
            className="primary-button"
            onClick={() => setNovoProjeto(true)}
          >
            <FolderPlus size={16} /> Novo projeto
          </button>
        )}
      </div>
      {projeto && (
        <div className="tickets-toolbar">
          <label className="search-field">
            Buscar helpers
            <div className="search-input">
              <Search size={18} />
              <input
                type="search"
                value={busca}
                maxLength={200}
                placeholder="Título ou conteúdo"
                onChange={(e) => {
                  setBusca(e.target.value);
                  setPagina(1);
                }}
              />
            </div>
          </label>
          {opcoes?.projetos.find((p) => p.id === projeto)?.podeEditar && (
            <button
              className="primary-button"
              onClick={() => setAberto("novo")}
            >
              <Plus size={16} /> Novo helper
            </button>
          )}
        </div>
      )}
      {erro && (
        <p role="alert">
          {erro}{" "}
          <button onClick={() => setRetry((v) => v + 1)}>
            Tentar novamente
          </button>
        </p>
      )}
      {loading ? (
        <p role="status">Carregando…</p>
      ) : !projeto ? (
        <div className="boards-grid">
          {opcoes?.projetos.map((p) => (
            <button
              className="board-tile"
              key={p.id}
              onClick={() => {
                setProjeto(p.id);
                setPagina(1);
              }}
            >
              <BookOpen size={20} />
              <strong>{p.nome}</strong>
            </button>
          ))}
          {!opcoes?.projetos.length && !erro && (
            <p className="compact-empty">Nenhum projeto.</p>
          )}
        </div>
      ) : (
        <>
          <div className="helper-list">
            {lista?.itens.map((h) => (
              <button key={h.id} onClick={() => setAberto(h.id)}>
                <BookOpen size={18} />
                <strong>{h.titulo}</strong>
              </button>
            ))}
          </div>
          {lista && !lista.itens.length && (
            <p className="compact-empty">
              {busca ? "Nenhum resultado." : "Nenhum helper."}
            </p>
          )}
          {lista && lista.total > 50 && (
            <div className="pagination">
              <button
                disabled={pagina === 1}
                onClick={() => setPagina((p) => p - 1)}
              >
                Anterior
              </button>
              <span>Página {pagina}</span>
              <button
                disabled={pagina * 50 >= lista.total}
                onClick={() => setPagina((p) => p + 1)}
              >
                Próxima
              </button>
            </div>
          )}
        </>
      )}
      {novoProjeto && opcoes && (
        <NovoProjeto
          areas={opcoes.areas}
          fechar={() => setNovoProjeto(false)}
          salvo={(id) => {
            setNovoProjeto(false);
            setProjeto(id);
            setRetry((v) => v + 1);
          }}
        />
      )}
    </section>
  );
}
function NovoProjeto({
  areas,
  fechar,
  salvo,
}: {
  areas: Opcoes["areas"];
  fechar: () => void;
  salvo: (id: string) => void;
}) {
  const [nome, setNome] = useState(""),
    [area, setArea] = useState(areas[0]?.id || ""),
    [erro, setErro] = useState(""),
    [busy, setBusy] = useState(false);
  const trava = useRef(false);
  return (
    <Modal titulo="Novo projeto" fechar={fechar} busy={busy}>
      <form
        className="compact-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (trava.current) return;
          trava.current = true;
          setBusy(true);
          setErro("");
          try {
            const r = await request<{ id: string }>("/api/helpers/projetos", {
              method: "POST",
              body: JSON.stringify({ nome, areaTrabalhoId: area }),
            });
            salvo(r.id);
          } catch (e) {
            setErro((e as Error).message);
          } finally {
            trava.current = false;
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
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </label>
        <label>
          Área de trabalho
          <select
            required
            value={area}
            onChange={(e) => setArea(e.target.value)}
          >
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </select>
        </label>
        {erro && <p role="alert">{erro}</p>}
        <div className="form-actions">
          <button type="button" disabled={busy} onClick={fechar}>
            Cancelar
          </button>
          <button className="primary-button" disabled={busy}>
            {busy ? "Salvando…" : "Criar projeto"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function HelperDetalhe({
  id,
  projeto,
  projetos,
  voltar,
}: {
  id: string;
  projeto: string;
  projetos: Projeto[];
  voltar: () => void;
}) {
  const [d, setD] = useState<Detalhe>(),
    [erro, setErro] = useState(""),
    [msg, setMsg] = useState(""),
    [edit, setEdit] = useState(id === "novo"),
    [titulo, setTitulo] = useState(""),
    [conteudo, setConteudo] = useState(""),
    [destino, setDestino] = useState(projeto),
    [busy, setBusy] = useState(false),
    [arquivosBusy, setArquivosBusy] = useState(false),
    [comentario, setComentario] = useState(""),
    [retry, setRetry] = useState(0);
  const novoId = useRef(crypto.randomUUID()),
    envio = useRef(crypto.randomUUID()),
    trava = useRef(false);
  const atual = id === "novo" ? d?.id : id;
  const carregar = async () => {
    if (atual) {
      const r = await request<Detalhe>(`/api/helpers/${atual}`);
      setD(r);
      return r;
    }
  };
  useEffect(() => {
    if (id === "novo") return;
    setErro("");
    const c = new AbortController();
    request<Detalhe>(`/api/helpers/${id}`, { signal: c.signal })
      .then(setD)
      .catch((e) => {
        if (!c.signal.aborted) setErro(e.message);
      });
    return () => c.abort();
  }, [id, retry]);
  const sujo =
    edit &&
    (titulo !== (d?.titulo || "") ||
      conteudo !== (d?.conteudoHtml || "") ||
      destino !== (d?.projetoId || projeto));
  const saida = useSaida(sujo || !!comentario.trim(), voltar);
  const cancelarEdicao = useSaida(sujo, () => (d ? setEdit(false) : voltar()));
  async function salvar() {
    if (trava.current) return;
    trava.current = true;
    setBusy(true);
    setErro("");
    try {
      const r = await request<{ id: string }>(
        atual ? `/api/helpers/${atual}` : "/api/helpers",
        {
          method: atual ? "PUT" : "POST",
          body: JSON.stringify({
            id: atual || novoId.current,
            projetoId: destino,
            titulo,
            conteudoHtml: conteudo,
            versao: d?.versao,
          }),
        },
      );
      const novo = await request<Detalhe>(`/api/helpers/${r.id}`);
      setD(novo);
      setEdit(false);
      setMsg("Helper salvo.");
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setBusy(false);
      trava.current = false;
    }
  }
  return (
    <section className="helper-detail">
      <div className="tickets-toolbar">
        <button disabled={busy || arquivosBusy} onClick={saida.pedir}>
          <ArrowLeft size={16} /> Helpers
        </button>
        <h2>{d?.titulo || "Novo helper"}</h2>
        {d?.podeEditar && !edit && (
          <button
            onClick={() => {
              setTitulo(d.titulo);
              setConteudo(d.conteudoHtml);
              setDestino(d.projetoId);
              setEdit(true);
              setMsg("");
            }}
          >
            Editar helper
          </button>
        )}
      </div>
      {saida.aviso}
      {cancelarEdicao.aviso}
      {erro && (
        <p role="alert">
          {erro}
          {!d && id !== "novo" && (
            <button onClick={() => setRetry((v) => v + 1)}>
              Tentar novamente
            </button>
          )}
        </p>
      )}
      {msg && <p role="status">{msg}</p>}
      {edit ? (
        <form
          className="compact-form"
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <label>
            Título
            <input
              autoFocus
              required
              maxLength={200}
              disabled={busy}
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
            />
          </label>
          <label>
            Projeto
            <select
              value={destino}
              disabled={busy}
              required
              onChange={(e) => setDestino(e.target.value)}
            >
              {projetos
                .filter((p) => p.podeEditar)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
            </select>
          </label>
          <EditorTexto
            valor={conteudo}
            onChange={setConteudo}
            disabled={busy}
          />
          <div className="form-actions">
            <button
              type="button"
              disabled={busy}
              onClick={cancelarEdicao.pedir}
            >
              Cancelar
            </button>
            <button className="primary-button" disabled={busy}>
              <Save size={16} />
              {busy ? "Salvando…" : "Salvar helper"}
            </button>
          </div>
        </form>
      ) : d ? (
        <>
          <p className="form-note">
            {d.autor} · Criado em {data(d.criadoEm)} · Alterado em{" "}
            {data(d.alteradoEm)}
          </p>
          <div
            className="rich-content"
            dangerouslySetInnerHTML={{ __html: d.conteudoHtml }}
          />
          <AnexosChamado
            key={d.id}
            chamadoId={d.id}
            total={0}
            podeAnexar={d.podeEditar}
            baseUrl={`/api/helpers/${d.id}/anexos`}
            inicialmenteAberto
            onAlterado={() => void carregar().catch((e) => setErro(e.message))}
            onOcupado={setArquivosBusy}
          />
          <section>
            <h3>Comentários</h3>
            {d.comentarios.map((c) => (
              <article key={c.id}>
                <strong>{c.autor}</strong> <time>{data(c.criadoEm)}</time>
                <p className="plain-comment">{c.texto}</p>
              </article>
            ))}
            {d.podeEditar && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (trava.current) return;
                  trava.current = true;
                  setBusy(true);
                  setErro("");
                  try {
                    await request(`/api/helpers/${d.id}/comentarios`, {
                      method: "POST",
                      body: JSON.stringify({
                        texto: comentario,
                        envioId: envio.current,
                      }),
                    });
                    setComentario("");
                    envio.current = crypto.randomUUID();
                    await carregar();
                    setMsg("Comentário adicionado.");
                  } catch (e) {
                    setErro((e as Error).message);
                  } finally {
                    trava.current = false;
                    setBusy(false);
                  }
                }}
              >
                <label>
                  Comentário
                  <textarea
                    required
                    maxLength={5000}
                    disabled={busy}
                    value={comentario}
                    onChange={(e) => setComentario(e.target.value)}
                  />
                </label>
                <button disabled={busy || !comentario.trim()}>Comentar</button>
              </form>
            )}
          </section>
          <details>
            <summary>Histórico</summary>
            {d.historico.map((h) => (
              <p key={h.id}>
                <strong>{h.usuario}</strong> · {data(h.criadoEm)} · {h.detalhes}
              </p>
            ))}
          </details>
        </>
      ) : (
        !erro && <p role="status">Carregando…</p>
      )}
    </section>
  );
}
