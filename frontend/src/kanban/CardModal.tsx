import { Archive, ArchiveRestore } from "lucide-react";
import { Avatar } from "../Avatar";
import { useEffect, useState } from "react";
import { request } from "../api";
import { AnexosChamado, type Anexo } from "../Anexos";
import { EditorTexto } from "./EditorTexto";
import { Modal, useSaida } from "./Modal";
import {
  type Card,
  type Quadro,
  type Mutar,
  type Checklist,
  type Item,
  baseAnexos,
  meta,
  dia,
} from "./types";

type Detalhes = {
  titulo: string;
  cardVersao: string;
  descricaoHtml: string;
  chamadoVersao: string | null;
  comentarios: { id: string; texto: string; autor: string; criadoEm: string }[];
  historico: {
    id: string;
    detalhes: string;
    usuario: string;
    criadoEm: string;
  }[];
  historicoChamado:
    | { id: string; detalhes: string; usuario: string; criadoEm: string }[]
    | null;
};
const data = (v: string) => new Date(v).toLocaleString("pt-BR");
export function CardModal({
  card,
  quadro,
  busy,
  erroGlobal,
  mutar,
  fechar,
  atualizar,
  filtrando = false,
}: {
  filtrando?: boolean;
  card: Card;
  quadro: Quadro;
  busy: boolean;
  erroGlobal: string;
  mutar: Mutar;
  fechar: () => void;
  atualizar: () => Promise<void>;
}) {
  const [chamadoVersao, setChamadoVersao] = useState<string | null>(null);
  const [cardVersao] = useState(card.cardVersao);
  const [detalhes, setDetalhes] = useState<Detalhes | null>(null),
    [erro, setErro] = useState(""),
    [retry, setRetry] = useState(0),
    [titulo, setTitulo] = useState(card.titulo),
    [html, setHtml] = useState(""),
    [responsaveis, setResponsaveis] = useState(
      card.responsaveis.map((r) => r.id),
    ),
    [inicio, setInicio] = useState(card.inicio || ""),
    [prazo, setPrazo] = useState(card.prazo || ""),
    [concluida, setConcluida] = useState(card.metaConcluida),
    [capa, setCapa] = useState(card.capaAnexoId || ""),
    [sujo, setSujo] = useState(false),
    [envio, setEnvio] = useState(false),
    [anexos, setAnexos] = useState<Anexo[]>([]),
    [anexoVersao, setAnexoVersao] = useState(0),
    [lista, setLista] = useState(card.listaId),
    [posicao, setPosicao] = useState(card.posicao + 1),
    [comentario, setComentario] = useState(""),
    [novoCheck, setNovoCheck] = useState("");
  const saida = useSaida(sujo, fechar),
    editavel = quadro.podeEditar && !card.arquivado,
    disabled = busy || envio;
  useEffect(() => {
    const c = new AbortController();
    setErro("");
    request<Detalhes>(`/api/quadros/${quadro.id}/cards/${card.id}`, {
      signal: c.signal,
    })
      .then((d) => {
        if (c.signal.aborted) return;
        setDetalhes(d);
        if (!detalhes) {
          setHtml(d.descricaoHtml);
          setTitulo(d.titulo);
          setChamadoVersao(d.chamadoVersao);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setErro(e.message);
      });
    return () => c.abort();
  }, [quadro.id, card.id, retry]);
  useEffect(() => {
    const c = new AbortController();
    request<Anexo[]>(baseAnexos(card), { signal: c.signal })
      .then((items) => {
        setAnexos(items);
        setCapa((atual) =>
          atual && !items.some((a) => a.id === atual) ? "" : atual,
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setErro(e.message);
      });
    return () => c.abort();
  }, [card.id, anexoVersao]);
  async function acao(path: string, body: object = {}, method = "POST") {
    const ok = await mutar(`/cards/${card.id}${path}`, body, method);
    if (ok) setRetry((r) => r + 1);
    return ok;
  }
  const pessoas = [
    ...quadro.usuarios,
    ...card.responsaveis.filter(
      (r) => !quadro.usuarios.some((u) => u.id === r.id),
    ),
  ];
  return (
    <Modal titulo={card.titulo} fechar={saida.pedir} busy={disabled}>
      {saida.aviso}
      {(erro || erroGlobal) && (
        <p className="form-error modal-error" role="alert">
          {erro || erroGlobal}
        </p>
      )}
      {!detalhes ? (
        <div className="kanban-form">
          {erro ? (
            <button onClick={() => setRetry((v) => v + 1)}>
              Tentar novamente
            </button>
          ) : (
            <p role="status">Carregando card…</p>
          )}
        </div>
      ) : (
        <div className="card-modal-body">
          {card.numeroChamado && (
            <p className="card-source">Chamado #{card.numeroChamado}</p>
          )}
          {card.arquivado && (
            <p className="archive-notice">
              Card arquivado. Restaure para editar.
            </p>
          )}
          <form
            className="kanban-form"
            onChange={() => setSujo(true)}
            onSubmit={async (e) => {
              e.preventDefault();
              setErro("");
              const ok = await acao(
                "",
                {
                  titulo,
                  descricaoHtml: html,
                  responsaveis,
                  inicio: inicio || null,
                  prazo: prazo || null,
                  metaConcluida: concluida,
                  capaAnexoId: capa || null,
                  chamadoVersao,
                  cardVersao,
                },
                "PUT",
              );
              if (ok) {
                setSujo(false);
                fechar();
              }
            }}
          >
            <fieldset disabled={disabled || !editavel}>
              <label>
                Título
                <input
                  required
                  maxLength={200}
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                />
              </label>
              <label id="card-descricao-label">Descrição</label>
              {editavel ? (
                <EditorTexto
                  valor={html}
                  onChange={(value) => {
                    setHtml(value);
                    setSujo(true);
                  }}
                  disabled={disabled}
                />
              ) : (
                <div
                  className="rich-readonly"
                  dangerouslySetInnerHTML={{ __html: detalhes.descricaoHtml }}
                />
              )}
              <fieldset className="card-assignees">
                <legend>Responsáveis</legend>
                {pessoas.length ? (
                  pessoas.map((p) => (
                    <label className="check-field" key={p.id}>
                      <input
                        type="checkbox"
                        checked={responsaveis.includes(p.id)}
                        disabled={
                          !quadro.usuarios.some((u) => u.id === p.id) &&
                          !responsaveis.includes(p.id)
                        }
                        onChange={(e) =>
                          setResponsaveis((prev) =>
                            e.target.checked
                              ? [...prev, p.id]
                              : prev.filter((id) => id !== p.id),
                          )
                        }
                      />
                      <span aria-hidden="true">
                        <Avatar pessoa={p} tamanho={24} interativo={false} />
                      </span>
                      {p.nome}
                      {p.ativo === false ? " (inativo)" : ""}
                    </label>
                  ))
                ) : (
                  <p>Nenhum usuário ativo disponível.</p>
                )}
              </fieldset>
              <div className="form-columns">
                <label>
                  Data de início
                  <input
                    type="date"
                    value={inicio}
                    onChange={(e) => setInicio(e.target.value)}
                  />
                </label>
                <label>
                  Prazo da meta
                  <input
                    type="date"
                    min={inicio || undefined}
                    value={prazo}
                    onChange={(e) => setPrazo(e.target.value)}
                  />
                </label>
              </div>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={concluida}
                  onChange={(e) => setConcluida(e.target.checked)}
                />
                Meta concluída
              </label>
              <p
                className={`goal goal-${meta({ prazo: prazo || null, metaConcluida: concluida }).classe}`}
              >
                {meta({ prazo: prazo || null, metaConcluida: concluida }).texto}
                {prazo ? ` · ${dia(prazo)}` : ""}
              </p>
              <label>
                Capa do card
                <select
                  aria-label="Capa do card"
                  value={capa}
                  onChange={(e) => setCapa(e.target.value)}
                >
                  <option value="">Sem capa</option>
                  {anexos
                    .filter((a) => a.tipo === 1)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nomeOriginal}
                      </option>
                    ))}
                </select>
              </label>
            </fieldset>
            {editavel && (
              <div className="dialog-actions">
                <span className="form-note">
                  {sujo ? "Alterações não salvas" : ""}
                </span>
                <button className="primary-button" disabled={disabled}>
                  Salvar card
                </button>
              </div>
            )}
          </form>
          <section className="modal-section" aria-label="Checklists">
            <h3>Checklists</h3>
            {card.checklists.length ? (
              card.checklists.map((ch) => (
                <ChecklistEditor
                  key={ch.id}
                  checklist={ch}
                  disabled={disabled || !editavel}
                  executar={(path, data, method) =>
                    acao("/checklists/" + ch.id + path, data, method)
                  }
                />
              ))
            ) : (
              <p>Nenhum checklist criado.</p>
            )}
            {editavel && (
              <form
                className="inline-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await acao("/checklists", { texto: novoCheck }))
                    setNovoCheck("");
                }}
              >
                <label>
                  Novo checklist
                  <input
                    required
                    maxLength={150}
                    value={novoCheck}
                    onChange={(e) => setNovoCheck(e.target.value)}
                  />
                </label>
                <button disabled={disabled}>Adicionar checklist</button>
              </form>
            )}
          </section>
          <section className="modal-section">
            <AnexosChamado
              chamadoId={card.id}
              total={card.totalAnexos}
              podeAnexar={editavel}
              inicialmenteAberto
              baseUrl={baseAnexos(card)}
              onAlterado={() => {
                setAnexoVersao((v) => v + 1);
                void atualizar();
              }}
              onOcupado={setEnvio}
            />
          </section>
          <section className="modal-section">
            <h3>Comentários</h3>
            {detalhes.comentarios.length ? (
              <ul className="ticket-events">
                {detalhes.comentarios.map((c) => (
                  <li key={c.id}>
                    <strong>{c.autor}</strong> ·{" "}
                    <time dateTime={c.criadoEm}>{data(c.criadoEm)}</time>
                    <p className="ticket-full-text">{c.texto}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nenhum comentário.</p>
            )}
            {editavel && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await acao("/comentarios", { texto: comentario }))
                    setComentario("");
                }}
              >
                <label>
                  Novo comentário
                  <textarea
                    required
                    maxLength={5000}
                    rows={3}
                    value={comentario}
                    onChange={(e) => setComentario(e.target.value)}
                  />
                </label>
                <button disabled={disabled}>Comentar</button>
              </form>
            )}
          </section>
          {editavel && !filtrando && (
            <section className="modal-section">
              <h3>Mover card</h3>
              <form
                className="inline-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (sujo) {
                    setErro(
                      "Salve ou descarte o rascunho antes de mover o card.",
                    );
                    return;
                  }
                  if (
                    await acao("/mover", {
                      listaId: lista,
                      posicao: posicao - 1,
                    })
                  )
                    fechar();
                }}
              >
                <label>
                  Lista de destino
                  <select
                    aria-label="Lista de destino"
                    value={lista}
                    onChange={(e) => {
                      setLista(e.target.value);
                      setPosicao(1);
                    }}
                  >
                    {quadro.listas
                      .filter((l) => !l.arquivada)
                      .sort((a, b) => a.posicao - b.posicao)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.nome}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Posição
                  <input
                    type="number"
                    min={1}
                    max={
                      quadro.cards.filter(
                        (c) =>
                          c.listaId === lista &&
                          !c.arquivado &&
                          c.id !== card.id,
                      ).length + 1
                    }
                    required
                    value={posicao}
                    onChange={(e) => setPosicao(Number(e.target.value))}
                  />
                </label>
                <button disabled={disabled}>Mover card</button>
              </form>
            </section>
          )}
          <details className="modal-section">
            <summary>Histórico do card</summary>
            <ul className="ticket-events">
              {detalhes.historico.map((h) => (
                <li key={h.id}>
                  <strong>{h.usuario}</strong> · {data(h.criadoEm)}
                  <p>{h.detalhes}</p>
                </li>
              ))}
            </ul>
            {detalhes.historicoChamado && (
              <>
                <h4>Histórico do chamado</h4>
                <ul className="ticket-events">
                  {detalhes.historicoChamado.map((h) => (
                    <li key={h.id}>
                      <strong>{h.usuario}</strong> · {data(h.criadoEm)}
                      <p>{h.detalhes}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </details>
          {quadro.podeEditar && (
            <button
              className="icon-action archive-card"
              title={card.arquivado ? "Restaurar card" : "Arquivar card"}
              aria-label={card.arquivado ? "Restaurar card" : "Arquivar card"}
              disabled={disabled}
              onClick={async () => {
                if (sujo) {
                  setErro(
                    "Salve ou descarte as alterações antes de arquivar/restaurar.",
                  );
                  return;
                }
                if (await acao("/arquivo", { arquivado: !card.arquivado }))
                  fechar();
              }}
            >
              {card.arquivado ? (
                <ArchiveRestore size={18} />
              ) : (
                <Archive size={18} />
              )}
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
function ChecklistEditor({
  checklist,
  disabled,
  executar,
}: {
  checklist: Checklist;
  disabled: boolean;
  executar: (path: string, body?: object, method?: string) => Promise<boolean>;
}) {
  const [titulo, setTitulo] = useState(checklist.titulo),
    [novo, setNovo] = useState(""),
    [remover, setRemover] = useState(false);
  const done = checklist.itens.filter((i) => i.concluido).length;
  const mover = (item: Item, dir: number) => {
    const ids = checklist.itens.map((i) => i.id),
      idx = ids.indexOf(item.id);
    [ids[idx], ids[idx + dir]] = [ids[idx + dir], ids[idx]];
    void executar("/ordem", { ids });
  };
  return (
    <div className="checklist">
      <form
        className="inline-form"
        onSubmit={async (e) => {
          e.preventDefault();
          await executar("", { texto: titulo }, "PUT");
        }}
      >
        <label>
          Título do checklist
          <input
            required
            maxLength={150}
            value={titulo}
            disabled={disabled}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </label>
        <button disabled={disabled}>Renomear checklist</button>
      </form>
      <p>
        {done}/{checklist.itens.length} concluídos
      </p>
      <progress
        max={checklist.itens.length || 1}
        value={done}
        aria-label={`Progresso ${checklist.titulo}`}
      />
      <ul>
        {checklist.itens.map((i, idx) => (
          <ItemEditor
            key={i.id}
            item={i}
            disabled={disabled}
            primeiro={idx === 0}
            ultimo={idx === checklist.itens.length - 1}
            mover={(d) => mover(i, d)}
            salvar={(texto, concluido) =>
              executar("/itens/" + i.id, { texto, concluido }, "PUT")
            }
            excluir={() => executar("/itens/" + i.id, {}, "DELETE")}
          />
        ))}
      </ul>
      <form
        className="inline-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await executar("/itens", { texto: novo, concluido: false }))
            setNovo("");
        }}
      >
        <label>
          Novo item
          <input
            required
            maxLength={1000}
            disabled={disabled}
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
          />
        </label>
        <button disabled={disabled}>Adicionar item</button>
      </form>
      {!disabled &&
        (remover ? (
          <div>
            <p>Remover checklist e todos os itens?</p>
            <button onClick={() => void executar("", {}, "DELETE")}>
              Confirmar exclusão
            </button>
            <button onClick={() => setRemover(false)}>Cancelar exclusão</button>
          </div>
        ) : (
          <button onClick={() => setRemover(true)}>Remover checklist</button>
        ))}
    </div>
  );
}
function ItemEditor({
  item,
  disabled,
  primeiro,
  ultimo,
  mover,
  salvar,
  excluir,
}: {
  item: Item;
  disabled: boolean;
  primeiro: boolean;
  ultimo: boolean;
  mover: (d: number) => void;
  salvar: (t: string, c: boolean) => Promise<boolean>;
  excluir: () => Promise<boolean>;
}) {
  const [texto, setTexto] = useState(item.texto);
  return (
    <li className="checklist-item">
      <input
        type="checkbox"
        disabled={disabled}
        checked={item.concluido}
        aria-label={`Concluir ${item.texto}`}
        onChange={(e) => void salvar(texto, e.target.checked)}
      />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await salvar(texto, item.concluido);
        }}
      >
        <label className="visually-hidden" htmlFor={"item-" + item.id}>
          Texto do item
        </label>
        <input
          id={"item-" + item.id}
          required
          maxLength={1000}
          disabled={disabled}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <button disabled={disabled || texto === item.texto}>Salvar item</button>
      </form>
      <div className="item-actions">
        <button
          disabled={disabled || primeiro}
          aria-label={`Subir item ${item.texto}`}
          onClick={() => mover(-1)}
        >
          ↑
        </button>
        <button
          disabled={disabled || ultimo}
          aria-label={`Descer item ${item.texto}`}
          onClick={() => mover(1)}
        >
          ↓
        </button>
        <button
          disabled={disabled}
          aria-label={`Remover item ${item.texto}`}
          onClick={() => void excluir()}
        >
          ×
        </button>
      </div>
    </li>
  );
}
