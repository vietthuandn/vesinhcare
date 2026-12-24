/** Reads the articles out of what an AI returned: a JSON file, or a chat answer with JSON in it. */
export function parseArticles(text: string): unknown[] {
  // Raw line breaks are not allowed inside JSON strings, and mean nothing outside them.
  const flat = text.replace(/[\u0000-\u001f\ufeff]+/g, " ");
  const start = flat.search(/[[{]/);
  const end = Math.max(flat.lastIndexOf("}"), flat.lastIndexOf("]"));
  if (start < 0 || end < start) throw new Error("Không thấy dữ liệu JSON. Hãy nhờ AI xuất lại đúng file JSON.");
  const source = flat.slice(start, end + 1);
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch (error) {
    try {
      // The usual slip: HTML attributes in plain double quotes, such as <a href="/lien-he">.
      data = JSON.parse(source.replace(/(<[a-z][^<>]*>)/gi, (tag) => tag.replace(/=\s*"([^"\\]*)"/g, "='$1'")));
    } catch {
      throw new Error(`File JSON bị lỗi nên chưa đọc được. Hãy gửi lại cho AI câu này: "File JSON không hợp lệ (${(error as Error).message}). Hãy sửa và xuất lại toàn bộ file."`);
    }
  }
  const list = Array.isArray(data) ? data : ((data as { articles?: unknown }).articles ?? [data]);
  if (!Array.isArray(list) || list.length === 0) throw new Error("File không có bài viết nào.");
  return list;
}
