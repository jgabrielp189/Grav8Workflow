import { useEffect, useId, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Modal } from "./kanban/Modal";
import { prepararImagem, recortarFoto } from "./processarFoto";
import "./recorteFoto.css";
export function RecorteFoto({
  arquivo,
  fechar,
  salvar,
}: {
  arquivo: File;
  fechar: () => void;
  salvar: (blob: Blob) => Promise<void>;
}) {
  const [url, setUrl] = useState(""),
    [crop, setCrop] = useState({ x: 0, y: 0 }),
    [zoom, setZoom] = useState(1),
    [area, setArea] = useState<Area | null>(null),
    [erro, setErro] = useState(""),
    [busy, setBusy] = useState(false);
  const zoomId = useId();
  useEffect(() => {
    let active = true,
      owned: string | undefined;
    void prepararImagem(arquivo)
      .then((blob) => {
        if (!active) return;
        owned = URL.createObjectURL(blob);
        setUrl(owned);
      })
      .catch((e) => {
        if (active) setErro(e.message);
      });
    return () => {
      active = false;
      if (owned) URL.revokeObjectURL(owned);
    };
  }, [arquivo]);
  return (
    <Modal
      titulo="Ajustar foto"
      className="foto-crop-dialog"
      mostrarFechar={false}
      fechar={fechar}
      busy={busy}
    >
      <div className="foto-crop-body">
        <div
          className="foto-crop-preview"
          aria-label="Enquadramento da foto"
          aria-busy={!url || busy}
          inert={busy}
        >
          {url ? (
            <Cropper
              image={url}
              crop={crop}
              zoom={zoom}
              aspect={1}
              cropShape="round"
              showGrid={false}
              objectFit="cover"
              restrictPosition
              minZoom={1}
              maxZoom={3}
              zoomWithScroll={false}
              roundCropAreaPixels={false}
              onCropChange={setCrop}
              onZoomChange={(z) => setZoom(Math.max(1, Math.min(3, z)))}
              onCropComplete={(_, pixels) => setArea(pixels)}
              mediaProps={{
                alt: "Imagem para enquadrar",
                onError: () => {
                  setArea(null);
                  setErro("Não foi possível abrir a imagem.");
                },
              }}
              cropperProps={{ "aria-label": "Posicionar imagem", tabIndex: 0 }}
              style={{
                containerStyle: { pointerEvents: busy ? "none" : undefined },
              }}
            />
          ) : (
            <p role="status">
              {erro ? "Imagem indisponível." : "Preparando imagem…"}
            </p>
          )}
        </div>
        <div className="foto-crop-zoom">
          <label htmlFor={zoomId}>Zoom</label>
          <input
            id={zoomId}
            aria-label="Zoom"
            aria-valuetext={`${Math.round(zoom * 100)}%`}
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            disabled={busy || !url}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
          <output htmlFor={zoomId} aria-hidden="true">
            {Math.round(zoom * 100)}%
          </output>
        </div>
        {erro && (
          <p className="foto-crop-error" role="alert">
            {erro}
          </p>
        )}
        {busy && <p role="status">Salvando foto…</p>}
        <div className="foto-crop-actions">
          <button type="button" disabled={busy} onClick={fechar}>
            Cancelar
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={busy || !url || !area}
            onClick={async () => {
              if (!area) return;
              setBusy(true);
              setErro("");
              try {
                await salvar(await recortarFoto(url, area));
                fechar();
              } catch (e) {
                setErro((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Salvar
          </button>
        </div>
      </div>
    </Modal>
  );
}
