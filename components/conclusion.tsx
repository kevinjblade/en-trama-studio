"use client";
import { useRef, type RefObject } from "react";
import type { AppData, BoardNode, CanvasRecord, Confidence, Stance } from "@/lib/types";
import { dropEdges, evidenceFor, plan, referenceOf, stances } from "@/lib/board";
import { ask } from "@/lib/ask";
import { repeats, shorten } from "@/lib/capture";
import { useStance } from "./canvas";
import { Cover } from "./thumbs";
import { id, useLocale } from "./ui";

/** Weigh the linked evidence, write the answer, and take it out as a document. */
export function Conclusion({
  data,
  setData,
  board,
  node,
  back,
  notify,
}: {
  data: AppData;
  setData: (fn: (d: AppData) => AppData) => void;
  board: CanvasRecord;
  node: BoardNode;
  back: () => void;
  notify: (msg: string) => void;
}) {
  const { t, L } = useLocale();
  const stance = useStance();
  const writing = useRef<HTMLTextAreaElement>(null);
  const change = (patch: Partial<BoardNode>) =>
    setData((d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === node.id ? { ...n, ...patch } : n)) }));

  const about = (key: string) => {
    const n = data.nodes.find((x) => x.id === key);
    const r = n && referenceOf(data, n);
    const canvas = data.canvases?.find((b) => b.id === key);
    // A joined canvas speaks through its own conclusions.
    const claims = data.nodes.filter((x) => canvas && x.canvasId === key && x.kind === "conclusion");
    const title = r?.title || n?.title || canvas?.name || "";
    const text = r ? r.notes || r.description : n ? n.body || "" : claims.map((x) => x.title).join(" / ");
    return {
      title,
      text,
      quote: repeats(title, text),
      kind: r ? t(r.type) : n ? t(n.kind) : L("canvas", "lienzo"),
      reference: r,
      url: r && /^https?:/i.test(r.url) ? r.url : "",
      source: r ? [r.author, r.source].filter(Boolean).join(", ") : "",
    };
  };
  const evidence = evidenceFor(data, node.id).map((e, i) => ({
    number: i + 1,
    edge: e,
    stance: e.stance || ("context" as Stance),
    ...about(e.from),
    // One step further back: what led to this piece of evidence
    behind: data.edges.filter((x) => x.to === e.from && x.from !== node.id).map((x) => ({ id: x.id, label: x.label, title: about(x.from).title })),
  }));
  const used = new Set(evidence.map((e) => e.edge.from));
  const questions = Array.from(
    new Map(
      evidence
        .flatMap((e) => [e.edge.from, ...data.edges.filter((x) => x.to === e.edge.from).map((x) => x.from)])
        .map((k) => data.nodes.find((n) => n.id === k))
        .filter((n): n is BoardNode => n?.kind === "question")
        .map((n) => [n.id, n]),
    ).values(),
  );
  const rest = plan(data, board)
    .filter((p) => p.key !== node.id && !used.has(p.key) && p.node?.kind !== "conclusion")
    .sort((a, b) => +!!a.frame - +!!b.frame);
  const tally = (s: Stance) => evidence.filter((e) => e.stance === s).length;

  const sides: Record<Stance, string> = {
    supports: L("for", "a favor"),
    challenges: L("against", "en contra"),
    context: L("context", "contexto"),
  };

  const use = (keys: string[]) =>
    setData((d) => ({
      ...d,
      edges: [
        ...d.edges,
        ...keys.map((from) => ({ id: id(), canvasId: board.id, from, to: node.id, label: stance("supports"), stance: "supports" as Stance })),
      ],
    }));
  function cite(n: number) {
    const el = writing.current!;
    const body = node.body || "";
    const at = document.activeElement === el || el.selectionEnd ? el.selectionEnd : body.length;
    const gap = at && !/\s$/.test(body.slice(0, at)) ? " " : "";
    change({ body: `${body.slice(0, at)}${gap}[${n}]${body.slice(at)}` });
    requestAnimationFrame(() => {
      el.focus();
      const end = at + gap.length + `[${n}]`.length;
      el.setSelectionRange(end, end);
    });
  }
  async function draft() {
    if (node.body?.trim() && !(await ask(L("Replace what you have written with a new outline?", "¿Reemplazar lo que escribiste con un esquema nuevo?"), L("Replace", "Reemplazar")))) return;
    const heads: Record<Stance, string> = {
      supports: L("What supports it", "Lo que lo apoya"),
      challenges: L("What challenges it", "Lo que lo cuestiona"),
      context: L("Context", "Contexto"),
    };
    change({
      body: stances
        .filter(tally)
        .map((s) => {
          const lines = evidence
            .filter((e) => e.stance === s)
            .map((e) => `- ${shorten(e.quote ? e.text : [e.title, e.text].filter(Boolean).join(": "), 240)} [${e.number}]`);
          return [heads[s], ...lines].join("\n");
        })
        .join("\n\n"),
    });
  }

  const levels: [Confidence, string][] = [
    ["tentative", L("Tentative", "Provisional")],
    ["likely", L("Likely", "Probable")],
    ["firm", L("Firm", "Firme")],
  ];
  const level = levels.find(([k]) => k === node.confidence)?.[1];
  const title = node.title.trim() || L("Untitled conclusion", "Conclusión sin título");
  const words = {
    question: questions.length > 1 ? L("Questions", "Preguntas") : L("Question", "Pregunta"),
    confidence: L("Confidence", "Confianza"),
    evidence: L("Evidence", "Evidencia"),
    open: L("Still open", "Queda abierto"),
  };
  const details = (e: (typeof evidence)[number]) => [stance(e.stance), e.kind, e.source].filter(Boolean).join(", ");
  const report = [
    `# ${title}`,
    questions.length ? `**${words.question}:** ${questions.map((q) => q.title).join(" / ")}` : "",
    level ? `**${words.confidence}:** ${level}` : "",
    (node.body || "").trim(),
    node.open?.trim() ? `## ${words.open}\n\n${node.open.trim()}` : "",
    evidence.length
      ? `## ${words.evidence}\n\n${evidence
          .map((e) => {
            const text = e.text.replace(/\s+/g, " ").trim();
            const head = `${e.number}. ${e.quote ? `“${text}”` : `**${e.title}**`} (${details(e)})`;
            return [head, !e.quote && text, e.url && `<${e.url}>`].filter(Boolean).join("\n   ");
          })
          .join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  async function save() {
    try {
      if (window.entrama) {
        if (await window.entrama.saveDocument(title, `${report}\n`)) notify(L("Document saved", "Documento guardado"));
        return;
      }
      const url = URL.createObjectURL(new Blob([report], { type: "text/markdown" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "conclusion.md";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      notify(L("The document could not be saved. Is it open in another program?", "No se pudo guardar el documento. ¿Está abierto en otro programa?"));
    }
  }
  return (
    <section className="conclusion">
      <button className="return" onClick={back}>
        {board.name}
      </button>
      <div className="weigh">
        <div className="writing">
          {!!questions.length && <p className="asked">{questions.map((q) => q.title).join(" / ")}</p>}
          <Grow
            className="claim"
            label={L("What do you conclude?", "¿Qué concluyes?")}
            value={node.title}
            change={(v) => change({ title: v.replace(/\n/g, " ") })}
            autoFocus={!node.title}
            data-claim
          />
          <div className="sure">
            <span>{L("How sure are you?", "¿Qué tan seguro es?")}</span>
            <div className="segmented">
              {levels.map(([k, label]) => (
                <button key={k} aria-pressed={node.confidence === k} onClick={() => change({ confidence: node.confidence === k ? undefined : k })}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <Grow
            box={writing}
            label={L("Why", "Por qué")}
            hint={L("Explain how the evidence leads to it.", "Explica cómo la evidencia lleva a esto.")}
            value={node.body || ""}
            change={(body) => change({ body })}
          />
          {!!evidence.length && (
            <button className="text-button" onClick={draft}>
              {L("Outline it from the evidence", "Hacer un esquema con la evidencia")}
            </button>
          )}
          <Grow
            label={words.open}
            hint={L("What would change your mind?", "¿Qué te haría cambiar de opinión?")}
            value={node.open || ""}
            change={(open) => change({ open })}
          />
          <div className="modal-actions">
            <button
              className="button secondary"
              onClick={() =>
                navigator.clipboard.writeText(report).then(
                  () => notify(L("Copied", "Copiado")),
                  () => notify(L("Could not copy", "No se pudo copiar")),
                )
              }
            >
              {L("Copy text", "Copiar texto")}
            </button>
            <button className="button primary" onClick={save}>
              {L("Save as document", "Guardar como documento")}
            </button>
          </div>
        </div>
        <aside>
          <h2>{words.evidence}</h2>
          {evidence.length ? (
            <div className="balance" role="img" aria-label={stances.map((s) => `${tally(s)} ${sides[s]}`).join(", ")}>
              {stances.filter(tally).map((s) => (
                <span key={s} className={s} style={{ flexGrow: tally(s) }}>
                  {tally(s)} {sides[s]}
                </span>
              ))}
            </div>
          ) : (
            <p>{L("Choose what your conclusion rests on.", "Elige en qué se apoya tu conclusión.")}</p>
          )}
          <ol className="evidence">
            {evidence.map((e) => (
              <li key={e.edge.id} data-pictured={!!e.reference || undefined}>
                {e.reference && <Cover r={e.reference} />}
                {!e.quote && <strong>{e.title}</strong>}
                {e.text && <p>{e.quote ? `“${e.text}”` : e.text}</p>}
                {e.behind.map((x) => (
                  <small key={x.id}>
                    {L("Linked from", "Enlazado desde")} {x.title} ({x.label})
                  </small>
                ))}
                <div>
                  <select
                    aria-label={`${L("Role", "Papel")}: ${e.title}`}
                    value={e.stance}
                    onChange={(ev) => {
                      const s = ev.target.value as Stance;
                      setData((d) => ({ ...d, edges: d.edges.map((x) => (x.id === e.edge.id ? { ...x, stance: s, label: stance(s) } : x)) }));
                    }}
                  >
                    {stances.map((s) => (
                      <option key={s} value={s}>
                        {stance(s)}
                      </option>
                    ))}
                  </select>
                  <button className="text-button" onClick={() => cite(e.number)}>
                    {L("Cite", "Citar")} [{e.number}]
                  </button>
                  {e.url && (
                    <a href={e.url} target="_blank" rel="noreferrer">
                      {t("Open source")}
                    </a>
                  )}
                  <button className="remove" onClick={() => setData((d) => dropEdges(d, (x) => x.id === e.edge.id))}>
                    {t("Remove")}
                  </button>
                </div>
              </li>
            ))}
          </ol>
          {!!rest.length && (
            <>
              <div className="rest-head">
                <h3>{L("Also on this canvas", "También en este lienzo")}</h3>
                {rest.length > 1 && (
                  <button className="text-button" onClick={() => use(rest.filter((p) => p.node).map((p) => p.key))}>
                    {L("Use all", "Usar todo")}
                  </button>
                )}
              </div>
              <ul>
                {rest.map((p) => (
                  <li key={p.key}>
                    <span>
                      {about(p.key).title} <small>{about(p.key).kind}</small>
                    </span>
                    <button data-use={p.key} className="button secondary small" onClick={() => use([p.key])}>
                      {L("Use", "Usar")}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
      <article className="paper-out">
        {!!questions.length && (
          <p>
            <b>{words.question}:</b> {questions.map((q) => q.title).join(" / ")}
          </p>
        )}
        <h1>{title}</h1>
        {level && (
          <p>
            <b>{words.confidence}:</b> {level}
          </p>
        )}
        <p className="text">{node.body}</p>
        {node.open?.trim() && (
          <>
            <h2>{words.open}</h2>
            <p className="text">{node.open}</p>
          </>
        )}
        {!!evidence.length && <h2>{words.evidence}</h2>}
        <ol>
          {evidence.map((e) => (
            <li key={e.edge.id}>
              {e.quote ? `“${e.text}”` : <b>{e.title}</b>} ({details(e)})
              {!e.quote && e.text && <p>{e.text}</p>}
              {e.url && <a href={e.url}>{e.url.replace(/#:~:.*$/, "")}</a>}
            </li>
          ))}
        </ol>
      </article>
    </section>
  );
}

function Grow({
  label,
  hint,
  value,
  change,
  box,
  className = "",
  ...rest
}: {
  label: string;
  hint?: string;
  value: string;
  change: (v: string) => void;
  box?: RefObject<HTMLTextAreaElement | null>;
  className?: string;
  autoFocus?: boolean;
  "data-claim"?: boolean;
}) {
  return (
    <label className={"grow " + className}>
      {label}
      <textarea ref={box} rows={1} placeholder={hint} value={value} onChange={(e) => change(e.target.value)} {...rest} />
    </label>
  );
}
