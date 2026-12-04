export type Pessoa = {
  id: string;
  nome: string;
  ativo?: boolean;
  fotoVersao?: string | null;
};
export type Item = {
  id: string;
  texto: string;
  concluido: boolean;
  posicao: number;
};
export type Checklist = { id: string; titulo: string; itens: Item[] };
export type Card = {
  id: string;
  cardVersao: string;
  listaId: string;
  titulo: string;
  posicao: number;
  arquivado: boolean;
  inicio: string | null;
  prazo: string | null;
  metaConcluida: boolean;
  capaAnexoId: string | null;
  chamadoId: string | null;
  numeroChamado: number | null;
  totalAnexos: number;
  totalComentarios: number;
  responsaveis: Pessoa[];
  checklists: Checklist[];
};
export type Lista = {
  icone?: string | null;
  id: string;
  nome: string;
  posicao: number;
  arquivada: boolean;
};
export type Quadro = {
  id: string;
  nome: string;
  descricao: string;
  areaTrabalhoId: string;
  versao: string;
  podeEditar: boolean;
  listas: Lista[];
  cards: Card[];
  usuarios: Pessoa[];
};
export type Mutar = (
  caminho: string,
  dados?: object,
  metodo?: string,
  otimista?: Quadro,
) => Promise<boolean>;
export const baseAnexos = (c: Card) => `/api/cards/${c.id}/anexos`;
export const iniciais = (nome: string) =>
  nome
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
export function meta(card: Pick<Card, "prazo" | "metaConcluida">) {
  if (card.metaConcluida) return { classe: "concluida", texto: "Concluída" };
  if (!card.prazo) return { classe: "pendente", texto: "Sem prazo" };
  const now = new Date(),
    today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = card.prazo.split("-").map(Number),
    due = new Date(y, m - 1, d);
  const next = new Date(today);
  next.setDate(next.getDate() + 2);
  return due < today
    ? { classe: "atrasada", texto: "Atrasada" }
    : due <= next
      ? { classe: "proxima", texto: "Vence em breve" }
      : { classe: "pendente", texto: "Pendente" };
}
export const dia = (value: string) => {
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
};
