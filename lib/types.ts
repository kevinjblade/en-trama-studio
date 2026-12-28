export type RefType =
  | "passage"
  | "website"
  | "article"
  | "image"
  | "video"
  | "pdf"
  | "audio"
  | "publication"
  | "other";
export type Reference = {
  id: string;
  title: string;
  url: string;
  type: RefType;
  description: string;
  notes: string;
  tags: string[];
  projectIds: string[];
  collectionIds: string[];
  favorite: boolean;
  createdAt: string;
  author: string;
  source: string;
  /** Names of files kept in the Files folder: a picture to show, and the document itself. */
  image?: string;
  /** The person removed the picture, so none is fetched again. */
  noImage?: boolean;
  file?: string;
};
export type Project = {
  id: string;
  name: string;
  description: string;
  discipline: string;
  status: string;
  createdAt: string;
};
export type Collection = {
  id: string;
  name: string;
  description: string;
  referenceIds: string[];
  createdAt: string;
};
export type BoardNode = {
  canvasId?: string;
  referenceId?: string;
  id: string;
  x: number;
  y: number;
  title: string;
  kind: "reference" | "concept" | "question" | "note" | "conclusion";
  body?: string;
  confidence?: Confidence;
  open?: string;
  /** Width of an item on the sheet of a piece. */
  w?: number;
  /** Missing on ideas made before version 1.3. */
  createdAt?: string;
};
export type Confidence = "tentative" | "likely" | "firm";
export type Stance = "supports" | "challenges" | "context";
export type BoardEdge = {
  canvasId?: string;
  id: string;
  from: string;
  to: string;
  label: string;
  /** Set on links into a conclusion. */
  stance?: Stance;
};
export type CanvasRecord = {
  id: string;
  name: string;
  projectId?: string;
  /** Other canvases joined into this one, and where each sits. */
  sources?: string[];
  layout?: Record<string, { x: number; y: number }>;
  /** Joined canvases shown as one small sheet. */
  folded?: string[];
  /** Set when this is the sheet of an artwork in progress instead of a research canvas. */
  piece?: Piece;
};
export type Piece = {
  look: "cloth" | "wall" | "page" | "darkroom";
  format: "wide" | "square" | "tall";
  medium: string;
  intent: string;
  palette: string[];
};
export type AppData = {
  canvases?: CanvasRecord[];
  boardTitle?: string;
  references: Reference[];
  projects: Project[];
  collections: Collection[];
  nodes: BoardNode[];
  edges: BoardEdge[];
};
export const emptyData: AppData = {
  references: [],
  projects: [],
  collections: [],
  nodes: [],
  edges: [],
};
