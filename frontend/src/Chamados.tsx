import { CriarCardChamado } from "./CriarCardChamado";
import { useEffect, useRef, useState } from "react";
import { request } from "./api";
import { DetalhesChamado } from "./DetalhesChamado";
import { SeletorAnexos, enviarPendentes, type EnvioAnexo } from "./Anexos";

type Chamado = {
  id: string;
  numero: number;
  titulo: string;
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
const prioridades = ["", "Baixa", "Normal", "Alta", "Urgente"];

export function Chamados() {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState({ busca: "", pagina: 1 });
  const [lista, setLista] = useState<Lista | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [message, setMessage] = useState("");
  const [novo, setNovo] = useState(false);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const busy = loading || busca.trim() !== filtro.busca;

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
  }, [filtro.busca, filtro.pagina, refresh]);

  const pesquisar = (value: string) => {
    setBusca(value);
    setFiltro({ busca: value.trim(), pagina: 1 });
  };
  const fechar = () => {
    setNovo(false);
    window.requestAnimationFrame(() => newButton.current?.focus());
  };
  if (selecionado)
    return (
      <DetalhesChamado
        id={selecionado}
        onVoltar={() => {
          setSelecionado(null);
          window.requestAnimationFrame(() =>
            document.getElementById(`chamado-${selecionado}`)?.focus(),
          );
        }}
      />
    );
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
              onChange={(event) => pesquisar(event.target.value)}
            />
          </div>
        </div>
        <div className="toolbar-actions">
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
          <CriarCardChamado />
        </div>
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
              <button
                className="ticket-row"
                key={chamado.id}
                id={`chamado-${chamado.id}`}
                onClick={() => {
                  setSelecionado(chamado.id);
                }}
              >
                <span className="ticket-number">#{chamado.numero}</span>
                <span className="ticket-row-title">{chamado.titulo}</span>
              </button>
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
            <button onClick={() => pesquisar("")}>Limpar busca</button>
          )}
        </div>
      )}
      {novo && (
        <NovoChamado
          onClose={fechar}
          onCreated={(numero, aviso) => {
            fechar();
            setBusca("");
            setFiltro({ busca: "", pagina: 1 });
            setRefresh((value) => value + 1);
            setMessage(aviso ?? `Chamado #${numero} criado com sucesso.`);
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
  onCreated: (numero: number, aviso?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opcoes, setOpcoes] = useState<Opcoes | null>(null);
  const [area, setArea] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [retry, setRetry] = useState(0);
  const [envios, setEnvios] = useState<EnvioAnexo[]>([]);
  const [salvo, setSalvo] = useState<{ id: string; numero: number } | null>(
    null,
  );
  const concluir = () => {
    if (!salvo) {
      onClose();
      return;
    }
    const pendentes = envios.filter((e) => e.status !== "concluido").length;
    onCreated(
      salvo.numero,
      pendentes
        ? `Chamado #${salvo.numero} salvo. ${pendentes} anexo(s) não foram enviados; você pode enviá-los nos detalhes do chamado.`
        : undefined,
    );
  };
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
        if (!sending) concluir();
      }}
    >
      <div className="dialog-heading">
        <h2 id="novo-title">Novo chamado</h2>
        <button
          type="button"
          aria-label="Fechar formulário"
          disabled={sending}
          onClick={concluir}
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
            let result = salvo;
            if (!result) {
              result = await request<{ id: string; numero: number }>(
                "/api/chamados",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    titulo: form.get("titulo"),
                    descricao: form.get("descricao"),
                    areaTrabalhoId: area,
                    prioridade: Number(form.get("prioridade")),
                    responsavelId: responsavel || null,
                  }),
                },
              );
              setSalvo(result);
            }
            const failures = await enviarPendentes(
              result.id,
              envios,
              (update) =>
                setEnvios((previous) =>
                  previous.map((e) =>
                    e.id === update.id ? { ...e, ...update } : e,
                  ),
                ),
            );
            if (failures > 0) {
              setError(
                `Chamado #${result.numero} já está salvo. ${failures} anexo(s) falharam. Reenvie os anexos ou conclua para tentar depois nos detalhes do chamado.`,
              );
            } else onCreated(result.numero);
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
            {salvo && (
              <p role="status" className="success-message">
                Chamado #{salvo.numero} já salvo. Falta concluir o envio dos
                anexos.
              </p>
            )}
            <fieldset disabled={sending || salvo !== null}>
              <label htmlFor="titulo">
                Título
                <input
                  id="titulo"
                  name="titulo"
                  required
                  maxLength={200}
                  autoFocus
                />
              </label>
              <label htmlFor="descricao">
                Descrição
                <textarea
                  id="descricao"
                  name="descricao"
                  required
                  maxLength={10000}
                  rows={5}
                />
              </label>
              <div className="form-columns">
                <div>
                  <label htmlFor="area">
                    Área de trabalho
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
                  </label>
                </div>
                <div>
                  <label htmlFor="prioridade">
                    Prioridade
                    <select id="prioridade" name="prioridade" defaultValue="2">
                      {prioridades.slice(1).map((nome, index) => (
                        <option key={nome} value={index + 1}>
                          {nome}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
              <label htmlFor="responsavel">
                Responsável (opcional)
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
              </label>
            </fieldset>
            <SeletorAnexos
              envios={envios}
              onChange={setEnvios}
              disabled={sending}
            />
            <p className="form-note">
              O número é gerado ao salvar. Status inicial: Aberto. Anexos são
              enviados após a criação; falhas podem ser reenviadas sem duplicar
              o chamado.
            </p>
          </>
        )}
        <div className="dialog-actions">
          <button type="button" disabled={sending} onClick={concluir}>
            {salvo ? "Concluir" : "Cancelar"}
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={sending || !opcoes?.areas.length}
          >
            {sending
              ? "Salvando e enviando…"
              : salvo
                ? "Reenviar anexos"
                : "Criar chamado"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
