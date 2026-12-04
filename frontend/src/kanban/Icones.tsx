import {
  Inbox,
  List,
  Circle,
  Clock,
  Play,
  Check,
  Flag,
  Archive,
  Bug,
  Wrench,
  Rocket,
  Star,
  X,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
export const iconesLista: { id: string; nome: string; Icone: LucideIcon }[] = [
  { id: "inbox", nome: "Entrada", Icone: Inbox },
  { id: "list", nome: "Lista", Icone: List },
  { id: "circle", nome: "Círculo", Icone: Circle },
  { id: "clock", nome: "Relógio", Icone: Clock },
  { id: "play", nome: "Execução", Icone: Play },
  { id: "check", nome: "Concluído", Icone: Check },
  { id: "flag", nome: "Bandeira", Icone: Flag },
  { id: "archive", nome: "Arquivo", Icone: Archive },
  { id: "bug", nome: "Erro", Icone: Bug },
  { id: "wrench", nome: "Ferramenta", Icone: Wrench },
  { id: "rocket", nome: "Foguete", Icone: Rocket },
  { id: "star", nome: "Estrela", Icone: Star },
];
export function IconeLista({
  nome,
  ...props
}: { nome?: string | null } & LucideProps) {
  const Icone = iconesLista.find((i) => i.id === nome)?.Icone;
  return Icone ? <Icone size={16} aria-hidden="true" {...props} /> : null;
}
export function SeletorIcone({
  valor,
  onChange,
  disabled,
}: {
  valor: string | null;
  onChange: (v: string | null) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="list-icon-picker">
      <legend>Ícone</legend>
      <div role="group" aria-label="Ícone da lista">
        <button
          type="button"
          disabled={disabled}
          title="Sem ícone"
          aria-label="Sem ícone"
          aria-pressed={!valor}
          onClick={() => onChange(null)}
        >
          <X size={18} />
        </button>
        {iconesLista.map((i) => (
          <button
            type="button"
            key={i.id}
            disabled={disabled}
            aria-label={i.nome}
            title={i.nome}
            aria-pressed={valor === i.id}
            onClick={() => onChange(i.id)}
          >
            <i.Icone size={18} aria-hidden="true" />
          </button>
        ))}
      </div>
    </fieldset>
  );
}
export function AcaoIcone({
  nome,
  children,
  ...props
}: { nome: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="icon-action"
      title={nome}
      aria-label={nome}
      {...props}
    >
      {children}
    </button>
  );
}
