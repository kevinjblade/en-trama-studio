"use client";
import { useState } from "react";
import { sources } from "@/lib/ecuador";
import { Modal, useLocale } from "./ui";

/** Places to look for material about Ecuador. */
export function Sources() {
  const { L } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button data-sources className="button secondary" onClick={() => setOpen(true)}>
        {L("Sources from Ecuador", "Fuentes del Ecuador")}
      </button>
      {open && (
        <Modal title={L("Sources from Ecuador", "Fuentes del Ecuador")} onClose={() => setOpen(false)}>
          <div className="modal-form">
            <p>
              {L(
                "They open in your browser. Save what you find with the En-Trama button there, or paste its link here.",
                "Se abren en tu navegador. Guarda allí lo que encuentres con el botón de En-Trama, o pega aquí su enlace.",
              )}
            </p>
            <ul className="sources">
              {sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.name}
                  </a>
                  <span>{L(s.en, s.es)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
    </>
  );
}
