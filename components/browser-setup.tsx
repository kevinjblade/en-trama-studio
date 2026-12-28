"use client";
import { useEffect, useState } from "react";
import { useLocale } from "./ui";

/** Settings: connect the browser extension. */
export function BrowserSetup({ notify }: { notify: (s: string) => void }) {
  const { L, lang } = useLocale();
  const [state, setState] = useState<{ listening: boolean; lastSeen: number } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const read = () => void window.entrama?.browser().then(setState);
    read();
    return window.entrama?.onBrowser(read);
  }, []);
  if (!window.entrama || !state) return null;
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => notify(L("Copied", "Copiado")));
  return (
    <section className="browser">
      <div>
        <h2>{L("Your browser", "Tu navegador")}</h2>
        <p>
          {!state.listening
            ? L(
                "En-Trama cannot listen for the browser right now. Restart the app and try again.",
                "En-Trama no puede recibir datos del navegador ahora. Reinicia la aplicación e inténtalo de nuevo.",
              )
            : state.lastSeen
              ? `${L("Connected. Last contact", "Conectado. Último contacto")} ${new Date(state.lastSeen).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" })}.`
              : L(
                  "Save selected text, links, images, videos and pages without leaving Chrome or Edge.",
                  "Guarda texto seleccionado, enlaces, imágenes, videos y páginas sin salir de Chrome o Edge.",
                )}
        </p>
      </div>
      <button data-connect className="button secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {state.lastSeen ? L("Setup steps", "Pasos de instalación") : L("Connect", "Conectar")}
      </button>
      {open && (
        <ol>
          <li>
            {L("Open the extensions page. Copy its address into your browser:", "Abre la página de extensiones. Copia su dirección en tu navegador:")}{" "}
            <button className="text-button" onClick={() => copy("chrome://extensions")}>
              chrome://extensions
            </button>{" "}
            {L("or", "o")}{" "}
            <button className="text-button" onClick={() => copy("edge://extensions")}>
              edge://extensions
            </button>
          </li>
          <li>{L("Turn on Developer mode.", "Activa el Modo de desarrollador.")}</li>
          <li>
            {L("Drag the folder “Browser extension” onto that page.", "Arrastra la carpeta «Browser extension» a esa página.")}{" "}
            <button
              className="text-button"
              onClick={() =>
                window.entrama!.showExtension().catch(() => notify(L("The folder could not be prepared.", "No se pudo preparar la carpeta.")))
              }
            >
              {L("Show the folder", "Mostrar la carpeta")}
            </button>
          </li>
          <li>{L("Select text on any page and click Save to En-Trama.", "Selecciona texto en cualquier página y pulsa Guardar en En-Trama.")}</li>
        </ol>
      )}
    </section>
  );
}
