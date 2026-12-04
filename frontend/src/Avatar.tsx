import { request } from "./api";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import "./avatar.css";
export type PessoaAvatar = {
  id: string;
  nome: string;
  fotoVersao?: string | null;
};
const confirmadas = new Map<string, string | null>();
const consultas = new Map<string, Promise<void>>();
function conferirFoto(id: string) {
  let consulta = consultas.get(id);
  if (!consulta) {
    consulta = request<{ fotoVersao: string | null }>(
      `/api/usuarios/${id}/foto/estado`,
    )
      .then((r) => fotoAlterada(id, r.fotoVersao))
      .catch(() => {})
      .finally(() => consultas.delete(id));
    consultas.set(id, consulta);
  }
  return consulta;
}
export function fotoAlterada(id: string, fotoVersao: string | null) {
  confirmadas.set(id, fotoVersao);
  window.dispatchEvent(
    new CustomEvent("grav8:foto", { detail: { id, fotoVersao } }),
  );
}
export function posicionarPopover(
  botao: HTMLElement | null,
  popover: HTMLElement | null,
) {
  if (!botao || !popover || !popover.matches(":popover-open")) return;
  const r = botao.getBoundingClientRect(),
    w = popover.offsetWidth,
    h = popover.offsetHeight;
  const left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
  const top =
    r.bottom + h + 8 <= innerHeight - 8
      ? r.bottom + 8
      : Math.max(8, r.top - h - 8);
  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
}
export function MenuPerfil({
  pessoa,
  editar,
}: {
  pessoa: PessoaAvatar;
  editar: () => void;
}) {
  const id = useId(),
    botao = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fechar = () => {
      if (menu.current?.matches(":popover-open")) menu.current.hidePopover();
    };
    window.addEventListener("resize", fechar);
    return () => window.removeEventListener("resize", fechar);
  }, []);
  return (
    <>
      <button
        type="button"
        ref={botao}
        popoverTarget={id}
        className="profile-trigger"
        aria-label="Opções do meu perfil"
      >
        <Avatar pessoa={pessoa} tamanho={32} interativo={false} />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="profile-popover"
        onToggle={() => posicionarPopover(botao.current, menu.current)}
      >
        <button
          type="button"
          onClick={() => {
            menu.current?.hidePopover();
            editar();
          }}
        >
          Editar meu perfil
        </button>
      </div>
    </>
  );
}
export function Avatar({
  pessoa,
  tamanho = 28,
  interativo = true,
}: {
  pessoa: PessoaAvatar;
  tamanho?: number;
  interativo?: boolean;
}) {
  const id = useId(),
    botao = useRef<HTMLButtonElement>(null),
    popover = useRef<HTMLDivElement>(null);
  const [versao, setVersao] = useState(pessoa.fotoVersao),
    [falhou, setFalhou] = useState(false);
  useEffect(() => {
    if (confirmadas.has(pessoa.id)) {
      const atual = confirmadas.get(pessoa.id);
      setVersao(atual);
      if (atual !== (pessoa.fotoVersao || null)) void conferirFoto(pessoa.id);
    } else setVersao(pessoa.fotoVersao);
  }, [pessoa.id, pessoa.fotoVersao]);
  useEffect(() => {
    setFalhou(false);
  }, [pessoa.id, versao]);
  useEffect(() => {
    const mudou = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d.id === pessoa.id) setVersao(d.fotoVersao);
    };
    window.addEventListener("grav8:foto", mudou);
    return () => window.removeEventListener("grav8:foto", mudou);
  }, [pessoa.id]);
  useEffect(() => {
    const fechar = () => {
      const p = popover.current;
      if (p?.matches(":popover-open")) p.hidePopover();
    };
    window.addEventListener("resize", fechar);
    return () => window.removeEventListener("resize", fechar);
  }, []);
  const iniciais = pessoa.nome
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const conteudo =
    versao && !falhou ? (
      <img
        src={`/api/usuarios/${pessoa.id}/foto?v=${encodeURIComponent(versao)}`}
        alt=""
        onError={() => setFalhou(true)}
      />
    ) : (
      <span>{iniciais}</span>
    );
  if (!interativo)
    return (
      <span
        className="user-avatar"
        aria-label={pessoa.nome}
        title={pessoa.nome}
        style={{ "--avatar-size": `${tamanho}px` } as CSSProperties}
      >
        {conteudo}
      </span>
    );
  const posicionar = () => posicionarPopover(botao.current, popover.current);
  return (
    <>
      <button
        type="button"
        ref={botao}
        className="user-avatar avatar-button"
        popoverTarget={id}
        aria-label={`Ver perfil de ${pessoa.nome}`}
        title={pessoa.nome}
        style={{ "--avatar-size": `${tamanho}px` } as CSSProperties}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          requestAnimationFrame(posicionar);
        }}
      >
        {conteudo}
      </button>
      <div
        ref={popover}
        id={id}
        popover="auto"
        className="avatar-popover"
        role="dialog"
        aria-label={`Perfil de ${pessoa.nome}`}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onToggle={posicionar}
      >
        <button
          type="button"
          className="avatar-close"
          popoverTarget={id}
          popoverTargetAction="hide"
          aria-label="Fechar perfil"
        >
          ×
        </button>
        <span
          className="user-avatar avatar-large"
          style={{ "--avatar-size": "80px" } as CSSProperties}
        >
          {conteudo}
        </span>
        <strong>{pessoa.nome}</strong>
      </div>
    </>
  );
}
