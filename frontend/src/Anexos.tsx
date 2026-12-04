import { useEffect, useId, useState } from "react";
import { request } from "./api";

export type Anexo = {
  id: string;
  nomeOriginal: string;
  contentType: string;
  tipo: number;
  tamanhoBytes: number;
  tamanhoOriginalBytes: number;
  comprimido: boolean;
};
export type EnvioAnexo = {
  id: string;
  file: File;
  status: "pendente" | "enviando" | "processando" | "concluido" | "falhou";
  progresso: number;
  erro?: string;
  anexo?: Anexo;
};
const accept =
  ".jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.pdf,.txt,.csv,.docx,.xlsx,.pptx,.zip";
export const tamanho = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const economia = (anexo: Anexo) => {
  if (!anexo.comprimido)
    return `${tamanho(anexo.tamanhoBytes)} · tamanho mantido`;
  const percent = (1 - anexo.tamanhoBytes / anexo.tamanhoOriginalBytes) * 100;
  const label =
    percent < 1
      ? "menos de 1%"
      : `${Math.min(99.9, percent).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  return `${tamanho(anexo.tamanhoOriginalBytes)} → ${tamanho(anexo.tamanhoBytes)} (${label} menor)`;
};

export function SeletorAnexos({
  envios,
  onChange,
  disabled,
}: {
  envios: EnvioAnexo[];
  onChange: (items: EnvioAnexo[]) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [error, setError] = useState("");
  return (
    <section className="attachment-picker" aria-label="Anexos selecionados">
      <label htmlFor={id}>Anexos (opcional)</label>
      <input
        id={id}
        type="file"
        accept={accept}
        multiple
        disabled={disabled}
        onChange={(event) => {
          setError("");
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length + envios.length > 5) {
            setError("Selecione no máximo 5 anexos por vez.");
            return;
          }
          for (const file of files) {
            const extension = "." + file.name.split(".").pop()?.toLowerCase();
            if (!accept.split(",").includes(extension)) {
              setError(`Formato não permitido: ${file.name}`);
              return;
            }
            const max = [".mp4", ".webm"].includes(extension)
              ? 50
              : [".jpg", ".jpeg", ".png", ".gif", ".webp"].includes(extension)
                ? 10
                : 20;
            if (!file.size || file.size > max * 1024 * 1024) {
              setError(`${file.name}: arquivo vazio ou acima de ${max} MB.`);
              return;
            }
          }
          onChange([
            ...envios,
            ...files.map((file) => ({
              id: crypto.randomUUID(),
              file,
              status: "pendente" as const,
              progresso: 0,
            })),
          ]);
        }}
      />
      <p className="form-note">
        Até 5 por vez. Fotos JPG/PNG/WebP/GIF: 10 MB; vídeos MP4/WebM: 50 MB;
        PDF, TXT, CSV, DOCX, XLSX, PPTX e ZIP: 20 MB. Compressão sem perda
        quando reduzir o tamanho.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <ul className="upload-list">
        {envios.map((item) => (
          <li key={item.id}>
            <div className="upload-title">
              <strong>{item.file.name}</strong>
              <button
                type="button"
                disabled={disabled || item.status === "concluido"}
                aria-label={`Remover ${item.file.name}`}
                onClick={() => onChange(envios.filter((e) => e.id !== item.id))}
              >
                ×
              </button>
            </div>
            <span className="form-note">{tamanho(item.file.size)}</span>
            <p
              className={
                item.status === "falhou" ? "upload-error" : "upload-status"
              }
              role="status"
            >
              {item.status === "pendente"
                ? "Pronto para enviar"
                : item.status === "enviando"
                  ? `Enviando ${item.progresso}%`
                  : item.status === "processando"
                    ? "Comprimindo e salvando…"
                    : item.status === "falhou"
                      ? item.erro
                      : `Enviado · ${item.anexo ? economia(item.anexo) : "Salvo"}`}
            </p>
            {(item.status === "enviando" || item.status === "processando") && (
              <progress
                max={100}
                value={item.progresso}
                aria-label={`Envio de ${item.file.name}`}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

async function enviar(
  chamadoId: string,
  item: EnvioAnexo,
  onUpdate: (update: Partial<EnvioAnexo> & { id: string }) => void,
  baseUrl?: string,
): Promise<Anexo> {
  const csrf = await request<{ token: string }>("/api/chamados/anexos/token");
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", baseUrl ?? `/api/chamados/${chamadoId}/anexos`);
    xhr.setRequestHeader("X-CSRF-TOKEN", csrf.token);
    xhr.timeout = 120000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const progresso = Math.round((event.loaded / event.total) * 100);
        onUpdate({
          id: item.id,
          progresso,
          status: progresso === 100 ? "processando" : "enviando",
        });
      }
    };
    xhr.onload = () => {
      if (xhr.status === 401)
        window.dispatchEvent(new Event("grav8:unauthorized"));
      if (xhr.status === 413) {
        reject(new Error("O arquivo excede o limite permitido pelo servidor."));
        return;
      }
      let body;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        reject(new Error("Resposta inválida do servidor."));
        return;
      }
      if (!body || typeof body !== "object") {
        reject(
          new Error(
            "Resposta inválida do servidor. Reenvie para confirmar o anexo.",
          ),
        );
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as Anexo);
      else
        reject(
          new Error(
            body.detail ||
              body.title ||
              (xhr.status === 403
                ? "Você não tem permissão para anexar neste chamado."
                : "Não foi possível enviar este anexo."),
          ),
        );
    };
    xhr.onerror = () =>
      reject(new Error("Falha de conexão. Tente reenviar este anexo."));
    xhr.ontimeout = () =>
      reject(
        new Error(
          "O envio demorou demais. Reenvie para confirmar; o mesmo anexo não será duplicado.",
        ),
      );
    xhr.onabort = () =>
      reject(new Error("Envio interrompido. Tente novamente."));
    const form = new FormData();
    form.append("envioId", item.id);
    form.append("arquivo", item.file);
    xhr.send(form);
  });
}

export async function enviarPendentes(
  chamadoId: string,
  envios: EnvioAnexo[],
  onUpdate: (update: Partial<EnvioAnexo> & { id: string }) => void,
  baseUrl?: string,
) {
  let failures = 0;
  for (const item of envios.filter((e) => e.status !== "concluido")) {
    onUpdate({
      id: item.id,
      status: "enviando",
      progresso: 0,
      erro: undefined,
    });
    try {
      const anexo = await enviar(chamadoId, item, onUpdate, baseUrl);
      onUpdate({ id: item.id, status: "concluido", progresso: 100, anexo });
    } catch (error) {
      failures++;
      onUpdate({
        id: item.id,
        status: "falhou",
        erro:
          error instanceof Error
            ? error.message
            : "Não foi possível enviar o anexo.",
      });
    }
  }
  return failures;
}

export function AnexosChamado({
  chamadoId,
  total,
  podeAnexar,
  inicialmenteAberto = false,
  baseUrl,
  onAlterado,
  onOcupado,
}: {
  chamadoId: string;
  total: number;
  podeAnexar: boolean;
  inicialmenteAberto?: boolean;
  baseUrl?: string;
  onAlterado?: () => void;
  onOcupado?: (busy: boolean) => void;
}) {
  const url = baseUrl ?? `/api/chamados/${chamadoId}/anexos`;
  const [remover, setRemover] = useState<string | null>(null);
  const [open, setOpen] = useState(inicialmenteAberto);
  const [items, setItems] = useState<Anexo[] | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [envios, setEnvios] = useState<EnvioAnexo[]>([]);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    onOcupado?.(sending);
  }, [sending, onOcupado]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let active = true;
    setError("");
    void request<Anexo[]>(url, {
      signal: controller.signal,
    })
      .then((result) => {
        if (active) setItems(result);
      })
      .catch((error) => {
        if (active) setError(error.message);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [open, version, url]);
  return (
    <details
      open={open}
      className="ticket-attachments"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Anexos ({items?.length ?? total ?? 0})</summary>
      {open && (
        <>
          {error && (
            <p role="alert" className="form-error">
              {error}{" "}
              <button type="button" onClick={() => setVersion((v) => v + 1)}>
                Tentar novamente
              </button>
            </p>
          )}
          {!items && !error ? (
            <p role="status">Carregando anexos…</p>
          ) : items?.length === 0 ? (
            <p className="form-note">Nenhum anexo enviado.</p>
          ) : (
            <ul className="attachment-grid">
              {items?.map((item) => (
                <li key={item.id}>
                  {item.tipo !== 3 && <PreviaAnexo item={item} baseUrl={url} />}
                  <a href={`${url}/${item.id}/download`} download>
                    {item.nomeOriginal}
                  </a>
                  <p className="form-note">{economia(item)}</p>
                  {podeAnexar &&
                    (remover === item.id ? (
                      <div>
                        <p>
                          Remover este anexo? Se vinculado, será removido também
                          do chamado.
                        </p>
                        <button
                          disabled={sending}
                          onClick={async () => {
                            setSending(true);
                            setError("");
                            try {
                              await request(url + "/" + item.id, {
                                method: "DELETE",
                              });
                              setRemover(null);
                              setVersion((v) => v + 1);
                              onAlterado?.();
                            } catch (e) {
                              setError((e as Error).message);
                            } finally {
                              setSending(false);
                            }
                          }}
                        >
                          Confirmar remoção
                        </button>
                        <button
                          disabled={sending}
                          onClick={() => setRemover(null)}
                        >
                          Cancelar remoção
                        </button>
                      </div>
                    ) : (
                      <button
                        disabled={sending}
                        onClick={() => setRemover(item.id)}
                      >
                        Remover anexo
                      </button>
                    ))}
                </li>
              ))}
            </ul>
          )}
          {podeAnexar && (
            <div className="attach-existing">
              <SeletorAnexos
                envios={envios}
                onChange={setEnvios}
                disabled={sending}
              />
              <button
                className="primary-button"
                type="button"
                disabled={sending || envios.length === 0}
                onClick={async () => {
                  setSending(true);
                  try {
                    const failures = await enviarPendentes(
                      chamadoId,
                      envios,
                      (update) =>
                        setEnvios((previous) =>
                          previous.map((e) =>
                            e.id === update.id ? { ...e, ...update } : e,
                          ),
                        ),
                      url,
                    );
                    if (failures === 0) setEnvios([]);
                    onAlterado?.();
                    setVersion((v) => v + 1);
                  } finally {
                    setSending(false);
                  }
                }}
              >
                {sending ? "Enviando anexos…" : "Enviar anexos"}
              </button>
            </div>
          )}
        </>
      )}
    </details>
  );
}

function PreviaAnexo({ item, baseUrl }: { item: Anexo; baseUrl: string }) {
  const [falhou, setFalhou] = useState(false);
  const url = `${baseUrl}/${item.id}/conteudo`;
  if (falhou)
    return (
      <p className="form-note" role="status">
        Este navegador não conseguiu exibir a mídia. Use o link abaixo para
        baixar e abrir em um aplicativo compatível.
      </p>
    );
  return item.tipo === 1 ? (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Ampliar ${item.nomeOriginal}`}
    >
      <img
        src={url}
        alt={item.nomeOriginal}
        loading="lazy"
        onError={() => setFalhou(true)}
      />
    </a>
  ) : (
    <video
      src={url}
      controls
      preload="metadata"
      aria-label={item.nomeOriginal}
      onError={() => setFalhou(true)}
    />
  );
}
