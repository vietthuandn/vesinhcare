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

    fetch("/api/admin/anh").then((response) => response.json()).then((images: { url: string; thumb: string; name: string }[]) => {
      const library = dialog.querySelector(".library")!;
      for (const image of images) {
        const button = document.createElement("button");
        button.type = "button";
        button.title = image.name;
        const picture = document.createElement("img");
        picture.src = image.thumb;
        picture.alt = image.name;
        picture.loading = "lazy";
        button.append(picture);
        button.addEventListener("click", () => finish(image.url));
        library.append(button);
      }
    }).catch(() => { status.textContent = "Chưa tải được danh sách ảnh cũ."; });
  });
}
