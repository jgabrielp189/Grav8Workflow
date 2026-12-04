import { Archive, ArrowLeft, Plus, Search } from "lucide-react";
import { AcaoIcone, IconeLista } from "./kanban/Icones";
import "./kanban/kanban.css";
import { useEffect, useRef, useState, lazy, Suspense } from "react";
import { request } from "./api";
import { type Quadro, type Mutar } from "./kanban/types";
import { QuadroKanban } from "./kanban/QuadroKanban";
import { EditarEstrutura, type Edicao } from "./kanban/EditarEstrutura";
const CardModal = lazy(() =>
  import("./kanban/CardModal").then((m) => ({ default: m.CardModal })),
);

type Home = {
  areas: { id: string; nome: string; podeEditar: boolean }[];
  quadros: {
    id: string;
    nome: string;
    descricao: string;
    areaTrabalhoId: string;
  }[];
};
export function Trabalho({ administrador }: { administrador: boolean }) {
  const [home, setHome] = useState<Home | null>(null),
    [area, setArea] = useState(""),
    [id, setId] = useState(
      () => new URLSearchParams(location.search).get("quadro") || "",
    ),
    [quadro, setQuadro] = useState<Quadro | null>(null),
    [loading, setLoading] = useState(true),
    [erro, setErro] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0),
    [edicao, setEdicao] = useState<Edicao | null>(null),
    [cardId, setCardId] = useState(
      () => new URLSearchParams(location.search).get("card") || "",
    ),
    [arquivo, setArquivo] = useState(false),
    [busca, setBusca] = useState(""),
    [msg, setMsg] = useState("");
  const origemCard = useRef<HTMLElement | null>(null);
  async function carregarHome() {
    const h = await request<Home>("/api/quadros");
    setHome(h);
    setArea((prev) =>
      h.areas.some((a) => a.id === prev) ? prev : h.areas[0]?.id || "",
    );
    return h;
  }
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setErro("");
    const url = id ? `/api/quadros/${id}` : "/api/quadros";
    request<Quadro | Home>(url, { signal: c.signal })
      .then((d) => {
        if (c.signal.aborted) return;
        if (id) setQuadro(d as Quadro);
        else {
          setHome(d as Home);
          setArea((prev) =>
            (d as Home).areas.some((a) => a.id === prev)
              ? prev
              : (d as Home).areas[0]?.id || "",
          );
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setErro(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [id, retry]);
  async function atualizar() {
    if (!id) return;
    setQuadro(await request<Quadro>(`/api/quadros/${id}`));
  }
  const mutar: Mutar = async (path, dados = {}, metodo = "POST", otimista) => {
    if (!quadro || busy) return false;
    if (busca.trim() && (path.endsWith("/mover") || path === "/listas/ordem")) {
      setErro("Limpe a pesquisa para mover ou reordenar.");
      return false;
    }
    const anterior = quadro;
    setBusy(true);
    setErro("");
    setMsg("");
    if (otimista) setQuadro(otimista);
    try {
      await request(`/api/quadros/${quadro.id}${path}`, {
        method: metodo,
        body: JSON.stringify({ ...dados, versao: anterior.versao }),
      });
      await atualizar();
      setMsg("Alteração salva.");
      return true;
    } catch (e) {
      setQuadro(anterior);
      setErro((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  async function salvar(dados: {
    nome: string;
    descricao: string;
    titulo: string;
    chamadoId: string | null;
    icone: string | null;
  }) {
    if (!edicao) return false;
    if (edicao.tipo === "areaNova" || edicao.tipo === "quadroNovo") {
      setBusy(true);
      setErro("");
      try {
        if (edicao.tipo === "areaNova") {
          const r = await request<{ id: string }>("/api/quadros/areas", {
            method: "POST",
            body: JSON.stringify({ nome: dados.nome, versao: "" }),
          });
          await carregarHome();
          setArea(r.id);
        } else {
          const r = await request<{ id: string }>("/api/quadros", {
            method: "POST",
            body: JSON.stringify({ ...dados, areaTrabalhoId: area }),
          });
          setId(r.id);
        }
        return true;
      } catch (e) {
        setErro((e as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    }
    if (edicao.tipo === "quadroEditar") return mutar("", dados, "PUT");
    if (edicao.tipo === "listaNova") return mutar("/listas", dados);
    if (edicao.tipo === "listaEditar")
      return mutar("/listas/" + edicao.id, dados, "PUT");
    if (edicao.tipo === "arquivoLista")
      return mutar(`/listas/${edicao.id}/arquivo`, { arquivado: true });
    return mutar("/cards", {
      listaId: edicao.id,
      titulo: dados.titulo,
      chamadoId: dados.chamadoId,
    });
  }
  const abrirCard = (id: string) => {
    origemCard.current = document.activeElement as HTMLElement;
    setCardId(id);
  };
  const fecharCard = () => {
    setCardId("");
    requestAnimationFrame(() => {
      if (origemCard.current?.isConnected) origemCard.current.focus();
      else document.querySelector<HTMLElement>(".board-title")?.focus();
    });
  };
  const card = quadro?.cards.find((c) => c.id === cardId);
  return (
    <section className="work-area work-compact" aria-label="Área de Trabalho">
      {erro && (
        <div className="board-error" role="alert">
          <p>{erro}</p>
          <button disabled={busy} onClick={() => setRetry((v) => v + 1)}>
            Tentar novamente
          </button>
        </div>
      )}
      {loading ? (
        <p className="list-state" role="status">
          Carregando…
        </p>
      ) : !id ? (
        <>
          <div className="work-home-toolbar">
            <h2>Quadros</h2>
            <label className="area-choice">
              <span className="visually-hidden">Área de trabalho</span>
              <select
                aria-label="Área de trabalho"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              >
                {home?.areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </select>
            </label>
            {home?.areas.find((a) => a.id === area)?.podeEditar && (
              <button
                className="primary-button"
                onClick={() => setEdicao({ tipo: "quadroNovo" })}
              >
                <Plus size={16} />
                Novo quadro
              </button>
            )}
            {administrador && (
              <button onClick={() => setEdicao({ tipo: "areaNova" })}>
                Nova área
              </button>
            )}
          </div>
          <div className="boards-grid">
            {home?.quadros
              .filter((q) => q.areaTrabalhoId === area)
              .map((q) => (
                <button
                  key={q.id}
                  className="board-tile"
                  onClick={() => {
                    setQuadro(null);
                    setBusca("");
                    setId(q.id);
                    setArquivo(false);
                  }}
                >
                  <strong>{q.nome}</strong>
                </button>
              ))}
          </div>
          {home && !home.quadros.some((q) => q.areaTrabalhoId === area) && (
            <p className="compact-empty">Nenhum quadro nesta área.</p>
          )}
        </>
      ) : quadro ? (
        <>
          <div className="board-toolbar">
            <AcaoIcone
              nome="Todos os quadros"
              disabled={busy}
              onClick={() => {
                setId("");
                setQuadro(null);
                setMsg("");
                setErro("");
              }}
            >
              <ArrowLeft size={18} />
            </AcaoIcone>
            <h2 className="board-title" tabIndex={-1}>
              {quadro.podeEditar ? (
                <button
                  className="editable-title"
                  disabled={busy}
                  aria-label={quadro.nome}
                  title="Configurar quadro"
                  onClick={() =>
                    setEdicao({
                      tipo: "quadroEditar",
                      nome: quadro.nome,
                      descricao: quadro.descricao,
                    })
                  }
                >
                  {quadro.nome}
                </button>
              ) : (
                quadro.nome
              )}
            </h2>
            <span className="save-state" role="status">
              {busy ? "Salvando…" : msg}
            </span>
            <AcaoIcone
              nome="Arquivados"
              disabled={busy}
              aria-expanded={arquivo}
              onClick={() => setArquivo((v) => !v)}
            >
              <Archive size={18} />
            </AcaoIcone>
          </div>
          {arquivo && (
            <section className="archives-panel">
              <h3>Arquivados</h3>
              {!quadro.listas.some((l) => l.arquivada) &&
                !quadro.cards.some((c) => c.arquivado) && (
                  <p>Nenhum item arquivado.</p>
                )}
              <ul>
                {quadro.listas
                  .filter((l) => l.arquivada)
                  .map((l) => (
                    <li key={l.id}>
                      <span>
                        <IconeLista nome={l.icone} />
                        {l.nome}
                      </span>
                      {quadro.podeEditar && (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void mutar("/listas/" + l.id + "/arquivo", {
                              arquivado: false,
                            })
                          }
                        >
                          Restaurar lista
                        </button>
                      )}
                    </li>
                  ))}
                {quadro.cards
                  .filter((c) => c.arquivado)
                  .map((c) => (
                    <li key={c.id}>
                      <button onClick={() => abrirCard(c.id)}>
                        {c.titulo}
                      </button>
                      {quadro.podeEditar && (
                        <button
                          disabled={
                            busy ||
                            quadro.listas.some(
                              (l) => l.id === c.listaId && l.arquivada,
                            )
                          }
                          title={
                            quadro.listas.some(
                              (l) => l.id === c.listaId && l.arquivada,
                            )
                              ? "Restaure a lista primeiro"
                              : undefined
                          }
                          onClick={() =>
                            void mutar("/cards/" + c.id + "/arquivo", {
                              arquivado: false,
                            })
                          }
                        >
                          Restaurar card
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            </section>
          )}
          <label className="search-field board-search">
            Buscar neste quadro
            <div className="search-input">
              <Search size={18} />
              <input
                type="search"
                value={busca}
                maxLength={200}
                placeholder="Título ou número do chamado"
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
          </label>
          {busca.trim() && (
            <p className="compact-empty" role="status">
              Limpe a pesquisa para mover ou reordenar cards.
            </p>
          )}
          <QuadroKanban
            quadro={{
              ...quadro,
              cards: quadro.cards.filter(
                (c) =>
                  !busca.trim() ||
                  c.titulo
                    .toLocaleLowerCase()
                    .includes(busca.trim().toLocaleLowerCase()) ||
                  String(c.numeroChamado ?? "").includes(
                    busca.trim().replace(/^#/, ""),
                  ),
              ),
            }}
            filtrando={!!busca.trim()}
            mutar={mutar}
            busy={busy}
            abrir={abrirCard}
            novoLista={() => setEdicao({ tipo: "listaNova" })}
            novoCard={(id) => setEdicao({ tipo: "cardNovo", id })}
            editarLista={(l) =>
              setEdicao({
                tipo: "listaEditar",
                id: l.id,
                nome: l.nome,
                icone: l.icone,
              })
            }
            arquivarLista={(l) =>
              setEdicao({ tipo: "arquivoLista", id: l.id, nome: l.nome })
            }
          />
        </>
      ) : (
        !erro && <p>Quadro indisponível.</p>
      )}
      {edicao && (
        <EditarEstrutura
          edicao={edicao}
          quadroId={quadro?.id}
          busy={busy}
          fechar={() => setEdicao(null)}
          salvar={salvar}
        />
      )}
      {card && quadro && (
        <Suspense fallback={<p role="status">Abrindo card…</p>}>
          <CardModal
            key={card.id}
            filtrando={!!busca.trim()}
            card={card}
            quadro={quadro}
            busy={busy}
            erroGlobal={erro}
            mutar={mutar}
            fechar={fecharCard}
            atualizar={async () => {
              try {
                await atualizar();
              } catch (e) {
                setErro((e as Error).message);
              }
            }}
          />
        </Suspense>
      )}
    </section>
  );
}
