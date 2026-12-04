import { useEditor, EditorContent, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextStyleKit } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import { useState, useEffect } from "react";

function corHex(value: string | undefined) {
  if (!value) return "#2563eb";
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  if (/^#[0-9a-f]{3}$/i.test(value))
    return (
      "#" +
      value
        .slice(1)
        .split("")
        .map((c) => c + c)
        .join("")
    );
  const rgb = value.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  return rgb
    ? "#" +
        rgb
          .slice(1)
          .map((c) => Math.min(255, Number(c)).toString(16).padStart(2, "0"))
          .join("")
    : "#2563eb";
}
export function EditorTexto({
  valor,
  onChange,
  disabled = false,
}: {
  valor: string;
  onChange: (html: string) => void;
  disabled?: boolean;
}) {
  const [link, setLink] = useState(""),
    [mostrarLink, setMostrarLink] = useState(false),
    [erro, setErro] = useState("");
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          protocols: ["http", "https", "mailto"],
          HTMLAttributes: { rel: "noopener noreferrer nofollow" },
        },
      }),
      TextStyleKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: valor,
    editable: !disabled,
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    editorProps: {
      attributes: {
        "aria-label": "Descrição formatada",
        role: "textbox",
        "aria-multiline": "true",
      },
    },
  });
  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);
  useEditorState({
    editor,
    selector: (ctx) => ({
      selection: ctx.editor?.state.selection.from,
      marks: ctx.editor?.state.storedMarks,
      doc: ctx.editor?.state.doc,
    }),
  });
  if (!editor) return <p>Carregando editor…</p>;
  const botao = (nome: string, acao: () => void, ativo = false) => (
    <button
      type="button"
      disabled={disabled}
      aria-label={nome}
      aria-pressed={ativo}
      title={nome}
      onClick={acao}
    >
      {nome}
    </button>
  );
  return (
    <div className="rich-editor">
      <div
        className="editor-tools"
        role="group"
        aria-label="Formatação da descrição"
      >
        {botao(
          "Negrito",
          () => editor.chain().focus().toggleBold().run(),
          editor.isActive("bold"),
        )}
        {botao(
          "Itálico",
          () => editor.chain().focus().toggleItalic().run(),
          editor.isActive("italic"),
        )}
        {botao(
          "Sublinhado",
          () => editor.chain().focus().toggleUnderline().run(),
          editor.isActive("underline"),
        )}
        {botao(
          "Tachado",
          () => editor.chain().focus().toggleStrike().run(),
          editor.isActive("strike"),
        )}
        <label>
          Fonte
          <select
            disabled={disabled}
            aria-label="Fonte"
            value={(
              editor.getAttributes("textStyle").fontFamily || "Arial"
            ).replace(/["']/g, "")}
            onChange={(e) =>
              editor.chain().focus().setFontFamily(e.target.value).run()
            }
          >
            {["Arial", "Georgia", "Courier New"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Tamanho
          <select
            disabled={disabled}
            aria-label="Tamanho da fonte"
            value={editor.getAttributes("textStyle").fontSize || "16px"}
            onChange={(e) =>
              editor.chain().focus().setFontSize(e.target.value).run()
            }
          >
            {["12px", "14px", "16px", "18px", "24px", "32px"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Estilo
          <select
            disabled={disabled}
            aria-label="Estilo do texto"
            value={
              editor.isActive("heading")
                ? editor.getAttributes("heading").level
                : 0
            }
            onChange={(e) =>
              Number(e.target.value) === 0
                ? editor.chain().focus().setParagraph().run()
                : editor
                    .chain()
                    .focus()
                    .setHeading({ level: Number(e.target.value) as 1 | 2 | 3 })
                    .run()
            }
          >
            <option value="0">Parágrafo</option>
            <option value="1">Título 1</option>
            <option value="2">Título 2</option>
            <option value="3">Título 3</option>
          </select>
        </label>
        <label>
          Cor
          <input
            disabled={disabled}
            type="color"
            aria-label="Cor do texto"
            value={corHex(editor.getAttributes("textStyle").color)}
            onChange={(e) =>
              editor.chain().focus().setColor(e.target.value).run()
            }
          />
        </label>
        {botao(
          "Marcadores",
          () => editor.chain().focus().toggleBulletList().run(),
          editor.isActive("bulletList"),
        )}
        {botao(
          "Numerada",
          () => editor.chain().focus().toggleOrderedList().run(),
          editor.isActive("orderedList"),
        )}
        {botao(
          "Link",
          () => {
            setMostrarLink((v) => !v);
            setLink(editor.getAttributes("link").href || "");
          },
          editor.isActive("link"),
        )}
        <label>
          Alinhamento
          <select
            disabled={disabled}
            aria-label="Alinhamento"
            value={
              editor.getAttributes("paragraph").textAlign ||
              editor.getAttributes("heading").textAlign ||
              "left"
            }
            onChange={(e) =>
              editor.chain().focus().setTextAlign(e.target.value).run()
            }
          >
            <option value="left">Esquerda</option>
            <option value="center">Centro</option>
            <option value="right">Direita</option>
            <option value="justify">Justificado</option>
          </select>
        </label>
        {botao("Desfazer", () => editor.chain().focus().undo().run())}
        {botao("Refazer", () => editor.chain().focus().redo().run())}
        {botao("Limpar formatação", () =>
          editor
            .chain()
            .focus()
            .unsetTextAlign()
            .clearNodes()
            .unsetAllMarks()
            .run(),
        )}
      </div>
      {mostrarLink && (
        <div className="editor-link">
          <label>
            Endereço do link
            <input
              type="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://…"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              try {
                const url = new URL(link);
                if (!["https:", "http:", "mailto:"].includes(url.protocol))
                  throw Error();
                editor
                  .chain()
                  .focus()
                  .extendMarkRange("link")
                  .setLink({ href: link })
                  .run();
                setMostrarLink(false);
                setErro("");
              } catch {
                setErro("Informe um link http, https ou mailto válido.");
              }
            }}
          >
            Aplicar link
          </button>
          <button
            type="button"
            onClick={() => {
              editor.chain().focus().unsetLink().run();
              setMostrarLink(false);
            }}
          >
            Remover link
          </button>
          {erro && <p role="alert">{erro}</p>}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
