import { arrange, dropEdges, dropNodes } from "./board";
import type { AppData, BoardEdge, BoardNode, Reference } from "./types";

export const isSample = (x: { id: string }) => x.id.startsWith("showcase-");
const key = (name: string) => `showcase-ec-${name}`;
/** The invented samples that came with versions before 1.4. */
export const isOldSample = (x: { id: string }) => isSample(x) && !x.id.startsWith(key(""));
export const hasSamples = (d: AppData, kind = isSample) =>
  [d.references, d.projects, d.collections, d.nodes].some((list) => list.some(kind));

/** Guayaquil and Galápagos: real sources, with pictures painted for the app. */
export function showcase(lang: "en" | "es", now = new Date()): AppData {
  const L = (en: string, es: string) => (lang === "es" ? es : en);
  const ago = (days: number, hours = 0) => new Date(+now - days * 864e5 - hours * 36e5).toISOString();
  const ref = (
    name: string,
    r: Omit<Reference, "id" | "description" | "notes" | "tags" | "projectIds" | "collectionIds" | "favorite"> & {
      description: string;
      notes: string;
      tags: string[];
      in: string[];
      sets?: string[];
      favorite?: boolean;
    },
  ): Reference => {
    const { in: projects, sets = [], favorite = false, ...rest } = r;
    return { ...rest, id: key(name), favorite, projectIds: projects.map(key), collectionIds: sets.map(key) };
  };

  const references: Reference[] = [
    ref("rio", {
      title: "El nivel del río Guayas supera en promedio 82 centímetros lo esperado en medio de El Niño",
      url: "https://www.primicias.ec/guayaquil/elnino-rio-guayas-marea-riesgos-inundaciones-lluvias-138998/",
      type: "article",
      image: "/art/ecuador/rio.jpg",
      author: "Gonzalo Herrera Vargas",
      source: "Primicias",
      description: L(
        "Between 30 November and 7 December 2026 the Guayas river ran 82 cm above the forecast. Santa Cruz, in Galápagos, was 47 cm above it.",
        "Entre el 30 de noviembre y el 7 de diciembre de 2026 el río Guayas estuvo 82 cm sobre el pronóstico. Santa Cruz, en Galápagos, estuvo 47 cm por encima.",
      ),
      notes: L("Compare these dates with the days when the streets flooded.", "Comparar estas fechas con los días en que se inundaron las calles."),
      tags: ["El Niño", L("tides", "mareas"), "Guayaquil"],
      in: ["guayaquil", "galapagos"],
      sets: ["nino"],
      favorite: true,
      createdAt: ago(0),
    }),
    ref("cita", {
      title: L("Santay: altered, and still a refuge", "Santay: alterada y todavía refugio"),
      url: "https://rsis.ramsar.org/ris/1041",
      type: "passage",
      noImage: true,
      author: "",
      source: "Ramsar Sites Information Service",
      description: L("From the official summary of the site.", "Del resumen oficial del sitio, en inglés: pese a estar muy alterada, da refugio a muchas especies."),
      notes: "Despite being a highly altered area, it provides refuge for a great number of species.",
      tags: ["Santay", L("wetlands", "humedales")],
      in: ["guayaquil"],
      createdAt: ago(0, 1),
    }),
    ref("pinzon", {
      title: "Conservation Efforts Drive Historic Recovery Signs for the Galápagos Mangrove Finch",
      url: "https://www.darwinfoundation.org/en/news/newsroom/conservation-efforts-drive-historic-recovery-signs-for-the-galapagos-mangrove-finch/",
      type: "article",
      image: "/art/ecuador/pinzon.jpg",
      author: "Charles Darwin Foundation",
      source: "Charles Darwin Foundation",
      description: L(
        "20 breeding pairs in 2026, up from 11 the year before. Fewer than 100 birds live in about 30 hectares of Isabela.",
        "20 parejas reproductoras en 2026; el año anterior eran 11. Quedan menos de 100 aves en unas 30 hectáreas de Isabela.",
      ),
      notes: L("The whole species depends on a forest I could walk across in minutes.", "Toda la especie depende de un bosque que se cruza a pie en minutos."),
      tags: ["Isabela", L("birds", "aves"), L("mangrove", "manglar")],
      in: ["galapagos", "manglar"],
      sets: ["especies"],
      favorite: true,
      createdAt: ago(1),
    }),
    ref("santay", {
      title: "Isla Santay",
      url: "https://rsis.ramsar.org/ris/1041",
      type: "website",
      image: "/art/ecuador/santay.jpg",
      author: "",
      source: "Ramsar Sites Information Service",
      description: L(
        "Wetland of international importance since 31 October 2000: 4,705 hectares in the Guayas delta, across from Guayaquil.",
        "Humedal de importancia internacional desde el 31 de octubre de 2000: 4.705 hectáreas en el delta del Guayas, frente a Guayaquil.",
      ),
      notes: L("Ask who lives there how high the water came this month.", "Preguntar a quienes viven ahí hasta dónde llegó el agua este mes."),
      tags: ["Santay", L("wetlands", "humedales"), "Guayaquil"],
      in: ["guayaquil"],
      createdAt: ago(3),
    }),
    ref("manglares", {
      title: "CDF Research Highlights the Crucial Role of Mangroves in Galapagos",
      url: "https://www.darwinfoundation.org/en/news/newsroom/cdf-research-highlights-the-crucial-role-of-mangroves-in-galapagos",
      type: "article",
      image: "/art/ecuador/isabela.jpg",
      author: "Charles Darwin Foundation",
      source: "Charles Darwin Foundation",
      description: L(
        "Mangroves cover 36.6 km² of the islands, are classed as Vulnerable and shelter at least 70 species on the IUCN Red List.",
        "El manglar cubre 36,6 km² de las islas, está clasificado como Vulnerable y da refugio a por lo menos 70 especies de la Lista Roja de la UICN.",
      ),
      notes: L("Good opening figure for the comparison with the coast.", "Buena cifra para abrir la comparación con la costa."),
      tags: [L("mangrove", "manglar"), L("biodiversity", "biodiversidad")],
      in: ["galapagos", "manglar"],
      createdAt: ago(4),
    }),
    ref("estero", {
      title: "Condiciones referenciales del manglar del estero salado en la ciudad de Guayaquil",
      url: "https://revistas.uteq.edu.ec/index.php/cyt/article/download/893/1003/5575",
      type: "publication",
      image: "/art/ecuador/estero.jpg",
      author: "Olga Quevedo Pinos, Willan Revelo Ramírez",
      source: "Revista Ciencia y Tecnología 18(1)",
      description: L(
        "The mangrove inside the city has not improved. The authors say that its recovery needs specific political action.",
        "Las condiciones del manglar dentro de la ciudad no han cambiado. Según los autores, recuperarlo exige acciones políticas específicas.",
      ),
      notes: L("Use their sampling points as a base for the map.", "Usar sus puntos de muestreo como base del mapa."),
      tags: ["Estero Salado", L("mangrove", "manglar"), "Guayaquil"],
      in: ["guayaquil", "manglar"],
      favorite: true,
      createdAt: ago(9),
    }),
    ref("criadero", {
      title: "The role of mangroves in early-life trophic interactions supporting fishery production in the Galapagos",
      url: "https://www.frontiersin.org/journals/marine-science/articles/10.3389/fmars.2025.1571071/full",
      type: "publication",
      image: "/art/ecuador/criadero.jpg",
      author: "José Pontón-Cevallos et al.",
      source: "Frontiers in Marine Science",
      description: L("A 2025 study of how young fish feed among mangrove roots.", "Un estudio de 2025 sobre cómo se alimentan los peces jóvenes entre las raíces del manglar."),
      notes: L("Links the forest with the catch that reaches the table.", "Une el bosque con la pesca que llega a la mesa."),
      tags: [L("fishing", "pesca"), L("mangrove", "manglar")],
      in: ["galapagos", "manglar"],
      sets: ["especies"],
      createdAt: ago(16),
    }),
    ref("delfines", {
      title: "Manglares y delfines en el Golfo de Guayaquil | Reportaje Especial",
      url: "https://www.youtube.com/watch?v=F-1zH891_6E",
      type: "video",
      image: "/art/ecuador/delfines.jpg",
      author: "Ministerio de Infraestructura y Tecnología",
      source: "YouTube",
      description: L("A report on the mangroves and dolphins of the Gulf of Guayaquil.", "Un reportaje sobre los manglares y los delfines del Golfo de Guayaquil."),
      notes: L("To watch. Write down the minutes that mention the mangrove.", "Por ver. Anotar los minutos que hablan del manglar."),
      tags: [L("gulf", "golfo"), L("dolphins", "delfines"), L("mangrove", "manglar")],
      in: ["manglar"],
      sets: ["especies"],
      createdAt: ago(24),
    }),
    ref("iguana", {
      title: "Marine iguanas: the incredible shrinking lizards of the Galápagos",
      url: "https://www.nhm.ac.uk/discover/shrinking-galapagos-marine-iguanas.html",
      type: "article",
      image: "/art/ecuador/iguana.jpg",
      author: "Emily Osterloff",
      source: "Natural History Museum",
      description: L("When El Niño leaves them without algae, marine iguanas can become up to 20% shorter.", "Cuando El Niño las deja sin algas, las iguanas marinas pueden acortarse hasta un 20 %."),
      notes: L("What are they eating this season?", "¿Qué están comiendo esta temporada?"),
      tags: ["El Niño", L("reptiles", "reptiles")],
      in: ["galapagos"],
      sets: ["nino"],
      createdAt: ago(40),
    }),
    ref("plastico", {
      title: "Basin-scale sources and pathways of microplastic that ends up in the Galápagos Archipelago",
      url: "https://os.copernicus.org/articles/15/1341/2019/os-15-1341-2019.pdf",
      type: "pdf",
      image: "/art/ecuador/plastico.jpg",
      author: "Erik van Sebille et al.",
      source: "Ocean Science 15",
      description: L(
        "An ocean model points to northern Peru and southern Ecuador as sources of the plastic that reaches the islands.",
        "Un modelo oceánico señala el norte de Perú y el sur de Ecuador como origen del plástico que llega a las islas.",
      ),
      notes: L("One more thread between the coast and the islands.", "Otro hilo entre la costa y las islas."),
      tags: [L("plastic", "plástico"), L("currents", "corrientes")],
      in: ["galapagos"],
      createdAt: ago(75),
    }),
    ref("guacamayo", {
      title: "Cerro Blanco Forest",
      url: "https://en.wikipedia.org/wiki/Cerro_Blanco_Forest",
      type: "website",
      image: "/art/ecuador/guacamayo.jpg",
      author: "",
      source: "Wikipedia",
      description: L(
        "Dry forest beside Guayaquil, home of the Guayaquil macaw and of more than 200 bird species. Run by Fundación Pro-Bosque.",
        "Bosque seco junto a Guayaquil, hogar del guacamayo de Guayaquil y de más de 200 especies de aves. Lo administra la Fundación Pro-Bosque.",
      ),
      notes: L("Plan a visit and check the figures with the foundation.", "Planear una visita y verificar las cifras con la fundación."),
      tags: [L("birds", "aves"), L("dry forest", "bosque seco"), "Guayaquil"],
      in: ["guayaquil"],
      createdAt: ago(400),
    }),
  ];
  const collection = (name: string, title: string, description: string, days: number) => ({
    id: key(name),
    name: title,
    description,
    referenceIds: references.filter((r) => r.collectionIds.includes(key(name))).map((r) => r.id),
    createdAt: ago(days),
  });
  const project = (name: string, title: string, description: string, discipline: string, status: string, days: number) => ({
    id: key(name),
    name: title,
    description,
    discipline,
    status,
    createdAt: ago(days),
  });
  const source = (canvas: string, name: string): BoardNode => {
    const r = references.find((x) => x.id === key(name))!;
    return { canvasId: key(canvas), id: key(`${canvas}-${name}`), x: 0, y: 0, title: r.title, kind: "reference", referenceId: r.id };
  };
  const idea = (canvas: string, name: string, kind: "question" | "note", title: string, body: string, days: number): BoardNode => ({
    canvasId: key(canvas), id: key(`${canvas}-${name}`), x: 0, y: 0, title, kind, body, createdAt: ago(days),
  });
  const link = (canvas: string, from: string, to: string, label: string, stance?: BoardEdge["stance"]): BoardEdge => ({
    canvasId: key(canvas), id: key(`${from}-to-${to}`), from: key(from), to: key(to), label, stance,
  });

  const data: AppData = {
    references,
    projects: [
      project(
        "guayaquil",
        L("Guayaquil, city of the estuary", "Guayaquil, ciudad del estero"),
        L("How the river, the estuary and the rain shape the city.", "Cómo el río, el estero y la lluvia dan forma a la ciudad."),
        L("Urban studies + ecology", "Estudios urbanos + ecología"),
        "Active",
        60,
      ),
      project(
        "galapagos",
        L("Galápagos under El Niño", "Galápagos bajo El Niño"),
        L("What a warmer sea changes for the animals of the islands.", "Qué cambia un mar más cálido para los animales de las islas."),
        L("Marine biology", "Biología marina"),
        "Active",
        80,
      ),
      project(
        "manglar",
        L("Mangroves on both shores", "Manglares de las dos orillas"),
        L("The same trees, in the city and in the islands.", "Los mismos árboles, en la ciudad y en las islas."),
        L("Conservation + public policy", "Conservación + política pública"),
        "Active",
        30,
      ),
    ],
    collections: [
      collection("nino", "El Niño 2026", L("The season as it happens, and what earlier ones left behind.", "La temporada mientras ocurre y lo que dejaron las anteriores."), 20),
      collection("especies", L("Species of the mangrove", "Especies del manglar"), L("Who lives, feeds and grows among the roots.", "Quién vive, come y crece entre las raíces."), 28),
    ],
    canvases: [
      {
        id: key("orillas"),
        name: L("The mangrove on both shores", "El manglar en las dos orillas"),
        sources: [key("ciudad"), key("islas")],
        layout: { [key("ciudad")]: { x: 40, y: 40 }, [key("islas")]: { x: 1010, y: 40 } },
      },
      { id: key("ciudad"), name: L("Guayaquil and its water", "Guayaquil y su agua"), projectId: key("guayaquil") },
      { id: key("islas"), name: L("The nursery of Galápagos", "El criadero de Galápagos"), projectId: key("galapagos") },
    ],
    nodes: [
      source("ciudad", "rio"),
      source("ciudad", "santay"),
      source("ciudad", "estero"),
      idea("ciudad", "dos", "note", L("Two waters at once", "Dos aguas a la vez"), L("The river was 82 cm above the forecast, and November brought almost 24 times the usual rain.", "El río estuvo 82 cm sobre el pronóstico y en noviembre llovió casi 24 veces lo habitual."), 2),
      idea("ciudad", "donde", "question", L("Where can the water go?", "¿Adónde puede ir el agua?"), L("Santay and the estuary are the open ground that is left beside the city.", "Santay y el estero son el terreno abierto que queda junto a la ciudad."), 2),
      source("islas", "manglares"),
      source("islas", "pinzon"),
      source("islas", "criadero"),
      idea("islas", "pocas", "note", L("Little forest, many lives", "Poco bosque, muchas vidas"), L("A whole species of finch lives in about 30 hectares.", "Toda una especie de pinzón vive en unas 30 hectáreas."), 3),
      idea("islas", "nino", "question", L("What happens to the roots under El Niño?", "¿Qué pasa con las raíces bajo El Niño?"), L("Look for data from Santa Cruz, where the sea is 47 cm higher.", "Buscar datos de Santa Cruz, donde el mar está 47 cm más alto."), 1),
      {
        canvasId: key("orillas"),
        id: key("orillas-fin"),
        x: 850,
        y: 900,
        kind: "conclusion",
        confidence: "tentative",
        createdAt: ago(0),
        title: L("The mangrove needs care on both shores, not only in the islands", "El manglar necesita cuidado en las dos orillas, no solo en las islas"),
        body: L(
          "In Galápagos it covers 36.6 km² and shelters at least 70 species on the Red List [1]. In Guayaquil the mangrove of the Estero Salado has not improved, and its recovery needs specific political action [2].",
          "En Galápagos cubre 36,6 km² y da refugio a por lo menos 70 especies de la Lista Roja [1]. En Guayaquil las condiciones del manglar del Estero Salado no han cambiado y recuperarlo exige acciones políticas específicas [2].",
        ),
        open: L("What does each shore need first?", "¿Qué necesita primero cada orilla?"),
      },
    ],
    edges: [
      link("ciudad", "ciudad-rio", "ciudad-dos", L("shows", "muestra")),
      link("ciudad", "ciudad-dos", "ciudad-donde", L("raises", "plantea")),
      link("ciudad", "ciudad-santay", "ciudad-donde", L("is one answer to", "es una respuesta a")),
      link("islas", "islas-manglares", "islas-pocas", L("shows", "muestra")),
      link("islas", "islas-pinzon", "islas-pocas", L("is an example of", "es un ejemplo de")),
      link("islas", "islas-criadero", "islas-nino", L("raises", "plantea")),
      link("orillas", "islas-manglares", "orillas-fin", L("supports", "apoya"), "supports"),
      link("orillas", "ciudad-estero", "orillas-fin", L("supports", "apoya"), "supports"),
    ],
  };
  return ["ciudad", "islas"].reduce((d, canvas) => arrange(d, key(canvas)), data);
}

export function withoutSamples(data: AppData): AppData {
  const own = <T extends { id: string }>(list: T[]) => list.filter((x) => !isSample(x));
  const { nodes, edges } = dropNodes(dropEdges(data, isSample), (n) => isSample(n) || isSample({ id: n.referenceId || "" }));
  const used = new Set(nodes.map((n) => n.canvasId));
  // A sample canvas goes too, unless the person has added their own items to it.
  const emptied = new Set(data.nodes.filter(isSample).map((n) => n.canvasId || ""));
  const linked = new Set(data.canvases?.filter((c) => !isSample(c)).flatMap((c) => c.sources || []));
  return {
    ...data,
    references: own(data.references).map((r) => ({ ...r, projectIds: r.projectIds.filter((i) => !isSample({ id: i })) })),
    projects: own(data.projects),
    collections: own(data.collections).map((c) => ({ ...c, referenceIds: c.referenceIds.filter((i) => !isSample({ id: i })) })),
    nodes,
    edges,
    canvases: data.canvases
      ?.filter((c) => !emptied.has(c.id) || used.has(c.id) || linked.has(c.id))
      .map((c) => (c.projectId && isSample({ id: c.projectId }) ? { ...c, projectId: undefined } : c)),
  };
}

/** Adds the samples about Guayaquil and Galápagos in place of the ones already there. */
export function withNewSamples(data: AppData, lang: "en" | "es"): AppData {
  const own = withoutSamples(data);
  const fresh = showcase(lang);
  return {
    ...own,
    references: [...own.references, ...fresh.references],
    projects: [...own.projects, ...fresh.projects],
    collections: [...own.collections, ...fresh.collections],
    nodes: [...own.nodes, ...fresh.nodes],
    edges: [...own.edges, ...fresh.edges],
    canvases: [...(own.canvases || []), ...fresh.canvases!],
  };
}
