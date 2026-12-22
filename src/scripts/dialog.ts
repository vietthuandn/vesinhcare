/** Small form in a window. Resolves to the values, or null when cancelled. */
export function ask(title: string, submit: string, fields: { name: string; label: string; value?: string; type?: string }[], danger = false): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "ask";
    const form = document.createElement("form");
    form.method = "dialog";
    const heading = document.createElement("h2");
    heading.textContent = title;
    form.append(heading);
    for (const { name, label, value = "", type = "text" } of fields) {
      const wrapper = document.createElement("label");
      wrapper.className = type === "checkbox" ? "check" : "field";
      const input = document.createElement("input");
      Object.assign(input, { name, type });
      if (type === "checkbox") { input.checked = value === "on"; wrapper.append(input, label); }
      else { input.value = value; wrapper.append(label, input); }
      form.append(wrapper);
    }
    const buttons = document.createElement("div");
    buttons.className = "buttons";
    buttons.innerHTML = `<button class="button ${danger ? "danger" : ""}" value="ok"></button><button type="button" class="button plain">Hủy</button>`;
    buttons.firstElementChild!.textContent = submit;
    buttons.lastElementChild!.addEventListener("click", () => dialog.close());
    form.append(buttons);
    dialog.append(form);
    dialog.addEventListener("close", () => {
      const values = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, String(value).trim()]));
      dialog.remove();
      resolve(dialog.returnValue === "ok" ? values : null);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
