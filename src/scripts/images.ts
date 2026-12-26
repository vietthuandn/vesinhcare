import { iconSvg } from "../lib/icons";
import { ask } from "./dialog";

interface LibraryImage { key: string; url: string; thumb: string; name: string; used: boolean }

/** Resizes a picture in the browser, so uploads are small and pages load fast. */
async function toWebp(source: ImageBitmap, maxWidth: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxWidth / source.width, 2400 / source.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
  if (blob?.type !== "image/webp") throw new Error("Trình duyệt này chưa hỗ trợ tải ảnh. Vui lòng dùng Chrome, Edge hoặc Firefox.");
  return blob;
}

export async function uploadImage(file: File): Promise<string> {
  let source: ImageBitmap;
  try {
    source = await createImageBitmap(file);
  } catch {
    throw new Error(`Không đọc được tệp ${file.name}. Vui lòng dùng ảnh JPG, PNG hoặc WebP.`);
  }
  const form = new FormData();
  form.append("full", await toWebp(source, 1600, 0.82), file.name);
  form.append("small", await toWebp(source, 640, 0.78), file.name);
  const response = await fetch("/api/admin/anh", { method: "POST", body: form });
  if (response.status === 401) throw new Error("Phiên đăng nhập đã hết. Vui lòng đăng nhập lại ở tab khác rồi thử lại.");
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message ?? "Chưa tải được ảnh. Vui lòng thử lại.");
  return result.url;
}

/** Whether the form on this page has the picture, saved or not. */
const onThisPage = (key: string) =>
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].some((field) => field.value.includes(key));

async function deleteImage(key: string): Promise<void> {
  const response = await fetch(`/api/admin/anh?key=${encodeURIComponent(key)}`, { method: "DELETE" });
  if (response.status === 401) throw new Error("Phiên đăng nhập đã hết. Vui lòng đăng nhập lại ở tab khác rồi thử lại.");
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message ?? "Chưa xóa được ảnh. Vui lòng thử lại.");
}

/** Opens a window to upload a picture or reuse an earlier one. Resolves to null when closed. */
export function pickImage(): Promise<string | null> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "picker";
    dialog.innerHTML = `
      <header><h2>Chọn ảnh</h2><button type="button" class="button small plain" data-close>Đóng</button></header>
      <label class="drop"><input type="file" accept="image/*" />Bấm để tải ảnh lên, hoặc kéo ảnh vào đây</label>
      <p class="picker-status" role="status"></p>
      <div class="library"></div>`;
    const status = dialog.querySelector<HTMLElement>(".picker-status")!;
    const drop = dialog.querySelector<HTMLElement>(".drop")!;
    let result: string | null = null;
    const finish = (url: string) => { result = url; dialog.close(); };
    const upload = async (file?: File) => {
      if (!file) return;
      status.textContent = "Đang tải ảnh lên…";
      try {
        finish(await uploadImage(file));
      } catch (error) {
        status.textContent = (error as Error).message;
      }
    };
    dialog.querySelector("input")!.addEventListener("change", (event) => upload((event.target as HTMLInputElement).files?.[0]));
    drop.addEventListener("dragover", (event) => event.preventDefault());
    drop.addEventListener("drop", (event) => { event.preventDefault(); upload(event.dataTransfer?.files[0]); });
    dialog.querySelector("[data-close]")!.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { dialog.remove(); resolve(result); });
    document.body.append(dialog);
    dialog.showModal();

    const libraryItem = (image: LibraryImage) => {
      const item = document.createElement("div");
      item.className = "library-item";
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "choose";
      choose.title = image.name;
      const picture = document.createElement("img");
      picture.src = image.thumb;
      picture.alt = image.name;
      picture.loading = "lazy";
      choose.append(picture);
      choose.addEventListener("click", () => finish(image.url));
      item.append(choose);
      if (image.used || onThisPage(image.key)) {
        const badge = document.createElement("span");
        badge.className = "in-use";
        badge.textContent = "Đang dùng";
        item.append(badge);
        return item;
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove";
      remove.title = "Xóa ảnh";
      remove.setAttribute("aria-label", `Xóa ảnh ${image.name}`);
      remove.innerHTML = iconSvg("trash-2");
      remove.addEventListener("click", async () => {
        if (!(await ask("Xóa hẳn ảnh này? Ảnh đã xóa không lấy lại được.", "Xóa", [], true))) return;
        remove.disabled = true;
        status.textContent = "Đang xóa ảnh…";
        try {
          await deleteImage(image.key);
          item.remove();
          status.textContent = "Đã xóa ảnh.";
        } catch (error) {
          remove.disabled = false;
          status.textContent = (error as Error).message;
        }
      });
      item.append(remove);
      return item;
    };
    fetch("/api/admin/anh").then((response) => response.json()).then((images: LibraryImage[]) => {
      dialog.querySelector(".library")!.append(...images.map(libraryItem));
    }).catch(() => { status.textContent = "Chưa tải được danh sách ảnh cũ."; });
  });
}
