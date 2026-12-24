import type { CheckedArticle } from "../lib/bulk";
import { parseArticles } from "../lib/bulk-file";
import { pickImage, uploadImage } from "./images";

interface Picture {
  state: "loading" | "ready" | "failed";
  /** Address on this site, once it has one. */
  url?: string;
  /** Downloaded, not uploaded yet: that waits until the article is posted. */
  file?: File;
  preview: string;
  message: string;
}
interface Item { article: CheckedArticle; root: HTMLElement; checkbox: HTMLInputElement; sources: string[]; done: boolean }

const root = document.querySelector<HTMLElement>("[data-bulk]")!;
const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!;
const status = find("status");
const progress = find("progress");
const publish = find<HTMLButtonElement>("publish");
let items: Item[] = [];
let pictures = new Map<string, Picture>();
let working = false;

function say(element: HTMLElement, text: string, isError = false) {
  element.textContent = text;
  element.classList.toggle("error", isError);
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

// Step 1: the prompt
const prompt = find<HTMLTextAreaElement>("prompt");
const request = find<HTMLTextAreaElement>("request");
const template = prompt.value;
const fillPrompt = () => {
  prompt.value = template.replace(root.dataset.mark!, () => request.value.trim() || "[Ghi yêu cầu của bạn ở đây: chủ đề, số bài, khu vực, đối tượng đọc]");
};
fillPrompt();
request.addEventListener("input", fillPrompt);
find("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(prompt.value);
    find("copied").textContent = request.value.trim() ? "Đã copy. Dán vào AI để viết bài." : "Đã copy. Bạn chưa ghi yêu cầu, nhớ điền vào prompt sau khi dán.";
  } catch {
    prompt.closest("details")!.open = true;
    prompt.select();
    find("copied").textContent = "Trình duyệt chặn copy. Prompt đã được chọn sẵn, hãy bấm Ctrl+C.";
  }
});

// Step 2: the file
async function post(body: object) {
  const response = await fetch("/api/admin/hang-loat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (response.status === 401) throw new Error("Phiên đăng nhập đã hết. Vui lòng đăng nhập lại ở tab khác rồi thử lại.");
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message ?? "Có lỗi trên máy chủ. Vui lòng thử lại.");
  return result;
}

async function read(getTexts: () => Promise<string[]>) {
  if (working) return;
  working = true;
  find("review").hidden = true;
  say(progress, "");
  say(status, "Đang đọc file…");
  try {
    const articles = (await getTexts()).flatMap(parseArticles);
    const checked: CheckedArticle[] = (await post({ action: "check", articles })).articles;
    for (const picture of pictures.values()) if (picture.file) URL.revokeObjectURL(picture.preview);
    pictures = new Map();
    items = checked.map(makeItem);
    find("items").replaceChildren(...items.map((item) => item.root));
    find("review").hidden = false;
    refresh();
    say(status, `Đã đọc ${checked.length} bài. Đang lấy ảnh…`);
    await loadPictures();
    const failed = [...pictures.values()].filter((picture) => picture.state === "failed").length;
    say(status, `Đã đọc ${checked.length} bài, ${pictures.size - failed}/${pictures.size} ảnh dùng được. Xem lại ở bước 3.`);
  } catch (error) {
    say(status, (error as Error).message, true);
  } finally {
    working = false;
    refresh();
  }
}

const fileInput = find<HTMLInputElement>("file");
const readFiles = (files: FileList | null | undefined) => {
  const list = [...(files ?? [])];
  if (list.length > 0) read(() => Promise.all(list.map((file) => file.text())));
};
fileInput.addEventListener("change", () => { readFiles(fileInput.files); fileInput.value = ""; });
const drop = root.querySelector<HTMLElement>(".drop")!;
drop.addEventListener("dragover", (event) => event.preventDefault());
drop.addEventListener("drop", (event) => { event.preventDefault(); readFiles(event.dataTransfer?.files); });
find("read").addEventListener("click", () => read(async () => [find<HTMLTextAreaElement>("paste").value]));

// Pictures
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

/** Whether the browser can show the picture. */
const opens = (url: string) => new Promise<boolean>((resolve) => {
  const image = new Image();
  image.onload = () => resolve(true);
  image.onerror = () => resolve(false);
  image.src = url;
});

async function loadPicture(source: string, picture: Picture) {
  try {
    if (source.startsWith("/")) {
      if (!(await opens(source))) throw new Error("Ảnh không có trên web.");
      Object.assign(picture, { url: source, preview: source });
    } else {
      const response = await fetch(`/api/admin/lay-anh?url=${encodeURIComponent(source)}`);
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message ?? "Không lấy được ảnh.");
      const blob = await response.blob();
      const preview = URL.createObjectURL(blob);
      if (!(await opens(preview))) throw new Error("Tệp ảnh bị lỗi.");
      const name = decodeURIComponent(source.split(/[?#]/)[0].split("/").pop() || "anh").slice(-80);
      Object.assign(picture, { file: new File([blob], name, { type: blob.type }), preview });
    }
    picture.state = "ready";
  } catch (error) {
    picture.state = "failed";
    picture.message = (error as Error).message;
  }
}

async function loadPictures() {
  const queue = [...pictures];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      await loadPicture(...next);
      refresh();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

// Step 3: review
function makeItem(article: CheckedArticle): Item {
  const sources = new Set<string>(article.cover ? [article.cover] : []);
  for (const image of parse(article.body).images) sources.add(image.getAttribute("src")!);
  for (const source of sources) if (!pictures.has(source)) pictures.set(source, { state: "loading", preview: "", message: "" });

  const element = make("div", "bulk-item");
  const label = make("label", "check");
  const checkbox = make("input");
  checkbox.type = "checkbox";
  checkbox.checked = article.errors.length === 0 && !article.risky;
  checkbox.disabled = article.errors.length > 0;
  checkbox.addEventListener("change", refresh);
  label.append(checkbox, article.title || "(Không có tiêu đề)");
  element.append(label, make("small", "", [`/tin-tuc/${article.slug}`, article.category, `${article.words} chữ`].filter(Boolean).join(" · ")));
  for (const [className, messages] of [["warnings error", article.errors], ["warnings", article.warnings]] as const) {
    if (messages.length === 0) continue;
    const list = make("ul", className);
    list.append(...messages.map((message) => make("li", "", message)));
    element.append(list);
  }
  if (article.errors.length === 0) {
    const details = make("details");
    details.append(make("summary", "", "Xem trước bài"), make("div", "rich"));
    element.append(make("div", "bulk-images"), details);
  }
  return { article, root: element, checkbox, sources: article.errors.length === 0 ? [...sources] : [], done: false };
}

/** The article's HTML with every picture at the address `address` gives. Pictures without one are taken out. */
function withPictures(html: string, address: (picture: Picture) => string | undefined): HTMLElement {
  const { body } = parse(html);
  for (const image of [...body.querySelectorAll("img")]) {
    const url = address(pictures.get(image.getAttribute("src")!)!);
    if (url) {
      image.src = url;
      continue;
    }
    const parent = image.parentElement!;
    const holder = parent.tagName === "FIGURE" ? parent : image;
    const block = holder.parentElement!;
    holder.remove();
    if (block !== body && !block.textContent!.trim() && !block.querySelector("img")) block.remove();
  }
  return body;
}

function refresh() {
  for (const item of items) {
    if (item.article.errors.length > 0) continue;
    item.root.querySelector(".bulk-images")!.replaceChildren(...item.sources.map((source) => {
      const picture = pictures.get(source)!;
      const figure = make("figure", picture.state);
      if (picture.state === "ready") {
        const image = make("img");
        image.src = picture.preview;
        image.alt = "";
        figure.append(image);
      } else {
        figure.append(make("div", "none", picture.state === "loading" ? "Đang lấy…" : "Ảnh lỗi"));
      }
      if (source === item.article.cover) figure.append(make("span", "", "Ảnh đại diện"));
      if (picture.message) figure.append(make("div", "", picture.message));
      if (picture.state !== "loading" && !item.done) {
        const change = make("button", "button small outline", "Đổi ảnh");
        change.type = "button";
        change.disabled = working;
        change.addEventListener("click", async () => {
          const url = await pickImage();
          if (!url) return;
          Object.assign(picture, { state: "ready", url, file: undefined, preview: url, message: "" });
          refresh();
        });
        figure.append(change);
      }
      return figure;
    }));
    item.root.querySelector(".rich")!.replaceChildren(...withPictures(item.article.body, (picture) => picture.preview || undefined).childNodes);
  }
  const count = items.filter((item) => item.checkbox.checked && !item.done).length;
  publish.textContent = `Đăng ${count} bài`;
  publish.disabled = working || count === 0;
}

/** Uploads a picture the first time an article needs it. */
async function settle(source: string): Promise<string> {
  const picture = pictures.get(source)!;
  if (picture.state !== "ready") return "";
  picture.url ??= await uploadImage(picture.file!);
  return picture.url;
}

publish.addEventListener("click", async () => {
  const chosen = items.filter((item) => item.checkbox.checked && !item.done);
  const publishAs = find<HTMLSelectElement>("publish-as").value;
  const planned = chosen.map((item) => item.article.slug);
  let posted = 0;
  working = true;
  for (const item of items) item.checkbox.disabled = true;
  refresh();
  for (const [index, item] of chosen.entries()) {
    say(progress, `Đang đăng bài ${index + 1}/${chosen.length}: ${item.article.title}`);
    item.root.querySelector(".result")?.remove();
    const result = make("p", "result bulk-status");
    try {
      const { article } = item;
      for (const source of item.sources) await settle(source);
      const body = withPictures(article.body, (picture) => picture.url);
      const cover = (article.cover && pictures.get(article.cover)!.url) || body.querySelector("img")?.getAttribute("src") || "";
      const saved = await post({ action: "save", status: publishAs, planned, article: { ...article, cover, body: body.innerHTML } });
      item.done = true;
      posted++;
      const view = make("a", "", "Xem bài");
      view.href = `${saved.url}?xem-truoc`;
      const edit = make("a", "", "Sửa bài");
      edit.href = `/admin/bai-viet/${saved.id}`;
      for (const link of [view, edit]) link.target = "_blank";
      result.append(publishAs === "draft" ? "Đã lưu bản nháp. " : "Đã đăng. ", view, " · ", edit);
    } catch (error) {
      say(result, `Chưa đăng được: ${(error as Error).message}`, true);
    }
    item.root.querySelector("small")!.after(result);
  }
  working = false;
  for (const item of items) item.checkbox.disabled = item.done || item.article.errors.length > 0;
  say(progress, `Xong: ${posted}/${chosen.length} bài đã lưu.`, posted < chosen.length);
  refresh();
});

addEventListener("beforeunload", (event) => {
  if (working || items.some((item) => item.checkbox.checked && !item.done)) event.preventDefault();
});
