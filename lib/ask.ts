/** In-app confirmation. Native confirm() can leave text fields unfocusable in Electron on Windows. */
export function ask(message: string, action?: string): Promise<boolean> {
  const es = document.documentElement.lang === "es";
  return new Promise((resolve) => {
    const box = document.createElement("dialog");
    box.className = "modal ask";
    const text = document.createElement("p");
    text.textContent = message;
    const row = document.createElement("div");
    row.className = "modal-actions";
    const add = (label: string, kind: string, value: string) => {
      const b = document.createElement("button");
      b.className = `button ${kind}`;
      b.textContent = label;
      b.onclick = () => box.close(value);
      row.append(b);
      return b;
    };
    const cancel = add(es ? "Cancelar" : "Cancel", "secondary", "");
    add(action ?? (es ? "Continuar" : "Continue"), "primary", "yes");
    box.append(text, row);
    box.onclose = () => {
      const yes = box.returnValue === "yes";
      box.remove();
      resolve(yes);
    };
    document.body.append(box);
    box.showModal();
    cancel.focus();
  });
}
