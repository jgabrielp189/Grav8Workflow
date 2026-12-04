import { CriarCardChamado } from "./CriarCardChamado";
import { useEffect, useRef, useState } from "react";
import { request } from "./api";
import { AnexosChamado } from "./Anexos";

type Detalhes = {
  chamado: {
    id: string;
    numero: number;
    titulo: string;
    descricao: string;
    descricaoHtml: string | null;
    status: number;
    prioridade: number;
    criadoEm: string;
    atualizadoEm: string | null;
    area: string;
    areaTrabalhoId: string;
    criadoPor: string;
    responsavel: string | null;
    totalAnexos: number;
    podeAnexar: boolean;
  };
  comentarios: {
    id: string;
    texto: string;
    autor: string;
    criadoEm: string;
    editadoEm: string | null;
  }[];
  historico: {
    id: string;
    tipo: number;
    detalhes: string;
    usuario: string;
    statusAnterior: number | null;
    statusNovo: number | null;
    criadoEm: string;
  }[];
};
const status = ["", "Aberto", "Em andamento", "Resolvido", "Cancelado"];
const prioridades = ["", "Baixa", "Normal", "Alta", "Urgente"];
function Data({ valor }: { valor: string }) {
  return (
    <time dateTime={valor}>
      {new Date(valor).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      })}
    </time>
  );
}

export function DetalhesChamado({
  id,
  onVoltar,
}: {
  id: string;
  onVoltar: () => void;
}) {
  const [dados, setDados] = useState<Detalhes | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setDados(null);
    setErro("");
    void request<Detalhes>(`/api/chamados/${id}`, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setDados(result);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setErro(error.message);
      });
    return () => controller.abort();
  }, [id, tentativa]);
  const chamado = dados?.chamado;
  return (
    <section className="ticket-detail" aria-labelledby="detalhe-title">
      <button className="back-to-tickets" onClick={onVoltar}>
        ← Voltar para chamados
      </button>
      <h2 id="detalhe-title" ref={heading} tabIndex={-1}>
        {chamado
          ? `#${chamado.numero} · ${chamado.titulo}`
          : "Detalhes do chamado"}
      </h2>
      {chamado && <CriarCardChamado chamado={chamado} />}
      {erro ? (
        <div className="list-state" role="alert">
          <p>{erro}</p>
          <button onClick={() => setTentativa((v) => v + 1)}>
            Tentar novamente
          </button>
        </div>
      ) : !chamado || !dados ? (
        <p className="list-state" role="status">
          Carregando detalhes do chamado…
        </p>
      ) : (
        <>
          <article className="ticket-card ticket-detail-content">
            <div className="ticket-heading">
              <span className={`ticket-status status-${chamado.status}`}>
                {status[chamado.status]}
              </span>
            </div>
            <dl>
              <div>
                <dt>Área de trabalho</dt>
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
                <dt>Criado por</dt>
                <dd>{chamado.criadoPor}</dd>
              </div>
              <div>
                <dt>Criado em</dt>
                <dd>
                  <Data valor={chamado.criadoEm} />
                </dd>
              </div>
              <div>
                <dt>Atualizado em</dt>
                <dd>
                  {chamado.atualizadoEm ? (
                    <Data valor={chamado.atualizadoEm} />
                  ) : (
                    "Sem alterações"
                  )}
                </dd>
              </div>
            </dl>
            <h3>Descrição</h3>
            {chamado.descricaoHtml ? (
              <div
                className="rich-readonly"
                dangerouslySetInnerHTML={{ __html: chamado.descricaoHtml }}
              />
            ) : (
              <p className="ticket-full-text">{chamado.descricao}</p>
            )}
            <AnexosChamado
              chamadoId={chamado.id}
              total={chamado.totalAnexos}
              podeAnexar={chamado.podeAnexar}
              inicialmenteAberto
            />
          </article>
          <section className="ticket-card" aria-labelledby="comentarios-title">
            <h3 id="comentarios-title">Comentários</h3>
            {dados.comentarios.length ? (
              <ul className="ticket-events">
                {dados.comentarios.map((c) => (
                  <li key={c.id}>
                    <strong>{c.autor}</strong> · <Data valor={c.criadoEm} />
                    <p className="ticket-full-text">{c.texto}</p>
                    {c.editadoEm && (
                      <small>
                        Editado em <Data valor={c.editadoEm} />
                      </small>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nenhum comentário registrado.</p>
            )}
          </section>
          <section className="ticket-card" aria-labelledby="historico-title">
            <h3 id="historico-title">Histórico</h3>
            {dados.historico.length ? (
              <ol className="ticket-events">
                {dados.historico.map((h) => (
                  <li key={h.id}>
                    <strong>{h.usuario}</strong> · <Data valor={h.criadoEm} />
                    <p className="ticket-full-text">{h.detalhes}</p>
                    {h.statusNovo != null && (
                      <p>
                        {h.statusAnterior != null
                          ? `${status[h.statusAnterior]} → `
                          : "Status: "}
                        {status[h.statusNovo]}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p>Nenhum evento registrado.</p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
