import type { AppData, BoardNode } from "./types";
import { emptyData } from "./types";
import spanish from "./es.json";

// The guided tutorial runs in its own practice workspace. Progress is read from that workspace.
export const lessonKey = "entrama-practice-v1";
export function practice(): AppData {
  const project = (id: string, name: string) => ({
    id,
    name,
    discipline: "",
    description: "",
    status: "Active",
    createdAt: new Date().toISOString(),
  });
  return {
    ...emptyData,
    projects: [
      project("sound", "Sound Atlas"),
      project("habitat", "Urban Ecology"),
    ],
    canvases: [{ id: "park", name: "Park habitats", projectId: "habitat" }],
    nodes: [
      {
        id: "birds",
        canvasId: "park",
        title: "Bird activity",
        kind: "concept",
        body: "Most calls start before sunrise.",
        x: 60,
        y: 60,
      },
    ],
  };
}
export const TOTAL = 9;
export function lesson(d: AppData) {
  const clip = d.references.find((r) => r.url.startsWith("https://example.org/tidal-notes"));
  const maps = d.canvases || [];
  const on = (canvas: string, test: (n: BoardNode) => boolean) => d.nodes.find((n) => n.canvasId === canvas && test(n));
  const options = maps.filter((b) => b.projectId === "sound");
  const src = options.find((b) => clip && on(b.id, (n) => n.referenceId === clip.id)) || options[0];
  const master = maps.find((b) => src && b.sources?.includes("park") && (b.id === src.id || b.sources.includes(src.id)));
  const question = src && on(src.id, (n) => n.kind === "question");
  const link =
    master &&
    d.edges.find((e) =>
      [
        [e.from, e.to],
        [e.to, e.from],
      ].some(([a, b]) => b === "birds" && on(src!.id, (n) => n.id === a && n.kind === "question")),
    );
  const answered = d.nodes.some(
    (n) => n.kind === "conclusion" && n.title.trim() && n.confidence && d.edges.some((e) => e.to === n.id),
  );
  const done = [
    clip,
    clip?.projectIds.includes("sound"),
    d.collections.some((c) => clip && c.referenceIds.includes(clip.id)),
    src,
    src && on(src.id, (n) => n.referenceId === clip?.id),
    question,
    master,
    link && link.label && !["related to", spanish["related to"]].includes(link.label),
    answered,
  ];
  const step = done.findIndex((x) => !x);
  return { clip, src, master, question, step: step < 0 ? TOTAL : step };
}

export function lessonSteps(lang: string) {
  const l = (a: string, b: string) => (lang === "es" ? b : a);
  return [
    [
      l("Save a passage from the web", "Guarda un fragmento de la web"),
      l(
        "Select the marked sentence and click Save to En-Trama. The same button appears in your own browser once you connect it.",
        "Selecciona la frase marcada y pulsa Guardar en En-Trama. El mismo botón aparece en tu navegador cuando lo conectas.",
      ),
    ],
    [
      l("Give it a project", "Asígnale un proyecto"),
      l("Open the passage, choose Sound Atlas under Project and save.", "Abre el fragmento, elige Sound Atlas en Proyecto y guarda."),
    ],
    [
      l("Make a collection", "Crea una colección"),
      l("Name it Shoreline and select your passage.", "Llámala Costa y selecciona tu fragmento."),
    ],
    [
      l("Create a canvas", "Crea un lienzo"),
      l("Name it Tides and choose Sound Atlas as its project.", "Llámalo Mareas y elige Sound Atlas como proyecto."),
    ],
    [
      l("Place the passage", "Coloca el fragmento"),
      l("Add your passage to the canvas.", "Añade tu fragmento al lienzo."),
    ],
    [
      l("Ask a question", "Haz una pregunta"),
      l("Add a question: “Does the tide mask birdsong?”", "Añade una pregunta: «¿La marea oculta el canto de las aves?»"),
    ],
    [
      l("Join two canvases", "Une dos lienzos"),
      l(
        "Every canvas has a round pointer. Drag yours onto Park habitats and both open side by side.",
        "Cada lienzo tiene un puntero redondo. Arrastra el tuyo hasta Park habitats y los dos se abren juntos.",
      ),
    ],
    [
      l("Link the question", "Enlaza la pregunta"),
      l(
        "Drag the ring under your question onto Bird activity, then say how they relate, for example “investigates”.",
        "Arrastra el aro que está bajo tu pregunta hasta Bird activity y escribe cómo se relacionan, por ejemplo «investiga».",
      ),
    ],
    [
      l("Reach a conclusion", "Llega a una conclusión"),
      l(
        "Choose the evidence, write your answer in one sentence and say how sure you are.",
        "Elige la evidencia, escribe tu respuesta en una frase y di qué tan seguro es.",
      ),
    ],
    [
      l("You went from a web page to a conclusion", "Fuiste de una página web a una conclusión"),
      l(
        "Your practice canvas is below. Open the conclusion to save it as a document, or go back to your own library.",
        "Tu lienzo de práctica está abajo. Abre la conclusión para guardarla como documento, o vuelve a tu biblioteca.",
      ),
    ],
  ];
}
