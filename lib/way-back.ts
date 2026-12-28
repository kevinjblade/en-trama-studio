import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** Where the person is: a page, and what is open on it. */
export type Place = { page: string; project: string; collection: string; canvas: string };
export type Stop = Place & { query: string; top: number };

const same = (a: Place, b: Place) =>
  a.page === b.page && a.project === b.project && a.collection === b.collection && a.canvas === b.canvas;

/** Remembers the places visited, so the person can go back to each, at the height where they left it. */
export function useWayBack({
  place,
  query,
  exists,
  show,
  area,
  first,
}: {
  place: Place;
  query: string;
  exists: (p: Place) => boolean;
  show: (s: Stop) => void;
  area: RefObject<HTMLElement | null>;
  /** Closes what is open on top of the place, such as a conclusion. Returns whether there was something. */
  first: RefObject<(() => boolean) | null>;
}) {
  const [past, keep] = useState<Stop[]>([]);
  const here = useRef<Stop>({ ...place, query, top: 0 });
  const returning = useRef<Stop | null>(null);
  useLayoutEffect(() => {
    const from = here.current;
    if (same(from, place)) {
      from.query = query;
      return;
    }
    const to = returning.current;
    returning.current = null;
    here.current = { ...place, query, top: to?.top ?? 0 };
    if (!to) keep((all) => [...all, from].slice(-60));
    area.current?.scrollTo(0, here.current.top);
  });
  const at = past.findLastIndex((p) => exists(p) && !same(p, place));
  const back = () => {
    if (document.querySelector("dialog[open]") || first.current?.() || at < 0) return;
    returning.current = past[at];
    keep(past.slice(0, at));
    show(past[at]);
  };
  const latest = useRef(back);
  latest.current = back;
  useEffect(() => {
    const mac = /mac/i.test(navigator.platform);
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(mac ? e.metaKey && e.key === "[" : e.altKey && e.key === "ArrowLeft")) return;
      e.preventDefault();
      latest.current();
    };
    const mouse = (e: MouseEvent) => {
      if (e.button !== 3) return; // the button on the side of the mouse
      e.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mouseup", mouse);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mouseup", mouse);
    };
  }, []);
  return { back, able: at >= 0, scrolled: (top: number) => void (here.current.top = top) };
}
