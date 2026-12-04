import {
  Archive,
  ArrowLeft,
  ArrowRight,
  MoreHorizontal,
  GripVertical,
  Paperclip,
  CalendarDays,
  SquareCheck,
} from "lucide-react";
import { Avatar } from "../Avatar";
import { AcaoIcone, IconeLista } from "./Icones";
import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCorners,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  horizontalListSortingStrategy,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  type Card,
  type Lista,
  type Quadro,
  type Mutar,
  meta,
  dia,
  baseAnexos,
} from "./types";

function Resumo({ card, abrir }: { card: Card; abrir?: () => void }) {
  const itens = card.checklists.flatMap((c) => c.itens),
    done = itens.filter((i) => i.concluido).length,
    estado = meta(card);
  return (
    <>
      <button
        type="button"
        className="card-open"
        onClick={abrir}
        tabIndex={abrir ? 0 : -1}
        aria-label={"Abrir card " + card.titulo}
      >
        {card.capaAnexoId && (
          <img
            className="card-cover"
            alt="Capa do card"
            src={baseAnexos(card) + "/" + card.capaAnexoId + "/conteudo"}
          />
        )}
        <strong>{card.titulo}</strong>
        {(card.prazo || itens.length > 0 || card.totalAnexos > 0) && (
          <div className="card-badges">
            {card.prazo && (
              <span
                className={"goal goal-" + estado.classe}
                title={estado.texto}
                aria-label={estado.texto + " · " + dia(card.prazo)}
              >
                <CalendarDays size={13} aria-hidden="true" />
                {dia(card.prazo)}
              </span>
            )}
            {itens.length > 0 && (
              <span
                aria-label={done + " de " + itens.length + " itens concluídos"}
              >
                <SquareCheck size={13} aria-hidden="true" />
                {done}/{itens.length}
              </span>
            )}
            {card.totalAnexos > 0 && (
              <span aria-label={card.totalAnexos + " anexos"} title="Anexos">
                <Paperclip size={13} aria-hidden="true" />
                {card.totalAnexos}
              </span>
            )}
          </div>
        )}
      </button>
      {card.responsaveis.length > 0 && (
        <div className="card-people">
          {card.responsaveis.map((u) => (
            <Avatar key={u.id} pessoa={u} tamanho={26} interativo={!!abrir} />
          ))}
        </div>
      )}
    </>
  );
}
function CardOrdenavel({
  card,
  abrir,
  disabled,
  alvo,
}: {
  card: Card;
  abrir: () => void;
  disabled: boolean;
  alvo: boolean;
}) {
  const {
    setNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: `card:${card.id}`,
    data: { tipo: "card", card },
    disabled,
  });
  return (
    <article
      ref={setNodeRef}
      className={`kanban-card ${alvo ? "drop-before" : ""} ${isDragging ? "drag-source" : ""}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <Resumo card={card} abrir={abrir} />
      {!disabled && (
        <button
          className="drag-handle card-handle"
          {...attributes}
          {...listeners}
          aria-label={`Arrastar card ${card.titulo}`}
          title="Arrastar card (Espaço e setas no teclado)"
        >
          <GripVertical size={15} aria-hidden="true" />
        </button>
      )}
    </article>
  );
}
function FimLista({ lista, disabled }: { lista: Lista; disabled: boolean }) {
  const { setNodeRef, isOver } = useDroppable({
    id: `fim:${lista.id}`,
    data: { tipo: "fim", listaId: lista.id },
    disabled,
  });
  return (
    <div
      ref={setNodeRef}
      className={`list-drop-end ${isOver ? "drop-active" : ""}`}
      aria-hidden="true"
    >
      Soltar aqui
    </div>
  );
}
function Coluna({
  lista,
  quadro,
  abrir,
  novo,
  editar,
  arquivar,
  ordem,
  busy,
  alvo,
  filtrando,
}: {
  filtrando: boolean;
  lista: Lista;
  quadro: Quadro;
  abrir: (id: string) => void;
  novo: () => void;
  editar: () => void;
  arquivar: () => void;
  ordem: (direcao: number) => void;
  busy: boolean;
  alvo: string;
}) {
  const disabled = busy || filtrando || !quadro.podeEditar;
  const {
    setNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: `lista:${lista.id}`,
    data: { tipo: "lista", listaId: lista.id },
    disabled,
  });
  const cards = quadro.cards
    .filter((c) => c.listaId === lista.id && !c.arquivado)
    .sort((a, b) => a.posicao - b.posicao);
  const active = quadro.listas
    .filter((l) => !l.arquivada)
    .sort((a, b) => a.posicao - b.posicao);
  const idx = active.findIndex((l) => l.id === lista.id);
  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`kanban-column ${isDragging ? "drag-source" : ""}`}
      aria-label={`Lista ${lista.nome}`}
    >
      <div className="column-heading">
        <h3>
          {quadro.podeEditar ? (
            <button
              type="button"
              className="list-title"
              title="Configurar lista"
              aria-label={"Configurar lista " + lista.nome}
              disabled={busy}
              onClick={editar}
            >
              <IconeLista nome={lista.icone} />
              {lista.nome}
            </button>
          ) : (
            <span className="list-title">
              <IconeLista nome={lista.icone} />
              {lista.nome}
            </span>
          )}
          <span className="list-count">{cards.length}</span>
        </h3>
        {!disabled && (
          <button
            className="drag-handle"
            {...attributes}
            {...listeners}
            title="Arrastar lista"
            aria-label={"Arrastar lista " + lista.nome}
          >
            <GripVertical size={16} aria-hidden="true" />
          </button>
        )}
        {quadro.podeEditar && (
          <details className="list-menu compact-menu">
            <summary
              title="Ações da lista"
              aria-label={"Ações da lista " + lista.nome}
            >
              <MoreHorizontal size={18} aria-hidden="true" />
            </summary>
            <div>
              <AcaoIcone
                nome={"Mover lista " + lista.nome + " para esquerda"}
                disabled={disabled || idx === 0}
                onClick={() => ordem(-1)}
              >
                <ArrowLeft size={16} />
              </AcaoIcone>
              <AcaoIcone
                nome={"Mover lista " + lista.nome + " para direita"}
                disabled={disabled || idx === active.length - 1}
                onClick={() => ordem(1)}
              >
                <ArrowRight size={16} />
              </AcaoIcone>
              <AcaoIcone
                nome={"Arquivar lista " + lista.nome}
                disabled={busy}
                onClick={(e) => {
                  e.currentTarget.closest("details")?.removeAttribute("open");
                  arquivar();
                }}
              >
                <Archive size={16} />
              </AcaoIcone>
            </div>
          </details>
        )}
      </div>
      <SortableContext
        items={cards.map((c) => `card:${c.id}`)}
        strategy={verticalListSortingStrategy}
      >
        <div className="column-cards">
          {cards.map((c) => (
            <CardOrdenavel
              key={c.id}
              card={c}
              disabled={disabled}
              abrir={() => abrir(c.id)}
              alvo={alvo === `card:${c.id}`}
            />
          ))}
          {!cards.length && (
            <p className="column-empty">
              {filtrando ? "Nenhum resultado." : "Nenhum card."}
            </p>
          )}
          <FimLista lista={lista} disabled={disabled} />
        </div>
      </SortableContext>
      {quadro.podeEditar && (
        <button className="add-card" disabled={busy} onClick={novo}>
          + Adicionar card
        </button>
      )}
    </section>
  );
}
export function QuadroKanban({
  quadro,
  mutar,
  busy,
  abrir,
  novoLista,
  novoCard,
  editarLista,
  arquivarLista,
  filtrando = false,
}: {
  filtrando?: boolean;
  quadro: Quadro;
  mutar: Mutar;
  busy: boolean;
  abrir: (id: string) => void;
  novoLista: () => void;
  novoCard: (id: string) => void;
  editarLista: (l: Lista) => void;
  arquivarLista: (l: Lista) => void;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const [arrastando, setArrastando] = useState(""),
    [alvo, setAlvo] = useState("");
  const listas = quadro.listas
    .filter((l) => !l.arquivada)
    .sort((a, b) => a.posicao - b.posicao);
  const ordenar = (id: string, idx: number) => {
    if (filtrando) return;
    const ids = listas.map((l) => l.id),
      from = ids.indexOf(id);
    if (from < 0 || idx < 0 || idx >= ids.length) return;
    ids.splice(from, 1);
    ids.splice(idx, 0, id);
    const otimista = {
      ...quadro,
      listas: quadro.listas.map((l) =>
        ids.includes(l.id) ? { ...l, posicao: ids.indexOf(l.id) } : l,
      ),
    };
    void mutar("/listas/ordem", { ids }, "POST", otimista);
  };
  function soltar(e: DragEndEvent) {
    setArrastando("");
    setAlvo("");
    if (filtrando) return;
    if (!e.over || e.over.id === e.active.id) return;
    const a = e.active.data.current,
      o = e.over.data.current;
    if (a?.tipo === "lista" && o?.tipo === "lista") {
      ordenar(
        a.listaId,
        listas.findIndex((l) => l.id === o.listaId),
      );
      return;
    }
    if (a?.tipo !== "card") return;
    const card = a.card as Card;
    const listaId = o?.tipo === "card" ? (o.card as Card).listaId : o?.listaId;
    if (!listaId) return;
    const cards = quadro.cards
      .filter((c) => c.listaId === listaId && !c.arquivado && c.id !== card.id)
      .sort((a, b) => a.posicao - b.posicao);
    let posicao =
      o?.tipo === "card"
        ? cards.findIndex((c) => c.id === o.card.id)
        : cards.length;
    if (posicao < 0) posicao = cards.length;
    cards.splice(posicao, 0, card);
    const origem = quadro.cards
      .filter(
        (c) => c.listaId === card.listaId && !c.arquivado && c.id !== card.id,
      )
      .sort((a, b) => a.posicao - b.posicao);
    const otimista = {
      ...quadro,
      cards: quadro.cards.map((c) => {
        const dest = cards.findIndex((x) => x.id === c.id);
        if (dest >= 0) return { ...c, listaId, posicao: dest };
        if (card.listaId !== listaId && origem.some((x) => x.id === c.id))
          return { ...c, posicao: origem.findIndex((x) => x.id === c.id) };
        return c;
      }),
    };
    void mutar(
      `/cards/${card.id}/mover`,
      { listaId, posicao },
      "POST",
      otimista,
    );
  }
  const draggedCard = arrastando.startsWith("card:")
    ? quadro.cards.find((c) => `card:${c.id}` === arrastando)
    : null;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={(args) =>
        closestCorners({
          ...args,
          droppableContainers: args.droppableContainers.filter((c) =>
            arrastando.startsWith("lista:")
              ? c.data.current?.tipo === "lista"
              : c.data.current?.tipo !== "lista",
          ),
        })
      }
      onDragStart={(e) => setArrastando(String(e.active.id))}
      onDragOver={(e) => setAlvo(String(e.over?.id || ""))}
      onDragCancel={() => {
        setArrastando("");
        setAlvo("");
      }}
      onDragEnd={soltar}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) =>
            "Movendo " +
            (active.data.current?.card?.titulo ||
              listas.find((l) => l.id === active.data.current?.listaId)?.nome ||
              "item") +
            ".",
          onDragOver: ({ over }) =>
            over
              ? "Posição de destino selecionada. Solte para confirmar."
              : "Fora de uma posição de destino.",
          onDragEnd: ({ over }) =>
            over
              ? "Arraste concluído. Aguarde a confirmação do salvamento."
              : "Movimento cancelado, posição preservada.",
          onDragCancel: () => "Movimento cancelado, posição preservada.",
        },
        screenReaderInstructions: {
          draggable:
            "Pressione Espaço para começar a mover, use as setas e Espaço para soltar. Escape cancela. Também existem ações Mover nas listas e no modal do card.",
        },
      }}
    >
      <div
        className="kanban-scroll"
        tabIndex={0}
        role="region"
        aria-label="Quadro Kanban, listas lado a lado"
      >
        <SortableContext
          items={listas.map((l) => `lista:${l.id}`)}
          strategy={horizontalListSortingStrategy}
        >
          {listas.map((l) => (
            <Coluna
              key={l.id}
              lista={l}
              quadro={quadro}
              abrir={abrir}
              novo={() => novoCard(l.id)}
              editar={() => editarLista(l)}
              arquivar={() => arquivarLista(l)}
              ordem={(d) =>
                ordenar(l.id, listas.findIndex((x) => x.id === l.id) + d)
              }
              busy={busy}
              alvo={alvo}
              filtrando={filtrando}
            />
          ))}
        </SortableContext>
        {quadro.podeEditar && (
          <button className="add-column" disabled={busy} onClick={novoLista}>
            + Adicionar lista
          </button>
        )}
        {!listas.length && !quadro.podeEditar && <p>Nenhuma lista.</p>}
      </div>
      <DragOverlay>
        {draggedCard ? (
          <div className="kanban-card drag-preview" aria-hidden="true">
            <Resumo card={draggedCard} />
          </div>
        ) : (
          arrastando && (
            <div className="list-drag-preview" aria-hidden="true">
              {listas.find((l) => `lista:${l.id}` === arrastando)?.nome}
            </div>
          )
        )}
      </DragOverlay>
    </DndContext>
  );
}
