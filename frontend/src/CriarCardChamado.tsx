import { useEffect, useRef, useState } from "react";
import { Columns3, Plus } from "lucide-react";
import { request } from "./api";
import { Modal } from "./kanban/Modal";
import "./kanban/kanban.css";
type Chamado = {
  id: string;
  numero: number;
  titulo: string;
  areaTrabalhoId?: string;
};
type Destinos = {
  areas: { id: string; nome: string }[];
  quadros: { id: string; nome: string; areaTrabalhoId: string }[];
  listas: { id: string; nome: string; quadroId: string }[];
};
export function CriarCardChamado({ chamado }: { chamado?: Chamado }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>
        <Columns3 size={16} /> Criar card
      </button>
      {open && <Destino chamado={chamado} fechar={() => setOpen(false)} />}
    </>
  );
}
function Destino({
  chamado,
  fechar,
}: {
  chamado?: Chamado;
  fechar: () => void;
}) {
  const [d, setD] = useState<Destinos>(),
    [area, setArea] = useState(chamado?.areaTrabalhoId || ""),
    [quadro, setQuadro] = useState(""),
    [lista, setLista] = useState(""),
    [busca, setBusca] = useState(""),
    [chamados, setChamados] = useState<Chamado[]>(chamado ? [chamado] : []),
    [selecionado, setSelecionado] = useState(chamado?.id || ""),
    [erro, setErro] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [resultado, setResultado] = useState<{
      id: string;
      existente?: boolean;
      arquivado?: boolean;
    }>(),
    [retry, setRetry] = useState(0);
  const trava = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setErro("");
    request<Destinos>("/api/quadros/destinos", { signal: c.signal })
      .then(setD)
      .catch((e) => {
        if (!c.signal.aborted) setErro(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [retry]);
  useEffect(() => {
    if (chamado) return;
    const c = new AbortController();
    const t = setTimeout(() => {
      request<{ itens: Chamado[] }>(
        `/api/chamados?busca=${encodeURIComponent(busca)}&pagina=1`,
        { signal: c.signal },
      )
        .then((r) => setChamados(r.itens))
        .catch((e) => {
          if (!c.signal.aborted) setErro(e.message);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [busca, chamado]);
  return (
    <Modal titulo="Criar card do chamado" fechar={fechar} busy={busy}>
      <form
        className="compact-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (trava.current) return;
          trava.current = true;
          setBusy(true);
          setErro("");
          try {
            const r = await request<{
              id: string;
              existente?: boolean;
              arquivado?: boolean;
            }>("/api/quadros/vincular-chamado", {
              method: "POST",
              body: JSON.stringify({
                chamadoId: selecionado,
                areaTrabalhoId: area,
                quadroId: quadro,
                listaId: lista,
              }),
            });
            setResultado(r);
          } catch (e) {
            setErro((e as Error).message);
          } finally {
            setBusy(false);
            trava.current = false;
          }
        }}
      >
        {loading && <p role="status">Carregando destinos…</p>}
        {erro && (
          <p role="alert">
            {erro}
            {!d && (
              <button type="button" onClick={() => setRetry((v) => v + 1)}>
                Tentar novamente
              </button>
            )}
          </p>
        )}
        {resultado ? (
          <>
            <p role="status">
              {resultado.existente
                ? resultado.arquivado
                  ? "Este chamado já possui um card arquivado neste quadro."
                  : "Este chamado já possui um card neste quadro."
                : "Card criado."}
            </p>
            <a
              className="primary-button"
              href={`/?quadro=${quadro}&card=${resultado.id}#trabalho`}
            >
              Abrir card no quadro
            </a>
            <button type="button" onClick={fechar}>
              Fechar
            </button>
          </>
        ) : (
          <>
            {!chamado && (
              <label>
                Buscar chamado
                <input
                  type="search"
                  maxLength={200}
                  value={busca}
                  onChange={(e) => {
                    setBusca(e.target.value);
                    setSelecionado("");
                  }}
                />
              </label>
            )}
            <label>
              Chamado
              <select
                required
                disabled={!!chamado || busy}
                value={selecionado}
                onChange={(e) => setSelecionado(e.target.value)}
              >
                <option value="">Selecione</option>
                {chamados.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.numero} · {c.titulo}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Área de trabalho
              <select
                required
                disabled={busy}
                value={area}
                onChange={(e) => {
                  setArea(e.target.value);
                  setQuadro("");
                  setLista("");
                }}
              >
                <option value="">Selecione</option>
                {d?.areas
                  .filter(
                    (a) =>
                      !chamado?.areaTrabalhoId ||
                      a.id === chamado.areaTrabalhoId,
                  )
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Quadro
              <select
                required
                disabled={!area || busy}
                value={quadro}
                onChange={(e) => {
                  setQuadro(e.target.value);
                  setLista("");
                }}
              >
                <option value="">Selecione</option>
                {d?.quadros
                  .filter((q) => q.areaTrabalhoId === area)
                  .map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.nome}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Lista de destino
              <select
                required
                disabled={!quadro || busy}
                value={lista}
                onChange={(e) => setLista(e.target.value)}
              >
                <option value="">Selecione</option>
                {d?.listas
                  .filter((l) => l.quadroId === quadro)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.nome}
                    </option>
                  ))}
              </select>
            </label>
            {d && !d.quadros.length && (
              <p className="compact-empty">
                Nenhum quadro disponível para criação.
              </p>
            )}
            <div className="form-actions">
              <button type="button" disabled={busy} onClick={fechar}>
                Cancelar
              </button>
              <button
                className="primary-button"
                disabled={busy || !lista || !selecionado}
              >
                <Plus size={16} />
                {busy ? "Criando…" : "Criar card"}
              </button>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
