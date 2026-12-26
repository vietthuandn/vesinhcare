import type { APIRoute } from "astro";
import { checkArticles, MAX_ARTICLES, toEntry } from "../../../lib/bulk";
import { refreshPublicPages } from "../../../lib/cache";
import { entryUrl, saveEntry } from "../../../lib/entries";
import { siteOrigin } from "../../../lib/origin";
import { json } from "../../../lib/request";

/** {action: "check", articles} reports on a file; {action: "save", article, status, planned} posts one article. */
export const POST: APIRoute = async ({ request, url, locals }) => {
  if (!locals.user?.master) return json(403, "Chỉ tài khoản quản lý chính dùng được tính năng này.");
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json(415, "Dữ liệu không hợp lệ.");
  const input = await request.json().catch(() => null);
  const origins = [url.origin, siteOrigin(url), "https://vesinhcarevn.net", "https://www.vesinhcarevn.net"].filter(Boolean);

  if (input?.action === "check" && Array.isArray(input.articles)) {
    if (input.articles.length > MAX_ARTICLES) return json(400, `Mỗi lần tải lên tối đa ${MAX_ARTICLES} bài.`);
    return Response.json({ articles: await checkArticles(input.articles, origins) });
  }
  if (input?.action === "save") {
    const planned = Array.isArray(input.planned) ? input.planned.map(String).slice(0, MAX_ARTICLES) : [];
    const [article] = await checkArticles([input.article], origins, planned);
    if (article.errors.length > 0) return json(409, article.errors.join(" "));
    const entry = toEntry(article, input.status === "draft" ? "draft" : "published");
    const id = await saveEntry(null, entry);
    if (!id) return json(409, "Đường dẫn của bài này đã được dùng.");
    await refreshPublicPages(locals);
    return Response.json({ id, url: entryUrl(entry) });
  }
  return json(400, "Dữ liệu không hợp lệ.");
};
