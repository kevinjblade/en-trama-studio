"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import type { Reference } from "@/lib/types";
import { matches } from "@/lib/find";
import spanish from "@/lib/es.json";
import { Cover } from "./thumbs";

export type Language = "en" | "es";
export const id = () =>
  globalThis.crypto?.randomUUID?.() ??
  `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const Locale = createContext<Language>("en");
export const TourHint = createContext("");
export function useLocale() {
  const lang = useContext(Locale);
  const t = (key: string) =>
    lang === "es" && Object.prototype.hasOwnProperty.call(spanish, key)
      ? (spanish as Record<string, string>)[key]
      : key === "pdf"
        ? "PDF"
        : key;
  const L = (en: string, es: string) => (lang === "es" ? es : en);
  const day = (iso: string) => {
    const d = new Date(iso);
    return isNaN(+d)
      ? ""
      : d.toLocaleDateString(lang === "es" ? "es-EC" : "en-US", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
  };
  return { lang, t, L, day };
}
export function Empty({
  title,
  text,
  label,
  action,
}: {
  title: string;
  text: string;
  label: string;
  action: () => void;
}) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{text}</p>
      <button className="button primary" onClick={action}>
        {label}
      </button>
    </div>
  );
}
export function Modal({ title, onClose, children }: any) {
  const { t } = useLocale();
  const hint = useContext(TourHint);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} className="modal" onCancel={onClose}>
      <div className="modal-head">
        <h2>{title}</h2>
        <button
          aria-label={t("Close")}
          className="icon-button"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      {hint && <p className="dialog-tip">{hint}</p>}
      {children}
    </dialog>
  );
}
export function Picks({
  items,
  selected,
  change,
}: {
  items: Reference[];
  selected: string[];
  change: (ids: string[]) => void;
}) {
  const { t, lang } = useLocale();
  const [q, search] = useState(""),
    [kind, filter] = useState(""),
    [only, toggle] = useState(false);
  const visible = items.filter(
    (r) =>
      (!kind || r.type === kind) &&
      (!only || selected.includes(r.id)) &&
      matches([r.title, r.author, r.source, r.description, ...r.tags].join(" "), q),
  );
  return (
    <div className="picks">
      <div className="pickbar">
        <input
          type="search"
          aria-label={t("Find references")}
          placeholder={t("Search titles, authors, tags…")}
          value={q}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <select
          aria-label={t("Filter by type")}
          value={kind}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">{t("All types")}</option>
          {Array.from(new Set(items.map((r) => r.type))).map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </select>
      </div>
      <div className="pickbar">
        <button type="button" aria-pressed={only} onClick={() => toggle(!only)}>
          {only
            ? t("Show all")
            : selected.length +
              " " +
              (lang === "es" && selected.length === 1
                ? "seleccionada"
                : t("selected"))}
        </button>
        <button
          type="button"
          disabled={!visible.length}
          onClick={() =>
            change(
              Array.from(new Set([...selected, ...visible.map((r) => r.id)])),
            )
          }
        >
          {t("Select shown (")}
          {visible.length})
        </button>
        <button
          type="button"
          disabled={!selected.length}
          onClick={() => {
            change([]);
            toggle(false);
          }}
        >
          {t("Clear")}
        </button>
      </div>
      <div className="picklist">
        {visible.map((r) => {
          const active = selected.includes(r.id);
          return (
            <button
              type="button"
              data-clip={r.id}
              className="pick"
              key={r.id}
              aria-pressed={active}
              onClick={() =>
                change(
                  active
                    ? selected.filter((i) => i !== r.id)
                    : [...selected, r.id],
                )
              }
            >
              <Cover r={r} />
              <span>
                <strong>{r.title}</strong>
                <small>
                  {[t(r.type), r.author || t(r.source)]
                    .filter(Boolean)
                    .join(", ")}
                </small>
              </span>
              <i>{active && <Check size={15} />}</i>
            </button>
          );
        })}
        {!visible.length && (
          <p>
            {items.length
              ? t("No matches. Change your filters or show all references.")
              : t("No more references to add. Save a new one in My Library.")}
          </p>
        )}
      </div>
    </div>
  );
}
