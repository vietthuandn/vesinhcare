import type { Backup } from "../lib/backup";
import { ask } from "./dialog";

/** Pictures travel inside the file as data URLs, so one file holds everything. */
interface BackupFile { data: Backup; images: Record<string, { full: string; small: string }> }

const root = document.querySelector<HTMLElement>("[data-backup]")!;
const status = root.querySelector<HTMLElement>("[role=status]")!;
const download = root.querySelector<HTMLButtonElement>("[data-download]")!;
const picker = root.querySelector<HTMLInputElement>("input[type=file]")!;

async function request(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init);
  if (response.status === 401) throw new Error("Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.");
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message ?? "Có lỗi xảy ra. Vui lòng thử lại.");
  return response;
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function run(work: () => Promise<string>) {
  download.disabled = picker.disabled = true;
  try {
    status.textContent = await work();
  } catch (error) {
    status.textContent = `Chưa xong: ${error instanceof Error ? error.message : "có lỗi xảy ra."}`;
  }
  download.disabled = picker.disabled = false;
}

download.addEventListener("click", () => run(async () => {
  status.textContent = "Đang gom dữ liệu…";
  const data: Backup = await (await request("/api/admin/sao-luu")).json();
  const images: BackupFile["images"] = {};
  const missing: string[] = [];
  for (const [index, { key, name }] of data.media.entries()) {
    status.textContent = `Đang gom ảnh ${index + 1}/${data.media.length}…`;
    const [full, small] = await Promise.all([fetch(`/media/${key}.webp`), fetch(`/media/${key}-sm.webp`)]);
    if (full.status === 404 || small.status === 404) { missing.push(String(name)); continue; }
    if (!full.ok || !small.ok) throw new Error(`không tải được ảnh ${name}.`);
    images[String(key)] = { full: await toDataUrl(await full.blob()), small: await toDataUrl(await small.blob()) };
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify({ data, images } satisfies BackupFile)], { type: "application/json" }));
  link.download = `ve-sinh-care-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  const lost = missing.length ? ` Có ${missing.length} ảnh không còn trên máy chủ: ${missing.join(", ")}.` : "";
  return `Đã tải tệp sao lưu với ${data.entries.length} nội dung và ${Object.keys(images).length} ảnh.${lost}`;
}));

picker.addEventListener("change", async () => {
  const file = picker.files?.[0];
  if (!file) return;
  if (await ask("Thay toàn bộ nội dung đang có trên trang này bằng dữ liệu trong tệp?", "Thay nội dung", [], true)) {
    await run(async () => {
      let backup: BackupFile;
      try {
        backup = JSON.parse(await file.text());
      } catch {
        throw new Error("không đọc được tệp này.");
      }
      const images = Object.entries(backup?.images ?? {});
      for (const [index, [key, { full, small }]] of images.entries()) {
        status.textContent = `Đang đưa ảnh lên ${index + 1}/${images.length}…`;
        const form = new FormData();
        form.append("key", key);
        form.append("full", await (await fetch(full)).blob(), "full.webp");
        form.append("small", await (await fetch(small)).blob(), "small.webp");
        await request("/api/admin/sao-luu/anh", { method: "POST", body: form });
      }
      status.textContent = "Đang đưa bài viết và cài đặt vào…";
      const body = await new Response(new Blob([JSON.stringify(backup.data)]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
      await request("/api/admin/sao-luu", { method: "POST", body, headers: { "Content-Type": "application/gzip" } });
      return `Đã đưa vào ${backup.data.entries.length} nội dung và ${images.length} ảnh.`;
    });
  }
  picker.value = "";
});
