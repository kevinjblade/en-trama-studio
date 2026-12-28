import type { ReactNode } from "react";
import { useLocale } from "./ui";
import { SunMoon } from "lucide-react";
import { clocks, useClockNames, type ClockStyle } from "./clock";

export type Theme = "system" | "light" | "dark";
export type Look = { theme: Theme; setTheme: (t: Theme) => void; sun: boolean; setSun: (on: boolean) => void };

/** The choices about how the app looks. Settings and the panel in the top bar show the same ones. */
export function LookChoices({ theme, setTheme, sun, setSun }: Look) {
  const { L } = useLocale();
  const row = (name: string, about: string, choices: ReactNode, key: string) => (
    <section>
      <div>
        <h2>{name}</h2>
        {about && <p>{about}</p>}
      </div>
      <div className="segmented" role="group" aria-label={name} data-look={key}>
        {choices}
      </div>
    </section>
  );
  return (
    <>
      {row(
        L("Theme", "Tema"),
        "",
        (
          [
            ["light", L("Light", "Claro")],
            ["dark", L("Dark", "Oscuro")],
            ["system", L("Match system", "Según el sistema")],
          ] as [Theme, string][]
        ).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={theme === k} onClick={() => setTheme(k)}>
            {label}
          </button>
        )),
        "theme",
      )}
      {row(
        L("Light through the shutters", "Luz de persianas"),
        L("The sunlight on Overview, which follows the hour.", "La luz del sol en Inicio, que sigue la hora."),
        [true, false].map((on) => (
          <button key={String(on)} type="button" aria-pressed={sun === on} onClick={() => setSun(on)}>
            {on ? L("On", "Activada") : L("Off", "Desactivada")}
          </button>
        )),
        "sun",
      )}
    </>
  );
}

/** The Appearance button and the panel under it. The panel closes with Escape or a click elsewhere. */
export function LookButton({ design, setDesign, ...look }: Look & { design: ClockStyle; setDesign: (c: ClockStyle) => void }) {
  const { t, L } = useLocale();
  const names = useClockNames();
  return (
    <>
      <button type="button" className="button secondary look" popoverTarget="look" title={t("Appearance")}>
        <SunMoon size={16} aria-hidden="true" /> <span>{t("Appearance")}</span>
      </button>
      <div id="look" popover="auto" className="look-panel" role="dialog" aria-label={t("Appearance")}>
        <LookChoices {...look} />
        <section>
          <label>
            <h2>{L("Clock on Overview", "Reloj de Inicio")}</h2>
            <select data-clock-pick value={design} onChange={(e) => setDesign(e.target.value as ClockStyle)}>
              {clocks.map((c) => (
                <option key={c} value={c}>
                  {names[c]}
                </option>
              ))}
            </select>
          </label>
        </section>
      </div>
    </>
  );
}
