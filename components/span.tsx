import type { Reference } from "@/lib/types";
import { since, type Span } from "@/lib/board";
import { useLocale } from "./ui";

const spans: Span[] = ["", "year", "month", "week", "today"];
/** When things were saved. Each choice says how many it would show, and those that would show none cannot be picked. */
export function SpanSelect({ span, setSpan, tally }: { span: Span; setSpan: (s: Span) => void; tally: (from: number) => number }) {
  const { L } = useLocale();
  const names: Record<Span, string> = {
    "": L("All the time", "Todo el tiempo"),
    year: L("This year", "Este año"),
    month: L("This month", "Este mes"),
    week: L("This week", "Esta semana"),
    today: L("Today", "Hoy"),
  };
  return (
    <select data-span aria-label={L("Time", "Tiempo")} title={L("When it was saved", "Cuándo se guardó")} value={span} onChange={(e) => setSpan(e.target.value as Span)}>
      {spans.map((s) => {
        const n = tally(since(s));
        return (
          <option key={s} value={s} disabled={!!s && s !== span && !n}>
            {names[s]} ({n})
          </option>
        );
      })}
    </select>
  );
}
export const savedSince = (r: Reference, from: number) => from === -Infinity || Date.parse(r.createdAt) >= from;
