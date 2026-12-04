import { useEffect, useRef, useState, type ReactNode } from "react";
export function Modal({
  titulo,
  children,
  fechar,
  busy = false,
  className = "",
  mostrarFechar = true,
}: {
  titulo: string;
  children: ReactNode;
  fechar: () => void;
  busy?: boolean;
  className?: string;
  mostrarFechar?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const origem = document.activeElement as HTMLElement;
    ref.current?.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = old;
      origem?.isConnected && origem.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`kanban-dialog ${className}`}
      aria-label={titulo}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) fechar();
      }}
    >
      <div className="modal-sticky-heading">
        <h2>{titulo}</h2>
        {mostrarFechar && (
          <button
            disabled={busy}
            type="button"
            onClick={fechar}
            aria-label="Fechar modal"
          >
            ×
          </button>
        )}
      </div>
      <div className="modal-content">{children}</div>
    </dialog>
  );
}
export function ConfirmarSaida({
  descartar,
  cancelar,
}: {
  descartar: () => void;
  cancelar: () => void;
}) {
  const aviso = useRef<HTMLDivElement>(null);
  useEffect(() => {
    aviso.current?.focus();
  }, []);
  return (
    <div ref={aviso} tabIndex={-1} className="unsaved-warning" role="alert">
      <p>Há alterações não salvas. Deseja descartá-las?</p>
      <button type="button" onClick={descartar}>
        Descartar e fechar
      </button>
      <button type="button" onClick={cancelar}>
        Continuar editando
      </button>
    </div>
  );
}
export function useSaida(sujo: boolean, fechar: () => void) {
  const [confirmar, setConfirmar] = useState(false);
  return {
    pedir: () => (sujo ? setConfirmar(true) : fechar()),
    aviso: confirmar ? (
      <ConfirmarSaida descartar={fechar} cancelar={() => setConfirmar(false)} />
    ) : null,
  };
}
