import { useEffect, useId, useRef, useState } from "react";
import { request } from "./api";
import { Avatar, fotoAlterada, type PessoaAvatar } from "./Avatar";
import { RecorteFoto } from "./RecorteFoto";
import { LIMITE_FINAL, LIMITE_ORIGINAL } from "./processarFoto";
export function FotoPerfil({
  usuario,
  onAlterado,
}: {
  usuario: PessoaAvatar;
  onAlterado?: (fotoVersao: string | null) => void;
}) {
  const id = useId(),
    [versao, setVersao] = useState(usuario.fotoVersao || null),
    [busy, setBusy] = useState(true),
    [arquivo, setArquivo] = useState<File | null>(null),
    [msg, setMsg] = useState(""),
    [erro, setErro] = useState("");
  const envio = useRef<AbortController | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  function fecharRecorte() {
    setArquivo(null);
    requestAnimationFrame(() => seletor.current?.focus());
  }
  useEffect(() => () => envio.current?.abort(), []);
  function aplicada(v: string | null) {
    setVersao(v);
    fotoAlterada(usuario.id, v);
    onAlterado?.(v);
  }
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    setArquivo(null);
    setErro("");
    setMsg("");
    request<{ fotoVersao: string | null }>(
      `/api/usuarios/${usuario.id}/foto/estado`,
      { signal: c.signal },
    )
      .then((r) => {
        if (!c.signal.aborted) {
          setVersao(r.fotoVersao);
          fotoAlterada(usuario.id, r.fotoVersao);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setErro(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [usuario.id]);
  async function atualizarVersao() {
    try {
      const r = await request<{ fotoVersao: string | null }>(
        `/api/usuarios/${usuario.id}/foto/estado`,
      );
      aplicada(r.fotoVersao);
    } catch {
      /* Mantém o último estado confirmado se a consulta falhar. */
    }
  }
  async function salvar(blob: Blob) {
    if (blob.size > LIMITE_FINAL)
      throw new Error("Foto acima do limite final de 200 KB.");
    setBusy(true);
    setErro("");
    setMsg("");
    const controller = new AbortController();
    envio.current = controller;
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const csrf = await request<{ token: string }>("/api/auth/csrf", {
        signal: controller.signal,
      });
      const form = new FormData();
      form.append("foto", blob, "perfil.jpg");
      const response = await fetch(`/api/usuarios/${usuario.id}/foto`, {
        method: "POST",
        headers: {
          "X-CSRF-TOKEN": csrf.token,
          "If-Match": versao || "sem-foto",
        },
        body: form,
        signal: controller.signal,
        credentials: "same-origin",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 401)
          window.dispatchEvent(new Event("grav8:unauthorized"));
        throw new Error(
          body?.detail || "Não foi possível salvar a foto. Tente novamente.",
        );
      }
      if (typeof body?.fotoVersao !== "string")
        throw new Error(
          "Resposta inválida. Confira a foto atual antes de reenviar.",
        );
      aplicada(body.fotoVersao);
      setMsg("Foto salva.");
    } catch (e) {
      await atualizarVersao();
      throw new Error(
        (e as Error).name === "AbortError"
          ? "O envio demorou demais. Confira a foto atual e tente novamente."
          : (e as Error).message,
      );
    } finally {
      clearTimeout(timer);
      envio.current = null;
      setBusy(false);
    }
  }
  return (
    <section className="foto-perfil" aria-label={`Foto de ${usuario.nome}`}>
      <Avatar
        pessoa={{ ...usuario, fotoVersao: versao }}
        tamanho={64}
        interativo={false}
      />
      <div className="foto-controls">
        <label htmlFor={id}>Foto de perfil</label>
        <input
          id={id}
          ref={seletor}
          aria-label="Foto de perfil"
          type="file"
          accept=".jpg,.jpeg,.png,.webp"
          disabled={busy || !!arquivo}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setErro("");
            setMsg("");
            if (!file.size || file.size > LIMITE_ORIGINAL) {
              setErro("Selecione uma imagem de até 20 MB.");
              return;
            }
            if (!/\.(jpe?g|png|webp)$/i.test(file.name)) {
              setErro("Use JPG, PNG ou WebP.");
              return;
            }
            setArquivo(file);
          }}
        />
        <div className="foto-actions">
          <p>JPG, PNG ou WebP · até 20 MB</p>
          {versao && (
            <button
              type="button"
              disabled={busy || !!arquivo}
              onClick={async () => {
                setBusy(true);
                setErro("");
                setMsg("");
                try {
                  await request(`/api/usuarios/${usuario.id}/foto`, {
                    method: "DELETE",
                    headers: { "If-Match": versao },
                  });
                  aplicada(null);
                  setMsg("Foto removida.");
                } catch (e) {
                  setErro((e as Error).message);
                  await atualizarVersao();
                } finally {
                  setBusy(false);
                }
              }}
            >
              Remover foto
            </button>
          )}
        </div>
        {busy && <p role="status">Aguarde…</p>}
        {msg && <p role="status">{msg}</p>}
        {erro && (
          <p role="alert" className="foto-error">
            {erro}
          </p>
        )}
      </div>
      {arquivo && (
        <RecorteFoto arquivo={arquivo} fechar={fecharRecorte} salvar={salvar} />
      )}
    </section>
  );
}
