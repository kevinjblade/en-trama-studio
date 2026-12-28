import { useEffect } from "react";
import { TOTAL } from "@/lib/lesson";

// Only the active practice workspace mounts this guide. Real form state determines the next action.
export function useTutorial(
  enabled: boolean,
  step: number,
  lang: string,
  version: number,
  clipId?: string,
  sourceId?: string,
  questionId?: string,
) {
  useEffect(() => {
    if (!enabled) return;
    const text = (a: string, b: string) => (lang === "es" ? b : a);
    const root = document.querySelector<HTMLElement>("main[data-step]");
    if (!root) return;
    const tip = document.createElement("div");
    tip.className = "coach-tip";
    tip.id = "practice-instruction";
    tip.setAttribute("role", "status");
    const label = document.createElement("strong"),
      message = document.createElement("span");
    label.textContent = text(`Step ${step + 1} of ${TOTAL}`, `Paso ${step + 1} de ${TOTAL}`);
    tip.append(label, message);
    let target: HTMLElement | null = null,
      scheduled = 0,
      previous: string | null = null;
    const place = () => {
      if (!target || !target.isConnected) return;
      const box = target.getBoundingClientRect(),
        viewport = window.visualViewport;
      const top = viewport?.offsetTop || 0,
        bottom = top + (viewport?.height || innerHeight);
      tip.hidden = box.bottom < top || box.top > bottom;
      if (tip.hidden) return;
      const width = tip.offsetWidth,
        height = tip.offsetHeight;
      const center = box.left + box.width / 2;
      const left = Math.max(
        10,
        Math.min(innerWidth - width - 10, center - width / 2),
      );
      const below =
        box.bottom + height + 24 < bottom || box.top - height - 24 < top;
      tip.dataset.side = below ? "below" : "above";
      tip.style.left = left + "px";
      tip.style.top = (below ? box.bottom + 15 : box.top - height - 15) + "px";
      tip.style.setProperty(
        "--tail",
        Math.max(18, Math.min(width - 18, center - left)) + "px",
      );
    };
    function clear() {
      if (target) {
        target.removeAttribute("data-coach");
        if (previous === null) target.removeAttribute("aria-describedby");
        else target.setAttribute("aria-describedby", previous);
      }
      target = null;
      tip.remove();
    }
    function refresh() {
      const dialog = root!.querySelector<HTMLDialogElement>("dialog");
      const area = dialog || root!;
      const get = (selector: string) =>
        area.querySelector<HTMLElement>(selector);
      const val = (selector: string) =>
        (get(selector) as HTMLInputElement | null)?.value.trim();
      const controls = (selector: string) =>
        Array.from(area.querySelectorAll<HTMLElement>(selector));
      function light(
        el: HTMLElement | null | undefined,
        en: string,
        es: string,
      ) {
        if (!el) {
          if (dialog) el = get(".modal-head button");
          else el = get("[data-show-step]");
          en = dialog
            ? "Close this window to return to the lesson."
            : "Click here to return to this step.";
          es = dialog
            ? "Cierra esta ventana para volver a la guía."
            : "Pulsa aquí para volver a este paso.";
        }
        if (!el) {
          clear();
          return;
        }
        if (target !== el) {
          clear();
          target = el;
          previous = el.getAttribute("aria-describedby");
          el.setAttribute("data-coach", "on");
          el.setAttribute("aria-describedby", tip.id);
          (dialog || document.body).appendChild(tip);
          const r = el.getBoundingClientRect();
          if (
            r.top < 75 ||
            r.bottom > innerHeight - 200 ||
            dialog ||
            r.left < 0 ||
            r.right > innerWidth
          )
            el.scrollIntoView?.({
              block: "center",
              inline: "nearest",
              behavior: "instant",
            });
        }
        const instruction = text(en, es);
        if (message.textContent !== instruction)
          message.textContent = instruction;
        place();
      }
      const page: [string, string, string][] = [
        ["[data-passage]", "Select this sentence.", "Selecciona esta frase."],
        [`.reference-title[data-clip="${clipId}"]`, "Open the passage you saved.", "Abre el fragmento que guardaste."],
        ["[data-new-collection]", "Start a collection.", "Crea una colección."],
        ["[data-new-canvas]", "Create a canvas.", "Crea un lienzo."],
        ["[data-add-reference]", "Add your passage.", "Añade tu fragmento."],
        ["[data-add-item]", "Add a question.", "Añade una pregunta."],
        [
          `[data-board="${sourceId}"] .pin`,
          "Drag this pointer onto Park habitats.",
          "Arrastra este puntero hasta Park habitats.",
        ],
        [
          `[data-pin="${questionId}"]`,
          "Drag this ring onto Bird activity.",
          "Arrastra este aro hasta Bird activity.",
        ],
        ["[data-conclude]", "Start your conclusion.", "Empieza tu conclusión."],
      ];
      if (!dialog) {
        if (step === 0 && get("[data-save-passage]"))
          return light(get("[data-save-passage]"), "Save it.", "Guárdala.");
        if (step === 7 && get('[data-link~="birds"] input'))
          return light(
            get('[data-link~="birds"] input'),
            "Say how they relate, for example “investigates”, and press Enter.",
            "Escribe cómo se relacionan, por ejemplo «investiga», y pulsa Intro.",
          );
        if (step === 7 && get('[data-link~="birds"]'))
          return light(get('[data-link~="birds"]'), "Click the link's name to change it.", "Pulsa el nombre del enlace para cambiarlo.");
        if (step === 8 && get("[data-claim]")) {
          if (!get(".evidence li"))
            return light(get("[data-use]"), "Use this as evidence.", "Usa esto como evidencia.");
          if (!val("[data-claim]"))
            return light(
              get("[data-claim]"),
              "Write your answer in one sentence.",
              "Escribe tu respuesta en una frase.",
            );
          return light(get(".sure .segmented"), "Say how sure you are.", "Di qué tan seguro es.");
        }
        return light(get(page[step][0]), page[step][1], page[step][2]);
      }
      const save = get(".primary");
      if (step === 1 && get("[data-project-field]")) {
        if (val("[data-project-field]") !== "sound")
          return light(get("[data-project-field]"), "Choose Sound Atlas.", "Elige Sound Atlas.");
        return light(save, "Save the change.", "Guarda el cambio.");
      }
      if (step === 2 && get("[data-collection-name]") && !val("[data-collection-name]"))
        return light(
          get("[data-collection-name]"),
          "Type a name, for example Shoreline.",
          "Escribe un nombre, por ejemplo Costa.",
        );
      if ((step === 2 || step === 4) && get(".picks")) {
        const row = controls(".pick").find((el) => el.dataset.clip === clipId);
        if (!row)
          return light(
            get('input[type="search"]'),
            "Clear your filters to find the passage.",
            "Borra los filtros para ver el fragmento.",
          );
        if (row.getAttribute("aria-pressed") !== "true")
          return light(row, "Select your passage.", "Selecciona tu fragmento.");
        return step === 2
          ? light(save, "Create the collection.", "Crea la colección.")
          : light(save, "Place it on the canvas.", "Colócalo en el lienzo.");
      }
      if (step === 3 && get("[name=project]")) {
        if (!val("[name=name]"))
          return light(get("[name=name]"), "Name this canvas Tides.", "Escribe Mareas como nombre.");
        if (val("[name=project]") !== "sound")
          return light(get("[name=project]"), "Choose Sound Atlas.", "Elige Sound Atlas.");
        return light(save, "Create the canvas.", "Crea el lienzo.");
      }
      if (step === 5 && get("[name=kind]")) {
        if (val("[name=kind]") !== "question")
          return light(get("[name=kind]"), "Choose Question.", "Elige Pregunta.");
        if (!val("[name=title]"))
          return light(
            get("[name=title]"),
            "Try “Does the tide mask birdsong?”",
            "Prueba «¿La marea oculta el canto de las aves?»",
          );
        return light(save, "Add your question.", "Añade tu pregunta.");
      }
      light(null, "", "");
    }
    function queue() {
      cancelAnimationFrame(scheduled);
      scheduled = requestAnimationFrame(refresh);
    }
    const changes = new MutationObserver((entries) => {
      if (entries.some((e) => !tip.contains(e.target))) queue();
    });
    changes.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-pressed", "open", "disabled", "style"],
    });
    for (const event of ["input", "change", "click"])
      root.addEventListener(event, queue, true);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    queue();
    return () => {
      changes.disconnect();
      cancelAnimationFrame(scheduled);
      clear();
      for (const event of ["input", "change", "click"])
        root.removeEventListener(event, queue, true);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [enabled, step, lang, version, clipId, sourceId, questionId]);
}
