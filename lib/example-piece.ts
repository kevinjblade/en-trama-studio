import type { AppData, BoardNode, Reference } from "./types";
import { arrangePiece } from "./piece";

/** A piece in progress, to open and take apart. Pictures and sounds were made for this app and say so. */
export function withExample(data: AppData, lang: "en" | "es", name: string, id: () => string): { data: AppData; board: string } {
  const L = (en: string, es: string) => (lang === "es" ? es : en);
  const now = new Date().toISOString();
  const board = id();
  const drawn = L("Illustration made with AI for this app", "Ilustración hecha con IA para esta aplicación");
  const made = L("Sound made with code for this app", "Sonido hecho con código para esta aplicación");
  const reference = (key: string, title: string, rest: Partial<Reference>): Reference => ({
    id: `example-${key}`,
    title,
    url: "",
    type: "image",
    description: "",
    notes: "",
    tags: [],
    projectIds: [],
    collectionIds: [],
    favorite: false,
    createdAt: now,
    author: "",
    source: "",
    ...rest,
  });
  const picture = (key: string, file: string, title: string) => reference(key, title, { image: `/art/ecuador/${file}.jpg`, author: drawn });
  const sound = (key: string, title: string) => reference(key, title, { type: "audio", file: `/art/piece/${key}.mp3`, author: made });
  const all = [
    picture("estuary", "estero", L("Salt estuary, Guayaquil", "Estero Salado, Guayaquil")),
    picture("river", "rio", L("The river", "El río")),
    picture("island", "santay", L("Santay Island", "Isla Santay")),
    picture("plastic", "plastico", L("What the water brings", "Lo que trae el agua")),
    picture("iguana", "iguana", L("Iguana", "Iguana")),
    sound("tide", L("Tide coming in", "Sube la marea")),
    sound("insects", L("Mangrove at night", "El manglar de noche")),
    sound("cord", L("One cord, struck", "Una cuerda, golpeada")),
  ];
  const have = new Set(data.references.map((r) => r.id));
  const node = (rest: Partial<BoardNode>): BoardNode => ({ id: id(), canvasId: board, x: 0, y: 0, title: "", kind: "reference", createdAt: now, ...rest });
  const nodes = [
    ...all.map((r) => node({ referenceId: r.id, title: r.title })),
    node({ kind: "question", title: L("Can a visitor hear the water rise before seeing it?", "¿Se puede oír subir el agua antes de verla?") }),
    node({ kind: "note", title: L("Twelve cords from the ceiling. Each one moves with the level of the river that day", "Doce cuerdas desde el techo. Cada una se mueve con el nivel del río ese día") }),
  ];
  const by = (key: string) => nodes.find((n) => n.referenceId === `example-${key}`)!.id;
  const tie = (from: string, to: string) => ({ id: id(), canvasId: board, from: by(from), to: by(to), label: L("related to", "relacionado con") });
  const next: AppData = {
    ...data,
    references: [...all.filter((r) => !have.has(r.id)), ...data.references],
    nodes: [...data.nodes, ...nodes],
    edges: [...data.edges, tie("estuary", "tide"), tie("island", "insects"), tie("plastic", "cord")],
    canvases: [
      {
        id: board,
        name,
        piece: {
          look: "cloth",
          format: "wide",
          medium: L("Sound installation, cotton cord and river water", "Instalación sonora, cuerda de algodón y agua de río"),
          intent: L("A room that rises and falls with the tide of the Guayas.", "Una sala que sube y baja con la marea del Guayas."),
          palette: [],
        },
      },
      ...(data.canvases || []),
    ],
  };
  return { data: arrangePiece(next, board), board };
}
