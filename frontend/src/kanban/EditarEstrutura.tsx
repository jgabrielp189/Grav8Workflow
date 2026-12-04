import { SeletorIcone } from "./Icones";
import { useEffect, useState } from "react";
import { request } from "../api";
import { Modal, useSaida } from "./Modal";
export type Edicao = {
  tipo:
    | "quadroNovo"
    | "quadroEditar"
    | "listaNova"
    | "listaEditar"
    | "cardNovo"
    | "areaNova"
    | "arquivoLista";
  id?: string;
  nome?: string;
  descricao?: string;
  icone?: string | null;
};
export function EditarEstrutura({
  edicao,
  quadroId,
  busy,
  fechar,
  salvar,
}: {
  edicao: Edicao;
  quadroId?: string;
  busy: boolean;
  fechar: () => void;
  salvar: (dados: {
    nome: string;
    descricao: string;
    titulo: string;
    chamadoId: string | null;
    icone: string | null;
  }) => Promise<boolean>;
}) {
  const [icone, setIcone] = useState<string | null>(edicao.icone || null);
  const [nome, setNome] = useState(edicao.nome || ""),
    [descricao, setDescricao] = useState(edicao.descricao || ""),
    [vincular, setVincular] = useState(false),
    [busca, setBusca] = useState(""),
    [chamado, setChamado] = useState(""),
    [chamados, setChamados] = useState<
      { id: string; numero: number; titulo: string }[]
    >([]),
    [erro, setErro] = useState(""),
    [sujo, setSujo] = useState(false),
    [loading, setLoading] = useState(false);
  const saida = useSaida(sujo, fechar);
  const arquivo = edicao.tipo === "arquivoLista";
  useEffect(() => {
    if (!vincular || !quadroId) return;
    const c = new AbortController();
    setLoading(true);
    const t = setTimeout(() => {
      request<typeof chamados>(
        `/api/quadros/${quadroId}/chamados?busca=${encodeURIComponent(busca)}`,
        { signal: c.signal },
      )
        .then(setChamados)
        .catch((e) => {
          if (!c.signal.aborted) setErro(e.message);
        })
        .finally(() => {
          if (!c.signal.aborted) setLoading(false);
        });
    }, 250);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [vincular, quadroId, busca]);
  const titulos = {
    quadroNovo: "Novo quadro",
    quadroEditar: "Editar quadro",
    listaNova: "Nova lista",
    listaEditar: "Configurar lista",
    cardNovo: "Novo card",
    areaNova: "Nova área de trabalho",
    arquivoLista: "Arquivar lista",
  };
  return (
    <Modal titulo={titulos[edicao.tipo]} fechar={saida.pedir} busy={busy}>
      {saida.aviso}
      <form
        className="kanban-form"
        onChange={() => setSujo(true)}
        onSubmit={async (e) => {
          e.preventDefault();
          setErro("");
          try {
            if (
              await salvar({
                nome,
                icone,
                descricao,
                titulo: nome,
                chamadoId: vincular ? chamado : null,
              })
            )
              fechar();
            else
              setErro(
                "Não foi possível salvar. Confira a mensagem do quadro; seus dados foram mantidos.",
              );
          } catch (e) {
            setErro((e as Error).message);
          }
        }}
      >
        {arquivo ? (
          <p>Arquivar {edicao.nome} e seus cards?</p>
        ) : (
          <>
            {edicao.tipo === "cardNovo" && (
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={vincular}
                  onChange={(e) => setVincular(e.target.checked)}
                />
                Vincular a um chamado existente
              </label>
            )}
            {vincular ? (
              <>
                <label>
                  Buscar chamado
                  <input
                    maxLength={200}
                    value={busca}
                    onChange={(e) => {
                      setBusca(e.target.value);
                      setChamado("");
                    }}
                    placeholder="Número ou título"
                  />
                </label>
                <label>
                  Chamado
                  <select
                    required
                    value={chamado}
                    onChange={(e) => setChamado(e.target.value)}
                  >
                    <option value="">
                      {loading ? "Buscando…" : "Selecione um chamado"}
                    </option>
                    {chamados.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.numero} · {c.titulo}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="form-note">
                  O conteúdo e os anexos serão compartilhados com o chamado.
                </p>
              </>
            ) : (
              <label>
                {edicao.tipo === "cardNovo" ? "Título" : "Nome"}
                <input
                  required
                  autoFocus
                  maxLength={edicao.tipo === "cardNovo" ? 200 : 150}
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                />
              </label>
            )}
            {edicao.tipo.startsWith("quadro") && (
              <label>
                Descrição do quadro
                <textarea
                  aria-label="Descrição do quadro"
                  maxLength={2000}
                  rows={3}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        {(edicao.tipo === "listaNova" || edicao.tipo === "listaEditar") && (
          <SeletorIcone
            valor={icone}
            onChange={(v) => {
              setIcone(v);
              setSujo(true);
            }}
            disabled={busy}
          />
        )}
        {erro && (
          <p role="alert" className="form-error">
            {erro}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" disabled={busy} onClick={saida.pedir}>
            Cancelar
          </button>
          <button className="primary-button" disabled={busy}>
            {busy ? "Salvando…" : arquivo ? "Confirmar arquivamento" : "Salvar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
