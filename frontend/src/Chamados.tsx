import { useEffect, useRef, useState } from "react";

type Chamado = {
  id: string;
  numero: number;
  titulo: string;
  descricao: string;
  status: number;
  prioridade: number;
  criadoEm: string;
  area: string;
  responsavel: string | null;
};
type Lista = {
  itens: Chamado[];
  total: number;
  pagina: number;
  tamanhoPagina: number;
};
type Opcoes = {
  areas: { id: string; nome: string }[];
  responsaveis: { id: string; nome: string; areaTrabalhoId: string }[];
};
const status = ["", "Aberto", "Em andamento", "Resolvido", "Cancelado"];
const prioridades = ["", "Baixa", "Normal", "Alta", "Urgente"];

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new Error(
      "Não foi possível conectar à API. Verifique a conexão. Se estava criando um chamado, consulte a lista antes de reenviar.",
    );
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const fields = body?.errors
      ? Object.values(body.errors).flat().join(" ")
      : "";
    throw new Error(
      fields ||
        body?.detail ||
        body?.title ||
        (response.status === 403
          ? "Você não tem permissão para esta operação."
          : "Não foi possível concluir a operação. Tente novamente."),
    );
  }
  if (!body)
    throw new Error(
      "Resposta inválida da API. Verifique se o backend está atualizado.",
    );
  return body as T;
}

export function Chamados() {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState({ busca: "", pagina: 1 });
  const [lista, setLista] = useState<Lista | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [message, setMessage] = useState("");
  const [novo, setNovo] = useState(false);
  const newButton = useRef<HTMLButtonElement>(null);
  const busy = loading || busca.trim() !== filtro.busca;

  useEffect(() => {
    const timer = window.setTimeout(
      () => setFiltro({ busca: busca.trim(), pagina: 1 }),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [busca]);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    void request<Lista>(
      `/api/chamados?busca=${encodeURIComponent(filtro.busca)}&pagina=${filtro.pagina}`,
      { signal: controller.signal },
    )
      .then((result) => {
        if (active) setLista(result);
      })
      .catch((error) => {
        if (active) {
          setError(error.message);
          setLista(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [filtro, refresh]);

  const fechar = () => {
    setNovo(false);
    window.requestAnimationFrame(() => newButton.current?.focus());
  };
  return (
    <section aria-label="Lista de chamados" className="tickets">
      <div className="tickets-toolbar">
        <div className="search-field">
          <label htmlFor="busca-chamados">Buscar chamados</label>
          <div className="search-input">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              id="busca-chamados"
              type="search"
              placeholder="Número, título, descrição, área ou responsável"
              maxLength={200}
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
            />
          </div>
        </div>
        <button
          ref={newButton}
          className="primary-button"
          onClick={() => {
            setMessage("");
            setNovo(true);
          }}
        >
          <span aria-hidden="true">＋</span> Novo chamado
        </button>
      </div>
      {message && (
        <p className="success-message" role="status">
          {message}
        </p>
      )}
      <div className="tickets-summary" aria-live="polite">
        {busy
          ? "Carregando chamados…"
          : error
            ? "Consulta indisponível"
            : `${lista?.total ?? 0} chamado(s)${filtro.busca ? " encontrado(s)" : " no total"}`}
      </div>
      {error ? (
        <div className="list-state" role="alert">
          <h2>Não foi possível carregar os chamados</h2>
          <p>{error}</p>
          <button onClick={() => setRefresh((value) => value + 1)}>
            Tentar novamente
          </button>
        </div>
      ) : busy ? (
        <div className="list-state" role="status">
          Buscando os chamados…
        </div>
      ) : lista?.itens.length ? (
        <>
          <div className="ticket-list">
            {lista.itens.map((chamado) => (
              <article className="ticket-card" key={chamado.id}>
                <div className="ticket-heading">
                  <span className="ticket-number">#{chamado.numero}</span>
                  <span className={`ticket-status status-${chamado.status}`}>
                    {status[chamado.status]}
                  </span>
                </div>
                <h2>{chamado.titulo}</h2>
                <p className="ticket-description">{chamado.descricao}</p>
                <dl>
                  <div>
                    <dt>Área</dt>
                    <dd>{chamado.area}</dd>
                  </div>
                  <div>
                    <dt>Responsável</dt>
                    <dd>{chamado.responsavel || "Não atribuído"}</dd>
                  </div>
                  <div>
                    <dt>Prioridade</dt>
                    <dd>{prioridades[chamado.prioridade]}</dd>
                  </div>
                  <div>
                    <dt>Criado em</dt>
                    <dd>
                      <time dateTime={chamado.criadoEm}>
                        {new Date(chamado.criadoEm).toLocaleString("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </time>
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
          <nav className="pagination" aria-label="Páginas de chamados">
            <button
              disabled={filtro.pagina === 1}
              onClick={() =>
                setFiltro((value) => ({ ...value, pagina: value.pagina - 1 }))
              }
            >
              Anterior
            </button>
            <span>
              Página {lista.pagina} de{" "}
              {Math.max(1, Math.ceil(lista.total / lista.tamanhoPagina))}
            </span>
            <button
              disabled={filtro.pagina * lista.tamanhoPagina >= lista.total}
              onClick={() =>
                setFiltro((value) => ({ ...value, pagina: value.pagina + 1 }))
              }
            >
              Próxima
            </button>
          </nav>
        </>
      ) : (
        <div className="list-state">
          <h2>
            {filtro.busca
              ? "Nenhum chamado encontrado"
              : "Nenhum chamado cadastrado"}
          </h2>
          <p>
            {filtro.busca
              ? "Tente outro termo ou limpe a busca para ver todos os chamados."
              : "Os chamados das suas áreas aparecerão aqui. Use Novo chamado para registrar o primeiro."}
          </p>
          {filtro.busca && (
            <button onClick={() => setBusca("")}>Limpar busca</button>
          )}
        </div>
      )}
      {novo && (
        <NovoChamado
          onClose={fechar}
          onCreated={(numero) => {
            fechar();
            setBusca("");
            setFiltro({ busca: "", pagina: 1 });
            setRefresh((value) => value + 1);
            setMessage(`Chamado #${numero} criado com sucesso.`);
          }}
        />
      )}
    </section>
  );
}

function NovoChamado({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (numero: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opcoes, setOpcoes] = useState<Opcoes | null>(null);
  const [area, setArea] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    dialog.current?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setError("");
    setOpcoes(null);
    void request<Opcoes>("/api/chamados/opcoes", { signal: controller.signal })
      .then((result) => {
        if (active) {
          setOpcoes(result);
          setArea(result.areas[0]?.id ?? "");
        }
      })
      .catch((error) => {
        if (active) setError(error.message);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [retry]);
  return (
    <dialog
      ref={dialog}
      className="ticket-dialog"
      aria-labelledby="novo-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!sending) onClose();
      }}
    >
      <div className="dialog-heading">
        <h2 id="novo-title">Novo chamado</h2>
        <button
          type="button"
          aria-label="Fechar formulário"
          disabled={sending}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (sending) return;
          const form = new FormData(event.currentTarget);
          setSending(true);
          setError("");
          try {
            const result = await request<{ numero: number }>("/api/chamados", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                titulo: form.get("titulo"),
                descricao: form.get("descricao"),
                areaTrabalhoId: area,
                prioridade: Number(form.get("prioridade")),
                responsavelId: responsavel || null,
              }),
            });
            onCreated(result.numero);
          } catch (error) {
            setError(
              error instanceof Error
                ? error.message
                : "Não foi possível salvar o chamado.",
            );
          } finally {
            setSending(false);
          }
        }}
      >
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {!opcoes ? (
          <div role="status">
            {error ? (
              <button
                type="button"
                onClick={() => setRetry((value) => value + 1)}
              >
                Tentar novamente
              </button>
            ) : (
              "Carregando áreas e responsáveis…"
            )}
          </div>
        ) : !opcoes.areas.length ? (
          <p>
            Você não tem uma área com permissão para criar chamados. Solicite
            acesso ao administrador.
          </p>
        ) : (
          <>
            <fieldset disabled={sending}>
              <label htmlFor="titulo">Título</label>
              <input
                id="titulo"
                name="titulo"
                required
                maxLength={200}
                autoFocus
              />
              <label htmlFor="descricao">Descrição</label>
              <textarea
                id="descricao"
                name="descricao"
                required
                maxLength={10000}
                rows={5}
              />
              <div className="form-columns">
                <div>
                  <label htmlFor="area">Área de trabalho</label>
                  <select
                    id="area"
                    required
                    value={area}
                    onChange={(event) => {
                      setArea(event.target.value);
                      setResponsavel("");
                    }}
                  >
                    {opcoes.areas.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="prioridade">Prioridade</label>
                  <select id="prioridade" name="prioridade" defaultValue="2">
                    {prioridades.slice(1).map((nome, index) => (
                      <option key={nome} value={index + 1}>
                        {nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label htmlFor="responsavel">Responsável (opcional)</label>
              <select
                id="responsavel"
                value={responsavel}
                onChange={(event) => setResponsavel(event.target.value)}
              >
                <option value="">Não atribuído</option>
                {opcoes.responsaveis
                  .filter((item) => item.areaTrabalhoId === area)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nome}
                    </option>
                  ))}
              </select>
            </fieldset>
            <p className="form-note">
              O número é gerado ao salvar. Status inicial: Aberto. Envio de
              fotos e vídeos ainda não disponível.
            </p>
          </>
        )}
        <div className="dialog-actions">
          <button type="button" disabled={sending} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={sending || !opcoes?.areas.length}
          >
            {sending ? "Salvando…" : "Criar chamado"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
