"use client";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Grid2X2,
  List,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import type {
  AppData,
  Reference,
  Project,
  Collection,
  RefType,
} from "@/lib/types";
import { emptyData } from "@/lib/types";
import { hasSamples, isOldSample, showcase, withNewSamples, withoutSamples } from "@/lib/showcase-data";
import {
  addFile,
  backupWorkspace,
  loadWorkspace,
  parseWorkspace,
  saveWorkspace,
  type Notice,
  type SaveState,
} from "@/lib/storage";
import { ask } from "@/lib/ask";
import { aboutFilm, filmOf } from "@/lib/film";
import { matches } from "@/lib/find";
import { referencesOn, since, type Span } from "@/lib/board";
import { usePreviews, useThumbnails, withSamplePictures } from "@/lib/thumbnails";
import { lesson, lessonKey, lessonSteps, practice, TOTAL } from "@/lib/lesson";
import { useWayBack } from "@/lib/way-back";
import { useTutorial } from "./tutorial";
import { FieldNote } from "@/components/field-note";
import { Art } from "@/components/art";
import { Belongs, Cover, Mark, Mosaic } from "@/components/thumbs";
import { Desk, PictureField, ReferenceCard, Shelves, views, type Picture, type View } from "@/components/library";
import { Sources } from "@/components/sources";
import { LookButton, LookChoices, type Theme } from "@/components/look";
import { savedSince, SpanSelect } from "@/components/span";
import { Storage } from "@/components/storage";
import { Clock, ClockChoices, clocks, type ClockStyle } from "@/components/clock";
import { lightAt, noon, Shutters, useMinute, Wall } from "@/components/wall";
import { Canvas, type DropPoint } from "@/components/canvas";
import { Pieces } from "@/components/pieces";
import { BrowserSetup } from "@/components/browser-setup";
import { Empty, id, Locale, Modal, Picks, TourHint, useLocale, type Language } from "@/components/ui";
import { addReferences, dropReferences, fileReference, fromTransfer, mergeCaptures, repeats, shorten, toReference, type Capture } from "@/lib/capture";

const pages = [
  "Overview",
  "My Library",
  "Projects",
  "Collections",
  "Canvas",
  "Pieces",
  "Connections",
  "Settings",
] as const;
type Page = (typeof pages)[number];

function stored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function readPractice(): AppData | null {
  try {
    return parseWorkspace(JSON.parse(stored(lessonKey) || "null"));
  } catch {
    return null;
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export default function Home() {
  const [lang, change] = useState<Language>("en");
  const [tour, setTour] = useState<boolean | null>(null);
  useEffect(() => {
    setTour(new URLSearchParams(location.search).get("walkthrough") === "1");
  }, []);
  useEffect(() => {
    const pref = stored("entrama-language");
    change(
      pref === "en" || pref === "es"
        ? pref
        : navigator.language.toLowerCase().startsWith("es")
          ? "es"
          : "en",
    );
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  function choose(value: Language) {
    change(value);
    remember("entrama-language", value);
  }
  return (
    <Locale.Provider value={lang}>
      {tour !== null && <Workspace choose={choose} tour={tour} />}
    </Locale.Provider>
  );
}
function Workspace({
  choose,
  tour,
}: {
  choose: (l: Language) => void;
  tour: boolean;
}) {
  const { t, lang, L, day } = useLocale();

  const [data, dispatch] = useState<AppData>(emptyData);
  const setData = (action: AppData | ((d: AppData) => AppData)) =>
    dispatch((previous) => {
      let next = typeof action === "function" ? action(previous) : action;
      if (!next.canvases) {
        const legacy = !!(
          next.nodes?.length ||
          next.edges?.length ||
          next.boardTitle
        );
        next = {
          ...next,
          canvases: legacy
            ? [{ id: "original", name: next.boardTitle || "En-Trama" }]
            : [],
          nodes: (next.nodes || []).map((n) => ({
            ...n,
            canvasId: "original",
          })),
          edges: (next.edges || []).map((e) => ({
            ...e,
            canvasId: "original",
          })),
        };
      }
      const memberships = new Map<string, string[]>();
      for (const c of next.collections)
        for (const rid of c.referenceIds ?? [])
          memberships.set(rid, [...(memberships.get(rid) ?? []), c.id]);
      return {
        ...next,
        references: next.references.map((r) => ({
          ...r,
          collectionIds: memberships.get(r.id) ?? [],
        })),
      };
    });
  const [taken, take] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [learned, setLearned] = useState(0);
  const [paused, pause] = useState(false);
  const [focusVersion, refocus] = useState(0);
  const [notice, setNotice] = useState<Notice>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [page, setPage] = useState<Page>("Overview");
  const [canvasId, selectCanvas] = useState("");
  const [visit, revisit] = useState(0); // choosing Canvas again leads back to the list
  const [projectId, selectProject] = useState("");
  const currentProject =
    page === "Projects"
      ? data.projects.find((p) => p.id === projectId)
      : undefined;
  const [selectedCollectionId, setSelectedCollectionId] = useState<
    string | null
  >(null);
  const currentCollection =
    page === "Collections"
      ? data.collections.find((c) => c.id === selectedCollectionId)
      : undefined;
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("desk");
  const [modal, setModal] = useState<
    "reference" | "project" | "collection" | null
  >(null);
  const [editing, setEditing] = useState<Reference | null>(null);
  const [favorites, setFavorites] = useState(false);
  const [kind, setKind] = useState("");
  const [inProject, setInProject] = useState("");
  const [span, setSpan] = useState<Span>(""); // in My Library
  const [lately, setLately] = useState<Span>(""); // on Overview
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [theme, setTheme] = useState<Theme>("system");
  const [sun, setSun] = useState(true);
  const [design, show] = useState<ClockStyle>("day");
  const setDesign = (c: ClockStyle) => {
    show(c);
    remember("entrama-clock", c);
  };
  const look = {
    theme,
    sun,
    setTheme: (x: Theme) => {
      setTheme(x);
      remember("entrama-theme", x);
    },
    setSun: (on: boolean) => {
      setSun(on);
      remember("entrama-sun", on ? "on" : "off");
    },
  };
  const [thumbnails, setThumbnails] = useState(true);
  usePreviews(loaded && !tour, data, setData);
  useThumbnails(loaded && !tour && thumbnails, data, setData);
  const searchBox = useRef<HTMLInputElement>(null);
  const [mac, setMac] = useState(false);

  function go(next: Page) {
    if (next !== "My Library") setQuery(""); // only the library shows search results
    setPage(next);
    selectProject("");
    selectCanvas("");
    revisit((v) => v + 1);
    setSelectedCollectionId(null);
  }
  function showProject(id: string) {
    setQuery("");
    setPage("Projects");
    selectProject(id);
  }
  function showCollection(id: string) {
    setQuery("");
    setPage("Collections");
    setSelectedCollectionId(id);
  }
  const area = useRef<HTMLElement>(null);
  const first = useRef<(() => boolean) | null>(null);
  const way = useWayBack({
    place: {
      page,
      project: currentProject?.id || "",
      collection: currentCollection?.id || "",
      canvas: page === "Canvas" || page === "Pieces" ? canvasId : "",
    },
    query,
    area,
    first,
    exists: (p) =>
      (!p.project || data.projects.some((x) => x.id === p.project)) &&
      (!p.collection || data.collections.some((x) => x.id === p.collection)) &&
      (!p.canvas || !!data.canvases?.some((x) => x.id === p.canvas)),
    show: (p) => {
      setQuery(p.query);
      setPage(p.page as Page);
      selectProject(p.project);
      setSelectedCollectionId(p.collection || null);
      selectCanvas(p.canvas);
    },
  });
  useEffect(() => {
    // The pictures of a long library are not needed on the next page.
    const later = setTimeout(() => window.entrama?.letGo(), 1500);
    return () => clearTimeout(later);
  }, [page]);
  function openReference(r: Reference) {
    setEditing(r);
    setModal("reference");
  }
  function closeModal() {
    setModal(null);
    setEditing(null);
  }

  useEffect(() => {
    setMac(/mac/i.test(navigator.platform));
    const saved = stored("entrama-theme");
    if (saved === "light" || saved === "dark") setTheme(saved);
    setThumbnails(stored("entrama-thumbnails") !== "off");
    setSun(stored("entrama-sun") !== "off");
    const face = clocks.find((c) => c === stored("entrama-clock"));
    if (face) show(face);
    const seen = views.find((v) => v === stored("entrama-view"));
    if (seen) setView(seen);
    const find = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchBox.current?.focus();
        searchBox.current?.select();
      }
    };
    window.addEventListener("keydown", find);
    const stop = () => window.removeEventListener("keydown", find);
    const progress = readPractice();
    if (tour) {
      setData(progress ?? practice());
      setLoaded(true);
      return stop;
    }
    if (progress) setLearned(lesson(progress).step);
    loadWorkspace(showcase(lang))
      .then((result) => {
        setData(withSamplePictures(result.data));
        setNotice(result.notice);
        setLoaded(true);
      })
      // Stay unloaded: autosave must never run over data we could not read.
      .catch(() => setSaveState("failed"));
    return stop;
  }, []);
  useEffect(() => {
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    if (!loaded) return;
    if (tour) remember(lessonKey, JSON.stringify(data));
    else
      void saveWorkspace(data).then((state) => {
        setSaveState(state);
        // The browser's copy goes only once the workspace file holds the item.
        if (state === "saved" && taken.length) {
          void window.entrama?.inboxDone(taken);
          take((all) => all.filter((x) => !taken.includes(x)));
        }
      });
  }, [data, loaded]);

  // Items from the browser
  const met = useRef(new Set<string>());
  useEffect(() => {
    if (!loaded || tour || !window.entrama) return;
    const collect = async () => {
      const list = await window.entrama!.inbox();
      if (!list.length) return;
      setData((d) => mergeCaptures(d, list));
      take((all) => Array.from(new Set([...all, ...list.map((c) => c.id)])));
      const fresh = list.filter((c) => !c.undo && !met.current.has(c.id));
      list.forEach((c) => met.current.add(c.id));
      if (fresh.length)
        notify(
          fresh.length === 1
            ? `${L("Saved from your browser", "Guardado desde tu navegador")}: ${shorten(fresh[0].title || fresh[0].text || fresh[0].url || "", 60)}`
            : L(`${fresh.length} items saved from your browser`, `${fresh.length} elementos guardados desde tu navegador`),
        );
    };
    void collect();
    return window.entrama.onInbox(() => void collect());
  }, [loaded, lang]);
  useEffect(() => {
    if (!loaded || tour) return;
    void window.entrama?.setTargets([
      ...data.projects.map((p) => ({ id: `p:${p.id}`, name: p.name })),
      ...(data.canvases || []).map((b) => ({ id: `c:${b.id}`, name: `${b.name} (${b.piece ? L("piece", "obra") : L("canvas", "lienzo")})` })),
    ]);
  }, [loaded, data.projects, data.canvases, lang]);

  // Dropping and pasting anywhere in the window
  const dropPoint = useRef<DropPoint | null>(null);
  const [dropping, setDropping] = useState(false);
  async function add(files: File[], capture?: Capture, spot?: { x: number; y: number }) {
    const place = dropPoint.current?.(spot) || undefined;
    const address = capture?.url;
    if (capture && address && filmOf(address)) {
      capture = { ...capture, type: "video" };
      // Turning thumbnails off means that the app visits no links on its own.
      const about = !capture.title && thumbnails && (await aboutFilm(address));
      capture = { ...capture, title: capture.title || (about && about.title) || `Video, ${filmOf(address)!.site}`, author: (about && about.author) || "" };
    }
    const list: Reference[] = capture ? [toReference(capture)] : [];
    let missed = 0;
    if (files.length) notify(L("Adding files…", "Añadiendo archivos…"));
    for (const file of files) {
      try {
        const { stored } = await addFile(file);
        list.push(
          fileReference(/^image\.png$/i.test(file.name) ? L("Pasted picture.png", "Imagen pegada.png") : file.name, stored),
        );
      } catch {
        missed++;
      }
    }
    if (list.length) setData((d) => addReferences(d, list, { projectId: currentProject?.id, ...place }));
    notify(
      missed
        ? L(`${missed} could not be added. Folders and very large files are skipped.`, `No se pudieron añadir: ${missed}. Se omiten carpetas y archivos muy grandes.`)
        : place
          ? page === "Pieces"
            ? L("Added to this piece", "Añadido a esta obra")
            : L("Added to this canvas", "Añadido a este lienzo")
          : list.length === 1
            ? t("Reference saved to your library")
            : L(`${list.length} files added to your library`, `${list.length} archivos añadidos a tu biblioteca`),
    );
  }
  useEffect(() => {
    if (!loaded || tour) return;
    let own = false; // something dragged from inside the app
    const field = (e: Event) => !!(e.target as Element | null)?.closest?.("input, textarea, select, dialog");
    const usable = (e: DragEvent) =>
      !own &&
      !document.querySelector("dialog[open]") &&
      Array.from(e.dataTransfer?.types || []).some((k) => ["Files", "text/uri-list", "text/plain"].includes(k)) &&
      (!field(e) || e.dataTransfer!.types.includes("Files"));
    const begin = () => void (own = true);
    const end = () => {
      own = false;
      setDropping(false);
    };
    const over = (e: DragEvent) => {
      if (!usable(e)) return setDropping(false);
      e.preventDefault();
      e.dataTransfer!.dropEffect = "copy";
      setDropping(true);
    };
    const leave = (e: DragEvent) => !e.relatedTarget && setDropping(false);
    const receive = (t: DataTransfer, spot?: { x: number; y: number }) => {
      const { files, capture } = fromTransfer(t);
      if (files.length || capture) void act.current(files, capture, spot);
    };
    const drop = (e: DragEvent) => {
      const wanted = usable(e);
      end();
      if (!wanted) return;
      e.preventDefault();
      receive(e.dataTransfer!, { x: e.clientX, y: e.clientY });
    };
    const paste = (e: ClipboardEvent) => {
      if (field(e) || document.querySelector("dialog[open]") || !e.clipboardData) return;
      e.preventDefault();
      receive(e.clipboardData);
    };
    const all: [string, any][] = [
      ["dragstart", begin],
      ["dragend", end],
      ["dragover", over],
      ["dragleave", leave],
      ["drop", drop],
      ["paste", paste],
    ];
    all.forEach(([k, f]) => window.addEventListener(k, f));
    return () => all.forEach(([k, f]) => window.removeEventListener(k, f));
  }, [loaded, lang]);
  const act = useRef(add);
  act.current = add;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fade = (after: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), after);
  };
  const notify = (text: string, undo?: () => void) => {
    setToast({ text, undo });
    fade(undo ? 12000 : 3200);
  };
  const anytime = useMemo(() => {
    return data.references.filter(
      (r) =>
        (!favorites || r.favorite) &&
        (!kind || r.type === kind) &&
        (!inProject ||
          (inProject === "none"
            ? !r.projectIds.length
            : r.projectIds.includes(inProject))) &&
        matches([r.title, r.description, r.notes, r.author, r.source, ...r.tags].join(" "), query),
    );
  }, [data.references, query, favorites, kind, inProject]);
  const from = since(span);
  const filtered = useMemo(() => anytime.filter((r) => savedSince(r, from)), [anytime, from]);
  const filtering = !!(query.trim() || favorites || kind || inProject || span);
  const recent = data.references.filter((r) => savedSince(r, since(lately)));
  const updateRef = (r: Reference) => {
    setData((d) => ({
      ...d,
      references: editing
        ? d.references.map((x) => (x.id === r.id ? r : x))
        : [r, ...d.references],
    }));
    closeModal();
    notify(
      editing ? t("Reference updated") : t("Reference saved to your library"),
    );
  };
  const addProject = (p: Project) => {
    setData((d) => ({ ...d, projects: [p, ...d.projects] }));
    closeModal();
    notify(t("Project created"));
  };
  const addCollection = (c: Collection) => {
    setData((d) => ({ ...d, collections: [c, ...d.collections] }));
    closeModal();
    showCollection(c.id);
    notify(t("Collection created"));
  };
  const removeRef = async (rid: string) => {
    const item = data.references.find((r) => r.id === rid);
    if (
      !item ||
      !(await ask(
        L(
          `Delete “${item.title}” from your library, collections and canvases? This cannot be undone.`,
          `¿Eliminar «${item.title}» de tu biblioteca, colecciones y lienzos? No se puede deshacer.`,
        ),
        t("Delete"),
      ))
    )
      return;
    setData((d) => dropReferences(d, (r) => r.id === rid));
    notify(t("Reference deleted"));
  };
  const removeProject = async (p: Project) => {
    if (
      !(await ask(
        t("Delete project “") +
          p.name +
          t("”? All references will stay in My Library."),
        t("Delete project"),
      ))
    )
      return;
    setData((d) => ({
      ...d,
      projects: d.projects.filter((x) => x.id !== p.id),
      canvases: d.canvases?.map((b) =>
        b.projectId === p.id ? { ...b, projectId: undefined } : b,
      ),
      references: d.references.map((r) => ({
        ...r,
        projectIds: r.projectIds.filter((i) => i !== p.id),
      })),
    }));
    if (inProject === p.id) setInProject("");
    notify(t("Project deleted"));
  };
  const toggleFavorite = (rid: string) =>
    setData((d) => ({
      ...d,
      references: d.references.map((r) =>
        r.id === rid ? { ...r, favorite: !r.favorite } : r,
      ),
    }));
  const toggleProject = (rid: string, pid: string) =>
    setData((d) => ({
      ...d,
      references: d.references.map((r) =>
        r.id === rid
          ? {
              ...r,
              projectIds: r.projectIds.includes(pid)
                ? r.projectIds.filter((i) => i !== pid)
                : [...r.projectIds, pid],
            }
          : r,
      ),
    }));

  /** The Canvas page shows research canvases only; pieces have their own page. */
  const research = useMemo(() => ({ ...data, canvases: data.canvases?.filter((b) => !b.piece) }), [data]);

  const samples = hasSamples(data);
  const oldSamples = samples && hasSamples(data, isOldSample);
  /** Swaps the whole workspace, but only once a copy of the current one is safe. */
  async function replaceWorkspace(next: AppData, reason: string, done: string) {
    if (!(await backupWorkspace(reason))) {
      notify(
        L(
          "Nothing was changed: a backup copy could not be saved first.",
          "No se cambió nada: no se pudo guardar antes una copia de seguridad.",
        ),
      );
      return;
    }
    setData(next);
    setQuery("");
    closeModal();
    notify(done);
  }
  async function restoreSamples() {
    if (
      await ask(
        L(
          "Replace everything in your workspace with the sample items? A backup copy is kept.",
          "¿Reemplazar todo tu espacio con los ejemplos? Se guarda una copia de seguridad.",
        ),
        L("Replace with samples", "Reemplazar con ejemplos"),
      )
    )
      await replaceWorkspace(
        showcase(lang),
        "before-samples",
        L("Sample items restored", "Ejemplos restaurados"),
      );
  }
  async function removeSamples() {
    if (
      !(await ask(
        L(
          "Remove the sample references, projects, collections and canvas? Your own items stay.",
          "¿Quitar las referencias, los proyectos, las colecciones y el lienzo de ejemplo? Lo tuyo se conserva.",
        ),
        L("Remove samples", "Quitar ejemplos"),
      ))
    )
      return;
    await replaceWorkspace(
      withoutSamples(data),
      "before-removing-samples",
      L("Sample items removed", "Ejemplos eliminados"),
    );
  }
  async function renewSamples() {
    if (
      await ask(
        L(
          "Replace the older samples with ones about Guayaquil and Galápagos? Your own items stay, and a backup copy is kept.",
          "¿Cambiar los ejemplos anteriores por otros sobre Guayaquil y Galápagos? Lo tuyo se conserva y se guarda una copia de seguridad.",
        ),
        L("Replace samples", "Cambiar ejemplos"),
      )
    )
      await replaceWorkspace(
        withNewSamples(data, lang),
        "before-new-samples",
        L("Samples about Guayaquil and Galápagos added", "Ejemplos sobre Guayaquil y Galápagos añadidos"),
      );
  }
  function exportWorkspace() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `en-trama-${new Date().toLocaleDateString("en-CA")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  async function importWorkspace(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    let next: AppData | null = null;
    try {
      next = parseWorkspace(JSON.parse(await file.text()));
    } catch {
      notify(t("Could not read this file"));
      return;
    } finally {
      input.value = "";
    }
    if (!next) {
      notify(t("Invalid workspace file"));
      return;
    }
    if (
      await ask(
        L(
          `Replace your workspace with this file? It holds ${next.references.length} references and ${next.projects.length} projects. A backup copy of your current workspace is kept.`,
          `¿Reemplazar tu espacio con este archivo? Contiene ${next.references.length} referencias y ${next.projects.length} proyectos. Se guarda una copia de seguridad del actual.`,
        ),
        t("Import"),
      )
    )
      await replaceWorkspace(next, "before-import", t("Workspace imported"));
  }

  const { step, clip, src, master, question } = lesson(data);
  const steps = lessonSteps(lang);
  useTutorial(
    tour && loaded && !paused && step < TOTAL,
    step,
    lang,
    focusVersion,
    clip?.id,
    src?.id,
    question?.id,
  );
  function showStep() {
    go(
      step === 0
        ? "Overview"
        : step === 1
          ? "My Library"
          : step === 2
            ? "Collections"
            : "Canvas",
    );
    selectCanvas((step === 4 || step === 5 ? src?.id : step >= 7 && master?.id) || "");
    setQuery("");
    setFavorites(false);
    setKind("");
    setInProject("");
    setSpan("");
    refocus((v) => v + 1);
  }
  useEffect(() => {
    if (!tour || !loaded) return;
    showStep();
    window.scrollTo(0, 0);
  }, [tour, loaded, step]);
  async function restartTour() {
    if (
      !(await ask(
        L(
          "Start the tutorial again? Your practice items are cleared. Your library is not affected.",
          "¿Empezar el tutorial de nuevo? Se borra la práctica. Tu biblioteca no cambia.",
        ),
        L("Start again", "Empezar de nuevo"),
      ))
    )
      return;
    pause(false);
    closeModal();
    setData(practice());
    showStep();
    go("Overview");
  }
  function launchTour(on: boolean) {
    const url = new URL(location.href);
    url.searchParams.set("walkthrough", on ? "1" : "0");
    location.assign(url.href);
  }
  const learnText =
    learned === TOTAL
      ? L("Review tutorial", "Repasar tutorial")
      : learned
        ? L(
            `Resume tutorial, step ${learned + 1} of ${TOTAL}`,
            `Continuar tutorial, paso ${learned + 1} de ${TOTAL}`,
          )
        : L("Start tutorial", "Iniciar tutorial");

  const count = (n: number, en: string, ens: string, es: string, ess: string) =>
    `${n} ${n === 1 ? L(en, es) : L(ens, ess)}`;
  const nRefs = (n: number) =>
    count(n, "reference", "references", "referencia", "referencias");
  const members = (c: Collection) =>
    c.referenceIds
      .map((i) => data.references.find((r) => r.id === i))
      .filter((r): r is Reference => !!r);
  const now = useMinute();
  const light = page === "Overview" ? (sun ? lightAt(now) : noon) : null;
  const standing = [
    now.toLocaleDateString(lang, { weekday: "long", day: "numeric", month: "long" }),
    data.references.length
      ? L(
          `${nRefs(data.references.length)} across ${count(data.projects.length, "project", "projects", "", "")}`,
          `${nRefs(data.references.length)} en ${count(data.projects.length, "", "", "proyecto", "proyectos")}`,
        )
      : "",
  ]
    .filter(Boolean)
    .map((words, i) => (
      <span key={i}>
        {i > 0 && <i>. </i>}
        {words}
      </span>
    ));
  const card = (r: Reference) => (
    <ReferenceCard
      key={r.id}
      r={r}
      projects={data.projects}
      onEdit={() => openReference(r)}
      onFav={() => toggleFavorite(r.id)}
      onDelete={() => removeRef(r.id)}
    />
  );
  const welcome = !tour && !learned && (
    <section className="welcome">
      <h2>{L("Learn it by answering one small question", "Aprende respondiendo una pequeña pregunta")}</h2>
      <p>
        {L(
          "Nine short steps, from saving a passage to writing a conclusion. They stay separate from your library.",
          "Nueve pasos cortos, desde guardar un fragmento hasta escribir una conclusión. Van aparte de tu biblioteca.",
        )}
      </p>
      <button className="button primary" onClick={() => launchTour(true)}>
        {learnText}
      </button>
    </section>
  );
  const groups = [
    {
      name: t("Projects"),
      items: data.projects.map((p) => ({ id: p.id, name: p.name, size: data.references.filter((r) => r.projectIds.includes(p.id)).length })),
      open: showProject,
      all: () => go("Projects"),
      create: () => setModal("project"),
      start: t("New project"),
    },
    {
      name: t("Collections"),
      items: data.collections.map((c) => ({ id: c.id, name: c.name, size: members(c).length })),
      open: showCollection,
      all: () => go("Collections"),
      create: () => setModal("collection"),
      start: t("Create a collection"),
    },
    {
      name: L("Canvases", "Lienzos"),
      items: (data.canvases || []).filter((b) => !b.piece).map((b) => ({ id: b.id, name: b.name, size: referencesOn(data, b).length })),
      open: (key: string) => {
        go("Canvas");
        selectCanvas(key);
      },
      all: () => go("Canvas"),
      create: () => go("Canvas"),
      start: t("Open canvas"),
    },
    {
      name: t("Pieces"),
      items: (data.canvases || []).filter((b) => b.piece).map((b) => ({ id: b.id, name: b.name, size: data.nodes.filter((n) => n.canvasId === b.id).length })),
      open: (key: string) => {
        go("Pieces");
        selectCanvas(key);
      },
      all: () => go("Pieces"),
      create: () => go("Pieces"),
      start: L("Start a piece", "Empezar una obra"),
    },
  ];
  const desktop = typeof window !== "undefined" && !!window.entrama;
  const saveText =
    saveState === "failed"
      ? L("Changes are not being saved", "Los cambios no se están guardando")
      : L("Saved on this computer", "Guardado en este equipo");

  return (
    <TourHint.Provider
      value={tour && !paused && step < TOTAL ? steps[step][1] : ""}
    >
      <main className="app" data-step={tour ? step : undefined}>
        <aside className="sidebar">
          <div className="brand">
            <Mark />
            <strong>
              En-Trama{" "}
              <br />
              Studio
            </strong>
          </div>
          <nav>
            {pages.map((name) => (
              <button
                key={name}
                className="nav-item"
                aria-current={page === name ? "page" : undefined}
                onClick={() => go(name)}
              >
                {t(name)}
              </button>
            ))}
          </nav>
          <div className="sidebar-foot">
            {!tour && (
              <button className="learn" onClick={() => launchTour(true)}>
                {learnText}
              </button>
            )}
            <p className={"save-state " + saveState} role="status">
              {tour ? L("Practice workspace", "Espacio de práctica") : saveText}
            </p>
          </div>
        </aside>
        <section className="main-area" style={light?.style} ref={area} onScroll={(e) => way.scrolled(e.currentTarget.scrollTop)}>
          <header className="topbar">
            <button
              type="button"
              data-back
              className="button secondary"
              disabled={!way.able}
              title={`${L("Go back", "Volver atrás")} (${mac ? "⌘[" : L("Alt+Left arrow", "Alt+flecha izquierda")})`}
              onClick={way.back}
            >
              <ArrowLeft size={16} aria-hidden="true" /> <span>{L("Back", "Atrás")}</span>
            </button>
            <label className="global-search">
              <Search size={17} aria-hidden="true" />
              <input
                ref={searchBox}
                type="search"
                value={query}
                aria-label={L("Search your library", "Buscar en tu biblioteca")}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (page !== "My Library") go("My Library");
                }}
                placeholder={L(
                  "Search your library",
                  "Buscar en tu biblioteca",
                )}
              />
              <kbd>{mac ? "⌘K" : "Ctrl K"}</kbd>
            </label>
            <div
              className="segmented"
              role="group"
              aria-label={L("Language", "Idioma")}
            >
              <button
                lang="en"
                aria-pressed={lang === "en"}
                title="English"
                onClick={() => choose("en")}
              >
                EN
              </button>
              <button
                lang="es"
                aria-pressed={lang === "es"}
                title="Español"
                onClick={() => choose("es")}
              >
                ES
              </button>
            </div>
            <LookButton {...look} design={design} setDesign={setDesign} />
            <button
              className="button primary"
              disabled={!loaded}
              title={t("Add reference")}
              onClick={() => setModal("reference")}
            >
              <Plus size={16} /> <span>{t("Add reference")}</span>
            </button>
          </header>
          {tour && step === 0 && page === "Overview" ? (
            <FieldNote
              key={lang + focusVersion}
              lang={lang}
              onCapture={(title, note) =>
                setData((d) => ({
                  ...d,
                  references: [
                    {
                      id: id(),
                      title,
                      url: "https://example.org/tidal-notes",
                      type: "passage",
                      description: "",
                      notes: note,
                      tags: [],
                      projectIds: [],
                      collectionIds: [],
                      favorite: false,
                      createdAt: new Date().toISOString(),
                      author: "",
                      source: "example.org",
                      image: "/art/shore.jpg",
                    },
                    ...d.references,
                  ],
                }))
              }
            />
          ) : (
            <div className={"content" + (page === "Canvas" || page === "Pieces" ? " wide" : light ? " wall" : "")}>
              {light && sun && <Shutters angle={light.angle} />}
              {tour && step === TOTAL && page === "Canvas" && (
                <div className="finale">
                  <Art slot="finale" />
                  <div>
                    <h1>{steps[TOTAL][0]}</h1>
                    <p>{steps[TOTAL][1]}</p>
                    <button
                      className="button primary"
                      onClick={() => launchTour(false)}
                    >
                      {L("Go to my library", "Ir a mi biblioteca")}
                    </button>
                  </div>
                </div>
              )}
              {notice && (
                <div className="notice" role="alert">
                  <p>
                    {notice === "restored-backup"
                      ? L(
                          "Your workspace file could not be read, so the latest backup was opened. The unreadable file was kept.",
                          "No se pudo leer el archivo de tu espacio, así que se abrió la última copia. El archivo dañado se conservó.",
                        )
                      : L(
                          "Your workspace could not be read and there was no backup to open. The unreadable copy was kept. You can import an exported file in Settings.",
                          "No se pudo leer tu espacio y no había copia para abrir. La copia dañada se conservó. Puedes importar un archivo exportado en Ajustes.",
                        )}
                  </p>
                  <button
                    className="button secondary small"
                    onClick={() => setNotice(null)}
                  >
                    {t("Close")}
                  </button>
                </div>
              )}
              {!currentProject && !currentCollection && page !== "Canvas" && page !== "Pieces" && (
                <div className="page-heading">
                  {light ? (
                    <Clock design={design} now={now} items={data.references} standing={standing} onOpen={openReference} />
                  ) : (
                    <h1>{t(page)}</h1>
                  )}
                  {(page === "Overview" || page === "Projects") && (
                    <div className="heading-tools">
                      <button
                        className="button secondary"
                        onClick={() => setModal("project")}
                      >
                        {t("New project")}
                      </button>
                      {light && !!data.references.length && (
                        <SpanSelect span={lately} setSpan={setLately} tally={(from) => data.references.filter((r) => savedSince(r, from)).length} />
                      )}
                    </div>
                  )}
                  {page === "Collections" && (
                    <button
                      data-new-collection
                      className="button secondary"
                      onClick={() => setModal("collection")}
                    >
                      {t("New collection")}
                    </button>
                  )}
                </div>
              )}
              {page === "Overview" && loaded && (
                <>
                  {!data.references.length && welcome}
                  {data.references.length ? (
                    <>
                      <Wall
                        items={recent.slice(0, 8)}
                        onOpen={openReference}
                        empty={
                          <p className="none">
                            {L("Nothing saved in this time.", "Nada guardado en este tiempo.")}{" "}
                            <button className="text-button" onClick={() => setLately("")}>
                              {L("Show all", "Mostrar todo")}
                            </button>
                          </p>
                        }
                      >
                        {samples && welcome}
                        {oldSamples && (
                          <section className="welcome">
                            <h2>{L("New samples, from Ecuador", "Ejemplos nuevos, de Ecuador")}</h2>
                            <p>
                              {L(
                                "Real sources about Guayaquil and Galápagos can take the place of the older samples. Your own items stay.",
                                "Fuentes reales sobre Guayaquil y Galápagos pueden ocupar el lugar de los ejemplos anteriores. Lo tuyo se conserva.",
                              )}
                            </p>
                            <button data-renew className="button secondary" onClick={renewSamples}>
                              {L("Replace samples", "Cambiar ejemplos")}
                            </button>
                          </section>
                        )}
                        {groups.map((g) => (
                          <section key={g.name}>
                            <h2>{g.name}</h2>
                            {g.items.slice(0, 5).map((x) => (
                              <button key={x.id} onClick={() => g.open(x.id)}>
                                <strong>{x.name}</strong>
                                <span>{x.size}</span>
                              </button>
                            ))}
                            {(g.items.length > 5 || !g.items.length) && (
                              <button className="text-button" onClick={g.items.length ? g.all : g.create}>
                                {g.items.length ? L(`All ${g.items.length}`, `Ver ${g.items.length}`) : g.start}
                              </button>
                            )}
                          </section>
                        ))}
                      </Wall>
                      {recent.length > 8 && (
                        <button
                          className="text-button see-all"
                          onClick={() => {
                            setSpan(lately);
                            go("My Library");
                          }}
                        >
                          {L("See all in My Library", "Ver todo en Mi biblioteca")}
                        </button>
                      )}
                      {!!data.projects.length && !!recent.length && (
                        <section className="membership">
                          <h2>{L("What belongs to which project", "Qué pertenece a cada proyecto")}</h2>
                          <Belongs
                            references={recent.slice(0, 10)}
                            projects={data.projects.slice(0, 6)}
                            onOpen={openReference}
                            onProject={showProject}
                            onToggle={toggleProject}
                          />
                        </section>
                      )}
                    </>
                  ) : (
                    <Empty
                      title={t("Your library is waiting")}
                      text={t(
                        "Save a reference to start building your knowledge base.",
                      )}
                      label={t("Add reference")}
                      action={() => setModal("reference")}
                    />
                  )}
                  {samples && (
                    <p className="sample-note">
                      {oldSamples
                        ? L("These include invented samples from an earlier version.", "Hay ejemplos inventados de una versión anterior.")
                        : L(
                            "The samples are real sources about Guayaquil and Galápagos. Their pictures are illustrations made with AI for this app, not taken from the sources.",
                            "Los ejemplos son fuentes reales sobre Guayaquil y Galápagos. Sus imágenes son ilustraciones hechas con IA para esta aplicación, no tomadas de las fuentes.",
                          )}{" "}
                      <button className="text-button" onClick={removeSamples}>
                        {L("Remove samples", "Quitar ejemplos")}
                      </button>
                    </p>
                  )}
                </>
              )}
              {page === "My Library" && (
                <>
                  <div className="library-toolbar">
                    <SpanSelect span={span} setSpan={setSpan} tally={(from) => anytime.filter((r) => savedSince(r, from)).length} />
                    <select
                      aria-label={t("Filter by type")}
                      value={kind}
                      onChange={(e) => setKind(e.target.value)}
                    >
                      <option value="">{t("All types")}</option>
                      {Array.from(
                        new Set(data.references.map((r) => r.type)),
                      ).map((k) => (
                        <option key={k} value={k}>
                          {t(k)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={L(
                        "Filter by project",
                        "Filtrar por proyecto",
                      )}
                      value={inProject}
                      onChange={(e) => setInProject(e.target.value)}
                    >
                      <option value="">
                        {L("All projects", "Todos los proyectos")}
                      </option>
                      <option value="none">{t("No project")}</option>
                      {data.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <button
                      className="toggle"
                      aria-pressed={favorites}
                      onClick={() => setFavorites(!favorites)}
                    >
                      <Star
                        size={15}
                        fill={favorites ? "currentColor" : "none"}
                      />{" "}
                      {t("Favorites")}
                    </button>
                    {desktop && !tour && (
                      <label className="button secondary upload-label">
                        {L("Add files", "Añadir archivos")}
                        <input
                          type="file"
                          multiple
                          data-files
                          onChange={(e) => {
                            void add(Array.from(e.currentTarget.files || []));
                            e.currentTarget.value = "";
                          }}
                        />
                      </label>
                    )}
                    {!tour && <Sources />}
                    <div className="shown">
                      <span className="tally">{nRefs(filtered.length)}</span>
                      <div className="segmented" role="group" aria-label={L("View", "Vista")}>
                        {views.map((v) => (
                          <button
                            key={v}
                            data-view={v}
                            aria-pressed={view === v}
                            onClick={() => {
                              setView(v);
                              remember("entrama-view", v);
                            }}
                          >
                            {
                              {
                                desk: L("Desk", "Mesa"),
                                sheet: L("Sheet", "Hoja"),
                                shelves: L("Shelves", "Estantes"),
                                list: L("List", "Lista"),
                              }[v]
                            }
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  {filtered.length === 0 ? (
                    <Empty
                      title={t("No references found")}
                      text={
                        filtering
                          ? L(
                              "Nothing matches your search and filters.",
                              "Nada coincide con tu búsqueda y tus filtros.",
                            )
                          : t(
                              "Save a reference to start building your knowledge base.",
                            )
                      }
                      label={
                        filtering
                          ? L("Clear filters", "Quitar filtros")
                          : t("Add reference")
                      }
                      action={() => {
                        if (!filtering) return setModal("reference");
                        setQuery("");
                        setKind("");
                        setInProject("");
                        setSpan("");
                        setFavorites(false);
                      }}
                    />
                  ) : (
                    {
                      desk: <Desk items={filtered} render={card} />,
                      sheet: <div className="sheet">{filtered.map(card)}</div>,
                      shelves: <Shelves items={filtered} projects={data.projects} render={card} onProject={showProject} />,
                      list: <div className="reference-list">{filtered.map(card)}</div>,
                    }[view]
                  )}
                </>
              )}
              {currentProject && (
                <ProjectView
                  key={currentProject.id}
                  project={currentProject}
                  data={data}
                  setData={setData}
                  close={() => selectProject("")}
                  open={openReference}
                  create={() => setModal("reference")}
                  remove={() => removeProject(currentProject)}
                />
              )}
              {page === "Projects" && !currentProject && (
                <div className="ledger">
                  {data.projects.map((p) => {
                    const inside = data.references.filter((r) =>
                      r.projectIds.includes(p.id),
                    );
                    return (
                      <button key={p.id} onClick={() => showProject(p.id)}>
                        <Mosaic items={inside} />
                        <span>
                          <strong>{p.name}</strong>
                          <em>{p.description || t("No description yet.")}</em>
                        </span>
                        <span>{p.discipline || t("Unclassified")}</span>
                        <span>{t(p.status)}</span>
                        <span>{nRefs(inside.length)}</span>
                      </button>
                    );
                  })}
                  {!data.projects.length && (
                    <Empty
                      title={t("No projects yet")}
                      text={t("Create a project to give your research a home.")}
                      label={t("New project")}
                      action={() => setModal("project")}
                    />
                  )}
                </div>
              )}
              {currentCollection && (
                <CollectionDetail
                  deleteRef={removeRef}
                  key={currentCollection.id}
                  open={openReference}
                  collection={currentCollection}
                  references={data.references}
                  onBack={() => setSelectedCollectionId(null)}
                  onUpdate={(updated: Collection) =>
                    setData((d) => ({
                      ...d,
                      collections: d.collections.map((c) =>
                        c.id === updated.id ? updated : c,
                      ),
                    }))
                  }
                  onDelete={() => {
                    setData((d) => ({
                      ...d,
                      collections: d.collections.filter(
                        (c) => c.id !== currentCollection.id,
                      ),
                    }));
                    setSelectedCollectionId(null);
                    notify(t("Collection deleted"));
                  }}
                  notify={notify}
                />
              )}
              {page === "Collections" && !currentCollection && (
                <div className="collection-grid">
                  {data.collections.map((c) => (
                    <button
                      key={c.id}
                      className="collection-card"
                      onClick={() => showCollection(c.id)}
                    >
                      <Mosaic items={members(c)} />
                      <strong>{c.name}</strong>
                      <span>{c.description}</span>
                      <small>{nRefs(members(c).length)}</small>
                    </button>
                  ))}
                  {!data.collections.length && (
                    <Empty
                      title={L("No collections yet", "Aún no hay colecciones")}
                      text={t(
                        "Bring related references together around a theme.",
                      )}
                      label={t("New collection")}
                      action={() => setModal("collection")}
                    />
                  )}
                </div>
              )}
              {page === "Canvas" && (
                <Canvas
                  key={tour ? step + "-" + focusVersion : visit}
                  selected={canvasId}
                  select={selectCanvas}
                  first={first}
                  dropPoint={dropPoint}
                  open={openReference}
                  data={research}
                  setData={setData}
                  notify={notify}
                />
              )}
              {page === "Pieces" && (
                <Pieces
                  key={visit}
                  selected={canvasId}
                  select={selectCanvas}
                  dropPoint={dropPoint}
                  open={openReference}
                  data={data}
                  setData={setData}
                  notify={notify}
                  addFiles={(files) => void add(files)}
                  addLink={(url) => void add([], { id: id(), kind: "link", type: "website", url })}
                />
              )}
              {page === "Connections" &&
                (data.edges.length === 0 ? (
                  <Empty
                    title={t("Your connections start here")}
                    text={t(
                      "Open Canvas to add ideas and connect them with labeled relationships.",
                    )}
                    label={t("Open canvas")}
                    action={() => go("Canvas")}
                  />
                ) : (
                  <ul className="connection-list">
                    {data.edges.map((e) => {
                      const name = (key: string) =>
                        data.nodes.find((n) => n.id === key)?.title ||
                        data.canvases?.find((b) => b.id === key)?.name ||
                        t("Node");
                      return (
                        <li key={e.id}>
                          <strong>{name(e.from)}</strong>
                          <i>{e.label}</i>
                          <strong>{name(e.to)}</strong>
                          <small>
                            {
                              data.canvases?.find((b) => b.id === e.canvasId)
                                ?.name
                            }
                          </small>
                        </li>
                      );
                    })}
                  </ul>
                ))}
              {page === "Settings" && (
                <div className="settings">
                  <LookChoices {...look} />
                  <section className="stacked">
                    <div>
                      <h2>{L("Clock on Overview", "Reloj de Inicio")}</h2>
                      <p>{L("Choose how it tells the time. You can change it whenever you like.", "Elige cómo da la hora. Puedes cambiarlo cuando quieras.")}</p>
                    </div>
                    <ClockChoices design={design} setDesign={setDesign} now={now} items={data.references} standing={standing} light={(sun ? lightAt(now) : noon).style} />
                  </section>
                  {tour ? (
                    <p className="version">
                      {L(
                        "Exit the tutorial to manage your own data.",
                        "Sal del tutorial para gestionar tus datos.",
                      )}
                    </p>
                  ) : (
                    <>
                      <BrowserSetup notify={notify} />
                      {desktop && (
                        <section>
                          <div>
                            <h2>{L("Website thumbnails", "Miniaturas de sitios web")}</h2>
                            <p>
                              {L(
                                "En-Trama visits each link you save to fetch its picture, or takes a screenshot when the site has none. It visits without your sign-ins.",
                                "En-Trama visita cada enlace que guardas para traer su imagen, o captura la página si el sitio no tiene. Lo visita sin tus sesiones iniciadas.",
                              )}
                            </p>
                          </div>
                          <div className="segmented" data-thumbnails>
                            {[true, false].map((on) => (
                              <button
                                key={String(on)}
                                aria-pressed={thumbnails === on}
                                onClick={() => {
                                  setThumbnails(on);
                                  remember("entrama-thumbnails", on ? "on" : "off");
                                }}
                              >
                                {on ? L("On", "Activadas") : L("Off", "Desactivadas")}
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                      <section>
                        <div>
                          <h2>{L("Tutorial", "Tutorial")}</h2>
                          <p>
                            {L(
                              "Nine short steps in a separate practice workspace.",
                              "Nueve pasos cortos en un espacio de práctica aparte.",
                            )}
                          </p>
                        </div>
                        <button
                          className="button secondary"
                          onClick={() => launchTour(true)}
                        >
                          {learnText}
                        </button>
                      </section>
                      <section>
                        <div>
                          <h2>{L("Your data", "Tus datos")}</h2>
                          <p>
                            {desktop
                              ? L(
                                  "Your work stays in a folder on this computer: one workspace file, recent backups, and your files and pictures. It is never uploaded.",
                                  "Tu trabajo se guarda en una carpeta de este equipo: el archivo del espacio, copias recientes, y tus archivos e imágenes. Nunca se sube a internet.",
                                )
                              : L(
                                  "Your work is saved in this browser. Export a copy to move or keep it.",
                                  "Tu trabajo se guarda en este navegador. Exporta una copia para moverlo o conservarlo.",
                                )}
                          </p>
                        </div>
                        {desktop && (
                          <button
                            className="button secondary"
                            onClick={() => window.entrama!.openDataFolder()}
                          >
                            {L("Open folder", "Abrir carpeta")}
                          </button>
                        )}
                      </section>
                      {desktop && <Storage />}
                      <section>
                        <div>
                          <h2>{t("Export workspace")}</h2>
                          <p>
                            {L(
                              "Saves your library and canvases as one JSON file. Added files and pictures stay in the data folder.",
                              "Guarda tu biblioteca y tus lienzos en un archivo JSON. Los archivos e imágenes quedan en la carpeta de datos.",
                            )}
                          </p>
                        </div>
                        <button
                          className="button secondary"
                          disabled={!loaded}
                          onClick={exportWorkspace}
                        >
                          {t("Export data")}
                        </button>
                      </section>
                      <section>
                        <div>
                          <h2>{t("Import workspace")}</h2>
                          <p>
                            {L(
                              "Replaces what you have now with an exported file. A backup is kept first.",
                              "Reemplaza lo que tienes con un archivo exportado. Antes se guarda una copia.",
                            )}
                          </p>
                        </div>
                        <label className="button secondary upload-label">
                          {t("Import")}
                          <input
                            type="file"
                            accept="application/json,.json"
                            disabled={!loaded}
                            onChange={(e) => importWorkspace(e.currentTarget)}
                          />
                        </label>
                      </section>
                      <section>
                        <div>
                          <h2>{L("Sample items", "Ejemplos")}</h2>
                          <p>
                            {L(
                              "Real sources about Guayaquil and Galápagos, for trying things out.",
                              "Fuentes reales sobre Guayaquil y Galápagos, para probar la aplicación.",
                            )}
                          </p>
                        </div>
                        <div className="pickbar">
                          {samples && (
                            <button
                              className="button secondary"
                              onClick={removeSamples}
                            >
                              {L("Remove samples", "Quitar ejemplos")}
                            </button>
                          )}
                          <button
                            className="button secondary"
                            disabled={!loaded}
                            onClick={restoreSamples}
                          >
                            {L("Restore samples", "Restaurar ejemplos")}
                          </button>
                        </div>
                      </section>
                    </>
                  )}
                  {desktop && (
                    <p className="version">
                      En-Trama Studio {window.entrama!.version}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          {tour && (
            <div className="trainer" aria-live="polite">
              <div className="train-progress" aria-hidden="true">
                {steps.slice(0, TOTAL).map((_, i) => (
                  <i
                    key={i}
                    className={i < step ? "done" : i === step ? "now" : ""}
                  />
                ))}
              </div>
              <div className="train-text">
                <strong>
                  {step < TOTAL && `${step + 1}. `}
                  {steps[step][0]}
                </strong>
                {step < TOTAL && <p>{steps[step][1]}</p>}
              </div>
              <div className="train-actions">
                <button
                  data-show-step
                  onClick={() => {
                    pause(false);
                    showStep();
                  }}
                >
                  {L("Show step", "Ver paso")}
                </button>
                <button onClick={() => pause(!paused)}>
                  {paused
                    ? L("Resume hints", "Reanudar pistas")
                    : L("Hide hints", "Ocultar pistas")}
                </button>
                <button onClick={restartTour}>
                  {L("Restart", "Reiniciar")}
                </button>
                <button onClick={() => launchTour(false)}>
                  {L("Exit", "Salir")}
                </button>
              </div>
            </div>
          )}
        </section>
        {modal && (
          <Modal
            title={
              modal === "reference"
                ? editing
                  ? t("Edit reference")
                  : t("Add a reference")
                : modal === "project"
                  ? t("Create a project")
                  : t("Create a collection")
            }
            onClose={closeModal}
          >
            <Form
              defaultProject={currentProject?.id}
              pictures={desktop && !tour}
              modal={modal}
              editing={editing}
              projects={data.projects}
              references={data.references}
              onReference={updateRef}
              onProject={addProject}
              onCollection={addCollection}
              onClose={closeModal}
            />
          </Modal>
        )}
        {dropping && (
          <div className="dropping">
            <p>{L("Drop to save it in En-Trama", "Suelta para guardarlo en En-Trama")}</p>
          </div>
        )}
        {toast && (
          <div className="toast" role="status" onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={() => fade(toast.undo ? 5000 : 1500)}>
            {toast.text}
            {toast.undo && (
              <button
                type="button"
                data-undo
                onClick={() => {
                  toast.undo!();
                  setToast(null);
                }}
              >
                {L("Undo", "Deshacer")}
              </button>
            )}
          </div>
        )}
      </main>
    </TourHint.Provider>
  );
}
type DetailProps = {
  deleteRef: (id: string) => void;
  collection: Collection;
  references: Reference[];
  onBack: () => void;
  onUpdate: (c: Collection) => void;
  onDelete: () => void;
  notify: (s: string) => void;
  open: (r: Reference) => void;
};
function CollectionDetail({
  deleteRef,
  collection: c,
  references,
  onBack,
  onUpdate,
  onDelete,
  notify,
  open,
}: DetailProps) {
  const { t, lang } = useLocale();
  const [mode, setMode] = useState(""),
    [selected, select] = useState<string[]>([]),
    [q, search] = useState(""),
    [list, setList] = useState(false);
  const ids = c.referenceIds,
    index = new Map(references.map((r) => [r.id, r]));
  const members = ids
    .map((i) => index.get(i))
    .filter((r): r is Reference => !!r);
  const visible = members.filter((r) =>
    matches([r.title, r.author, r.source, r.description, r.notes, ...r.tags].join(" "), q),
  );
  const close = () => setMode("");
  async function removeCollection() {
    if (
      await ask(
        t("Delete collection “") +
          c.name +
          t("”? All references will stay in My Library."),
        t("Delete collection"),
      )
    )
      onDelete();
  }
  return (
    <section className="curate">
      <button className="return" onClick={onBack}>
        {t("← All collections")}
      </button>
      <header>
        <div>
          <h1>{c.name}</h1>
          <p>{c.description}</p>
        </div>
        <div className="pickbar">
          <button className="delete-action" onClick={removeCollection}>
            <Trash2 size={15} /> {t("Delete collection")}
          </button>
          <button className="button secondary" onClick={() => setMode("edit")}>
            {t("Edit details")}
          </button>
          <button
            className="button primary"
            onClick={() => {
              select([]);
              setMode("add");
            }}
          >
            <Plus size={16} />
            {t("Add references")}
          </button>
        </div>
      </header>
      <div className="pickbar tools">
        <input
          type="search"
          placeholder={t("Search this collection…")}
          aria-label={t("Search this collection")}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <button
          aria-label={t("Grid view")}
          aria-pressed={!list}
          onClick={() => setList(false)}
        >
          <Grid2X2 size={17} />
        </button>
        <button
          aria-label={t("List view")}
          aria-pressed={list}
          onClick={() => setList(true)}
        >
          <List size={17} />
        </button>
      </div>
      <div className={"shelf " + (list ? "rows" : "")}>
        {visible.map((r) => (
          <article key={r.id}>
            <Cover r={r} />
            <div className="member-actions">
              <button className="delete-action" onClick={() => deleteRef(r.id)}>
                <Trash2 size={14} /> {t("Delete from library")}
              </button>
              <button
                aria-label={
                  t("Remove") + " " + r.title + " " + t("from collection")
                }
                title={t("Remove from collection")}
                onClick={() => {
                  onUpdate({
                    ...c,
                    referenceIds: ids.filter((i) => i !== r.id),
                  });
                  notify(t("Removed from collection · Kept in My Library"));
                }}
              >
                {t("Remove from collection")}
              </button>
            </div>
            <button className="readref" onClick={() => open(r)}>
              <strong>{r.title}</strong>
              <small>
                {[t(r.type), r.author || t(r.source)]
                  .filter(Boolean)
                  .join(", ")}
              </small>
              {!repeats(r.title, r.description || r.notes) && <p>{r.description || r.notes}</p>}
            </button>
            <footer>
              {r.tags.slice(0, 3).map((t, i) => (
                <span key={i}>{t}</span>
              ))}
              {/^https?:\/\//i.test(r.url) && (
                <a
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t("Visit") + " " + r.title}
                >
                  <ArrowUpRight size={17} />
                </a>
              )}
            </footer>
          </article>
        ))}
      </div>
      {!visible.length && (
        <p>
          {members.length
            ? t("No matching references.")
            : t("This collection is empty. Choose Add references to start.")}
        </p>
      )}
      {mode === "add" && (
        <Modal title={t("Add from My Library")} onClose={close}>
          <div className="modal-form">
            <Picks
              items={references.filter((r) => !ids.includes(r.id))}
              selected={selected}
              change={select}
            />
            <div className="modal-actions">
              <button className="button secondary" onClick={close}>
                {t("Cancel")}
              </button>
              <button
                disabled={!selected.length}
                className="button primary"
                onClick={() => {
                  onUpdate({ ...c, referenceIds: [...selected, ...ids] });
                  search("");
                  close();
                  notify(
                    lang === "es"
                      ? `Referencias añadidas a «${c.name}»: ${selected.length}`
                      : "Added " + selected.length + " to " + c.name,
                  );
                }}
              >
                {t("Add")} {selected.length}{" "}
                {selected.length === 1 ? t("reference") : t("references")}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {mode === "edit" && (
        <Modal title={t("Edit collection")} onClose={close}>
          <form
            className="modal-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              onUpdate({
                ...c,
                name: String(f.get("name")).trim(),
                description: String(f.get("description")),
              });
              close();
              notify(t("Collection saved"));
            }}
          >
            <label>
              {t("Name")}
              <input
                required
                pattern=".*\S.*"
                name="name"
                defaultValue={c.name}
              />
            </label>
            <label>
              {t("Description")}
              <textarea name="description" defaultValue={c.description} />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="remove"
                onClick={removeCollection}
              >
                {t("Delete collection")}
              </button>
              <button className="button primary">{t("Save changes")}</button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
function Form({
  defaultProject,
  pictures,
  modal,
  editing,
  projects,
  references,
  onReference,
  onProject,
  onCollection,
  onClose,
}: any) {
  const { t, lang } = useLocale();
  const [title, setTitle] = useState(editing?.title || "");
  const [url, setUrl] = useState(editing?.url || "");
  const [type, setType] = useState<RefType>(editing?.type || "website");
  const [description, setDescription] = useState(editing?.description || "");
  const [notes, setNotes] = useState(editing?.notes || "");
  const [tags, setTags] = useState(editing?.tags?.join(", ") || "");
  const [author, setAuthor] = useState(editing?.author || "");
  const [project, setProject] = useState(
    editing?.projectIds?.[0] || defaultProject || "",
  );
  const [name, setName] = useState("");
  const [discipline, setDiscipline] = useState("");
  const [status, setStatus] = useState("Active");
  const [selected, setSelected] = useState<string[]>([]);
  const [picture, setPicture] = useState<Picture>({ image: editing?.image, noImage: editing?.noImage });
  const [chosen, choose] = useState(false);
  const submit = (e: any) => {
    e.preventDefault();
    if (modal === "reference") {
      if (!title.trim()) return;
      if (url && !/^https?:\/\//i.test(url)) return;
      onReference({
        ...editing,
        // A new address gets a new thumbnail, unless one was just chosen.
        ...(!chosen && editing && url !== editing.url && type !== "image" && !editing.file ? { image: undefined } : picture),
        id: editing?.id || id(),
        title,
        url,
        type,
        description,
        notes,
        tags: tags
          .split(",")
          .map((x: string) => x.trim())
          .filter(Boolean),
        author,
        source: url
          ? new URL(url).hostname.replace(/^www\./, "")
          : editing && !editing.url
            ? editing.source
            : "Personal note",
        projectIds: Array.from(
          new Set([
            ...(project ? [project] : []),
            ...(editing?.projectIds?.slice(1) || []),
          ]),
        ),
        collectionIds: editing?.collectionIds || [],
        favorite: editing?.favorite || false,
        createdAt: editing?.createdAt || new Date().toISOString(),
      });
    } else if (modal === "project") {
      if (name.trim())
        onProject({
          id: id(),
          name,
          description,
          discipline,
          status,
          createdAt: new Date().toISOString(),
        });
    } else if (name.trim())
      onCollection({
        id: id(),
        name,
        description,
        referenceIds: selected,
        createdAt: new Date().toISOString(),
      });
  };
  return (
    <form className="modal-form" onSubmit={submit}>
      {modal === "reference" ? (
        <>
          <label>
            {t("Title")}
            <input
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("e.g. The Ecology of Listening")}
            />
          </label>
          <label>
            {t("Source URL")}
            {/^https?:\/\//i.test(url) && (
              <a className="visit" href={url} target="_blank" rel="noreferrer">
                {t("Open source")}
              </a>
            )}
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              type="url"
            />
          </label>
          {pictures && (
            <PictureField
              r={{ ...toReference({ id: "", url, title, type }), notes, file: editing?.file }}
              value={picture}
              onChange={(p) => {
                setPicture({ image: p.image, noImage: p.noImage });
                choose(true);
              }}
            />
          )}
          {window.entrama && (editing?.file || (editing?.type === "image" && picture.image && !picture.image.startsWith("/art/"))) && (
            <button
              type="button"
              data-open-file
              className="button secondary"
              onClick={() => window.entrama!.openFile(editing.file || picture.image)}
            >
              {lang === "es" ? "Abrir archivo" : "Open file"}
            </button>
          )}
          <div className="form-two">
            <label>
              {t("Resource type")}
              <select
                value={type}
                onChange={(e) => setType(e.target.value as RefType)}
              >
                {[
                  "website",
                  "passage",
                  "article",
                  "image",
                  "video",
                  "pdf",
                  "audio",
                  "publication",
                  "other",
                ].map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Author / creator")}
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder={t("Optional")}
              />
            </label>
          </div>
          <label>
            {t("Description")}
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("What is this resource about?")}
            />
          </label>
          <label>
            {t("Why did you save it?")}
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("Add context, relevance, questions, or ideas...")}
            />
          </label>
          <div className="form-two">
            <label>
              {t("Tags")}
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder={t("sound art, ecology, methods")}
              />
            </label>
            <label>
              {t("Project")}
              <select
                data-project-field
                value={project}
                onChange={(e) => setProject(e.target.value)}
              >
                <option value="">{t("No project")}</option>
                {projects.map((p: Project) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      ) : (
        <>
          <label>
            {t("Name")}
            <input
              data-collection-name
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                modal === "project"
                  ? t("e.g. Coastal sound research")
                  : t("e.g. Ecological listening")
              }
            />
          </label>
          <label>
            {t("Description")}
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("What is this space about?")}
            />
          </label>
          {modal === "project" ? (
            <div className="form-two">
              <label>
                {t("Discipline")}
                <input
                  value={discipline}
                  onChange={(e) => setDiscipline(e.target.value)}
                  placeholder={t("Art + science")}
                />
              </label>
              <label>
                {t("Status")}
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="Active">{t("Active")}</option>
                  <option value="On hold">{t("On hold")}</option>
                  <option value="Completed">{t("Completed")}</option>
                </select>
              </label>
            </div>
          ) : (
            <Picks
              items={references}
              selected={selected}
              change={setSelected}
            />
          )}
        </>
      )}
      <div className="modal-actions">
        <button type="button" className="button secondary" onClick={onClose}>
          {t("Cancel")}
        </button>
        <button className="button primary" type="submit">
          {modal === "reference"
            ? editing
              ? t("Save changes")
              : t("Save reference")
            : modal === "project"
              ? t("Create project")
              : t("Create collection")}
        </button>
      </div>
    </form>
  );
}
function ProjectView({
  project,
  data,
  setData,
  close,
  open,
  create,
  remove,
}: {
  project: Project;
  data: AppData;
  setData: (fn: (d: AppData) => AppData) => void;
  close: () => void;
  open: (r: Reference) => void;
  create: () => void;
  remove: () => void;
}) {
  const { t } = useLocale();
  const [adding, add] = useState(false),
    [ids, select] = useState<string[]>([]);
  const belongs = (r: Reference) => r.projectIds.includes(project.id);
  const members = data.references.filter(belongs);
  return (
    <section className="curate project-detail">
      <button className="return" onClick={close}>
        ← {t("Projects")}
      </button>
      <header>
        <div>
          <small>
            {t(project.status)},{" "}
            {project.discipline || t("Independent project")}
          </small>
          <h1>{project.name}</h1>
          <p>{project.description}</p>
        </div>
        <div className="pickbar">
          <button className="delete-action" onClick={remove}>
            <Trash2 size={15} /> {t("Delete project")}
          </button>
          <button
            className="button secondary"
            onClick={() => {
              select([]);
              add(true);
            }}
          >
            {t("Add from My Library")}
          </button>
          <button className="button primary" onClick={create}>
            <Plus size={15} />
            {t("Add reference")}
          </button>
        </div>
      </header>
      <h2>
        {t("Saved references")} ({members.length})
      </h2>
      {!members.length && (
        <p>{t("Add a reference or choose one from My Library.")}</p>
      )}
      <div className="shelf">
        {members.map((r) => (
          <article key={r.id}>
            <Cover r={r} />
            <button className="readref" onClick={() => open(r)}>
              <strong>{r.title}</strong>
              <small>
                {[t(r.type), r.author || t(r.source)]
                  .filter(Boolean)
                  .join(", ")}
              </small>
              {!repeats(r.title, r.description || r.notes) && <p>{r.description || r.notes}</p>}
            </button>
            <footer>
              {/^https?:\/\//i.test(r.url) && (
                <a href={r.url} target="_blank" rel="noreferrer">
                  {t("Open source")}
                </a>
              )}
            </footer>
          </article>
        ))}
      </div>
      {adding && (
        <Modal title={t("Add from My Library")} onClose={() => add(false)}>
          <div className="modal-form">
            <Picks
              items={data.references.filter((r) => !belongs(r))}
              selected={ids}
              change={select}
            />
            <div className="modal-actions">
              <button className="button secondary" onClick={() => add(false)}>
                {t("Cancel")}
              </button>
              <button
                className="button primary"
                disabled={!ids.length}
                onClick={() => {
                  setData((d) => ({
                    ...d,
                    references: d.references.map((r) =>
                      ids.includes(r.id) && !belongs(r)
                        ? { ...r, projectIds: [...r.projectIds, project.id] }
                        : r,
                    ),
                  }));
                  add(false);
                }}
              >
                {t("Add")} ({ids.length})
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

