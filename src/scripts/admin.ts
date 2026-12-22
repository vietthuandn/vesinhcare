import { ICON_CHOICES, iconSvg } from "../lib/icons";
import { ask } from "./dialog";
import { pickImage } from "./images";

const changed = (element: Element) => element.dispatchEvent(new Event("input", { bubbles: true }));

function showPreview(preview: HTMLElement, url: string) {
  preview.replaceChildren();
  if (!url) return;
  const image = document.createElement("img");
  image.src = url;
  image.alt = "";
  preview.append(image);
}

// Single picture
for (const root of document.querySelectorAll<HTMLElement>("[data-image-field]")) {
  const input = root.querySelector("input")!;
  const set = (url: string) => {
    input.value = url;
    showPreview(root.querySelector(".image-preview")!, url);
    root.querySelector<HTMLElement>("[data-clear]")!.hidden = !url;
  };
  set(input.value);
  root.querySelector("[data-pick]")!.addEventListener("click", async () => {
    const url = await pickImage();
    if (url) { set(url); changed(input); }
  });
  root.querySelector("[data-clear]")!.addEventListener("click", () => { set(""); changed(input); });
}

// Lists such as banners and questions
type Row = Record<string, string>;
interface Column { name: string; label: string; kind?: "text" | "long" | "image" | "icon" }

for (const root of document.querySelectorAll<HTMLElement>("[data-list-field]")) {
  const input = root.querySelector<HTMLInputElement>("input[type=hidden]")!;
  const columns: Column[] = JSON.parse(root.dataset.columns!);
  const container = root.querySelector(".rows")!;
  const rows: Row[] = JSON.parse(input.value);

  const store = () => { input.value = JSON.stringify(rows); changed(input); };
  const control = (row: Row, { name, label, kind = "text" }: Column): HTMLElement => {
    if (kind === "image") {
      const box = document.createElement("div");
      box.className = "field image-field";
      box.innerHTML = `<span class="label"></span><div class="image-preview"></div><div class="buttons"><button type="button" class="button small outline">Chọn ảnh</button><button type="button" class="button small plain">Bỏ ảnh</button></div>`;
      box.querySelector(".label")!.textContent = label;
      const [pick, clear] = box.querySelectorAll("button");
      const show = () => { showPreview(box.querySelector(".image-preview")!, row[name] ?? ""); clear.hidden = !row[name]; };
      pick.addEventListener("click", async () => {
        const url = await pickImage();
        if (url) { row[name] = url; show(); store(); }
      });
      clear.addEventListener("click", () => { row[name] = ""; show(); store(); });
      show();
      return box;
    }
    if (kind === "icon") {
      const box = document.createElement("div");
      box.className = "field icons";
      row[name] ||= ICON_CHOICES[0];
      for (const icon of ICON_CHOICES) {
        const button = document.createElement("button");
        button.type = "button";
        button.innerHTML = iconSvg(icon);
        button.setAttribute("aria-label", icon);
        button.setAttribute("aria-pressed", String(row[name] === icon));
        button.addEventListener("click", () => {
          row[name] = icon;
          for (const other of box.children) other.setAttribute("aria-pressed", String(other === button));
          store();
        });
        box.append(button);
      }
      return box;
    }
    const wrapper = document.createElement("label");
    wrapper.className = "field";
    const element = document.createElement(kind === "long" ? "textarea" : "input");
    element.value = row[name] ?? "";
    element.addEventListener("input", () => { row[name] = element.value; input.value = JSON.stringify(rows); });
    wrapper.append(label, element);
    return wrapper;
  };
  const render = () => {
    container.replaceChildren(...rows.map((row, index) => {
      const item = document.createElement("div");
      item.className = "list-row";
      const fields = document.createElement("div");
      fields.append(...columns.map((column) => control(row, column)));
      const tools = document.createElement("div");
      tools.className = "row-tools";
      const tool = (icon: string, label: string, disabled: boolean, action: () => void) => {
        const button = document.createElement("button");
        button.type = "button";
        button.title = label;
        button.setAttribute("aria-label", label);
        button.innerHTML = iconSvg(icon);
        button.disabled = disabled;
        button.addEventListener("click", () => { action(); render(); store(); });
        tools.append(button);
      };
      tool("arrow-up", "Lên trên", index === 0, () => rows.splice(index - 1, 0, ...rows.splice(index, 1)));
      tool("arrow-down", "Xuống dưới", index === rows.length - 1, () => rows.splice(index + 1, 0, ...rows.splice(index, 1)));
      tool("trash-2", "Xóa", false, () => rows.splice(index, 1));
      item.append(fields, tools);
      return item;
    }));
  };
  root.querySelector("[data-add]")!.addEventListener("click", async () => {
    const row: Row = {};
    if (columns.length === 1 && columns[0].kind === "image") {
      const url = await pickImage();
      if (!url) return;
      row[columns[0].name] = url;
    }
    rows.push(row);
    render();
    store();
    container.lastElementChild!.querySelector<HTMLElement>("input, textarea")?.focus();
  });
  render();
}

// Text editor, loaded only on pages that have one
const editors = document.querySelectorAll<HTMLElement>("[data-editor]");
if (editors.length > 0) import("./editor").then(({ setUpEditor }) => editors.forEach(setUpEditor));

// Suggested lengths for Google
for (const element of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-count]")) {
  const counter = document.createElement("small");
  const update = () => { counter.textContent = `${element.value.length} ký tự, nên dưới ${element.dataset.count}`; };
  element.after(counter);
  element.addEventListener("input", update);
  update();
}

// Deleting asks first. The buttons start disabled so that nothing is deleted before this is ready.
for (const form of document.querySelectorAll<HTMLFormElement>("[data-confirm]")) {
  form.querySelector("button")!.disabled = false;
  form.addEventListener("submit", async (event) => {
    if (form.dataset.confirmed) return;
    event.preventDefault();
    const submitter = event.submitter;
    if (await ask(form.dataset.confirm!, "Xóa", [], true)) {
      form.dataset.confirmed = "true";
      form.requestSubmit(submitter);
    }
  });
}

// Leaving with unsaved changes asks first
let dirty = false;
for (const form of document.querySelectorAll("[data-guard]")) {
  form.addEventListener("input", () => { dirty = true; });
  form.addEventListener("submit", () => { dirty = false; });
}
addEventListener("beforeunload", (event) => { if (dirty) event.preventDefault(); });
