import { useEffect, useState } from "react";
import { shorten } from "@/lib/capture";
import { Art } from "./art";
import { Mark } from "./thumbs";

/** Tutorial step 1: a sample web page with the button that the browser extension shows on real ones. */
export function FieldNote({ lang, onCapture }: { lang: string; onCapture: (title: string, note: string) => void }) {
  const l = (a: string, b: string) => (lang === "es" ? b : a);
  const [picked, pick] = useState<{ text: string; x: number; y: number } | null>(null);
  function read() {
    const range = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null;
    const text = range?.toString().trim();
    if (!range || !text) return pick(null);
    const box = range.getBoundingClientRect();
    const page = document.querySelector(".field article")!.getBoundingClientRect();
    pick({ text, x: Math.max(0, Math.min(box.right, page.right - 200) - page.left), y: box.bottom - page.top + 8 });
  }
  useEffect(() => {
    const clear = () => !getSelection()?.toString().trim() && pick(null);
    document.addEventListener("selectionchange", clear);
    return () => document.removeEventListener("selectionchange", clear);
  }, []);
  return (
    <div className="field">
      <article onMouseUp={read} onKeyUp={read}>
        <Art slot="shore" />
        <small>{l("Sample field journal", "Diario de campo de ejemplo")}</small>
        <h1>{l("Listening at low tide", "Escuchar en bajamar")}</h1>
        <p>
          {l(
            "At 06:15 I put the recorder beside a row of mangroves. At first, the surf filled both channels.",
            "A las 06:15 coloqué la grabadora junto a los manglares. Al principio, el oleaje llenó ambos canales.",
          )}
        </p>
        <p
          data-passage
          role="button"
          tabIndex={0}
          onClick={(e) => {
            // One click is enough here. Dragging over any words works too.
            if (!getSelection()?.toString().trim()) getSelection()?.selectAllChildren(e.currentTarget);
            read();
          }}
          onKeyDown={(e) => e.key === "Enter" && getSelection()?.selectAllChildren(e.currentTarget)}
        >
          {l(
            "As the tide receded, I could hear the birds between the waves.",
            "Cuando bajó la marea, pude oír a las aves entre las olas.",
          )}
        </p>
        <p>
          {l(
            "Did the birds start singing, or did the water simply get quieter?",
            "¿Empezaron a cantar las aves o simplemente bajó el ruido del agua?",
          )}
        </p>
        {picked && (
          <button
            data-save-passage
            className="save-passage"
            style={{ left: picked.x, top: picked.y }}
            onMouseDown={(e) => e.preventDefault()}
            onMouseUp={(e) => e.stopPropagation()}
            onClick={() => onCapture(shorten(picked.text, 160), picked.text)}
          >
            <Mark small />
            {l("Save to En-Trama", "Guardar en En-Trama")}
          </button>
        )}
      </article>
      <aside>
        <h2>{l("Save while you read", "Guarda mientras lees")}</h2>
        <p>
          {l(
            "This is a practice page. In Chrome or Edge you can save selected text, links, images, videos and whole pages the same way.",
            "Esta es una página de práctica. En Chrome o Edge puedes guardar así texto, enlaces, imágenes, videos y páginas enteras.",
          )}
        </p>
        <p>
          {l(
            "Connect your browser in Settings when you finish the tutorial.",
            "Conecta tu navegador en Ajustes cuando termines el tutorial.",
          )}
        </p>
      </aside>
    </div>
  );
}
