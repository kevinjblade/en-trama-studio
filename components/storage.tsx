import { useEffect, useState } from "react";
import { useLocale } from "./ui";

type Used = { files: number; backups: number; cache: number };

/** What the app takes up on the disk, and a way to give back what can be made again. */
export function Storage() {
  const { L, lang } = useLocale();
  const [used, tell] = useState<Used | null>(null);
  const [said, say] = useState("");
  const [busy, work] = useState(false);
  useEffect(() => void window.entrama!.storage().then(tell, () => {}), []);
  const size = (bytes: number) => {
    const mb = bytes / 1_000_000;
    return mb >= 1000
      ? `${(mb / 1000).toLocaleString(lang, { maximumFractionDigits: 1 })} GB`
      : `${mb.toLocaleString(lang, { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
  };
  async function free() {
    work(true);
    const before = used!;
    const after = await window.entrama!.storage(true).catch(() => before);
    tell(after);
    work(false);
    const less = before.files + before.backups + before.cache - after.files - after.backups - after.cache;
    say(less > 50_000 ? L(`${size(less)} freed.`, `${size(less)} liberados.`) : L("There was nothing to free.", "No había nada que liberar."));
  }
  const rows: [string, number][] = used
    ? [
        [L("Your files and pictures", "Tus archivos e imágenes"), used.files],
        [L("Backups", "Copias de seguridad"), used.backups],
        [L("Temporary data", "Datos temporales"), used.cache],
      ]
    : [];
  return (
    <section>
      <div>
        <h2>{L("Space on this computer", "Espacio en este equipo")}</h2>
        <dl className="weights">
          {rows.map(([name, bytes]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{size(bytes)}</dd>
            </div>
          ))}
        </dl>
        <p role="status">
          {said ||
            L(
              "Freeing space clears temporary data and leftover files that no item or backup uses. Everything you saved stays.",
              "Liberar espacio borra los datos temporales y los archivos sobrantes que ningún elemento ni copia usa. Todo lo que guardaste se conserva.",
            )}
        </p>
      </div>
      <button className="button secondary" disabled={!used || busy} onClick={free}>
        {L("Free up space", "Liberar espacio")}
      </button>
    </section>
  );
}
