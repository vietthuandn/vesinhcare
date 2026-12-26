import sanitizeHtml from "sanitize-html";
import { query } from "./db";
import { entryUrl, TYPES, visibleEntries, type EntryInput, type EntryType } from "./entries";
import { getSettings, type Settings } from "./settings";
import { cleanHtml, plainText, safeUrl, slugify } from "./text";

export const MAX_ARTICLES = 30;
/** Replaced in the browser by what the person asks for. */
export const REQUEST_MARK = "{{YEU_CAU}}";

export interface BulkArticle {
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  meta_title: string;
  meta_description: string;
  cover: string;
  body: string;
}

export interface CheckedArticle extends BulkArticle {
  words: number;
  /** Why it cannot be posted. */
  errors: string[];
  /** Things to look at; `risky` ones leave the article unticked. */
  warnings: string[];
  risky: boolean;
}

const PAGES = ["/", "/gioi-thieu", "/lien-he", ...Object.values(TYPES).map((type) => `/${type.path}`)];
const isLocal = (url: string) => /^\/(?!\/)/.test(url);

function readArticle(value: unknown): BulkArticle {
  const row = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const text = (name: string, max: number) => (typeof row[name] === "string" ? row[name].trim().slice(0, max) : "");
  const title = text("title", 250);
  return {
    title,
    slug: slugify(text("slug", 200) || title),
    category: text("category", 200),
    excerpt: plainText(text("excerpt", 600)),
    meta_title: text("meta_title", 200),
    meta_description: text("meta_description", 400),
    cover: text("cover", 2000),
    body: text("body", 200_000),
  };
}

/** Turns links to this very site into addresses without the domain. */
function toLocal(url: string, origins: string[]): string {
  const parsed = URL.parse(url);
  return parsed && origins.includes(parsed.origin) ? parsed.pathname + parsed.search + parsed.hash : url;
}

/** Cleans the HTML, drops links to pages that do not exist here, and reports how many were dropped. */
function prepareBody(html: string, paths: Set<string>, origins: string[]) {
  let droppedLinks = 0;
  const body = sanitizeHtml(cleanHtml(html), {
    allowedTags: false,
    allowedAttributes: false,
    transformTags: {
      a: (tagName, attribs) => {
        const href = toLocal(attribs.href ?? "", origins);
        const missing = isLocal(href) && !paths.has(href.replace(/[?#].*$/, "").replace(/(.)\/+$/, "$1"));
        if (!href || missing) {
          droppedLinks++;
          return { tagName: "span", attribs: {} as Record<string, string> };
        }
        return { tagName, attribs: { ...attribs, href } };
      },
      img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, src: toLocal(attribs.src, origins) } }),
    },
  });
  return { body, droppedLinks };
}

/** Phone numbers and emails in the text that are not the company's own. */
export function unknownContacts(text: string, company: Pick<Settings["company"], "phone" | "phone2" | "zalo" | "email">): string[] {
  const digits = (value: string) => value.replace(/\D/g, "").replace(/^84(?=\d{9}$)/, "0");
  const own = [company.phone, company.phone2, company.zalo].map(digits);
  const phones = text.match(/(?<![\d.])(?:\+?84|0)(?:[\s.-]?\d){9}(?!\d)|(?<!\d)1[89]00(?:[\s.-]?\d){4,6}(?!\d)/g) ?? [];
  const emails = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? [];
  return [...new Set([
    ...phones.filter((phone) => !own.includes(digits(phone))),
    ...emails.filter((email) => email.toLowerCase() !== company.email.toLowerCase()),
  ])];
}

/** Checks uploaded articles against the site and each other. `planned` lists slugs that will be posted along with them. */
export async function checkArticles(values: unknown[], origins: string[], planned: string[] = []): Promise<CheckedArticle[]> {
  const articles = values.map(readArticle);
  const [entries, { company }] = await Promise.all([
    query<{ type: EntryType; slug: string; title: string }>("SELECT type, slug, title FROM entries"),
    getSettings(),
  ]);
  const paths = new Set([...PAGES, ...entries.map(entryUrl)]);
  for (const slug of [...planned, ...articles.map((article) => article.slug)]) paths.add(entryUrl({ type: "post", slug }));
  const taken = new Set(entries.filter((entry) => entry.type === "post").flatMap((entry) => [entry.slug, slugify(entry.title)]));

  return articles.map((article) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!article.title) errors.push("Thiếu tiêu đề (title).");
    if (!/<(p|h2|h3|ul|ol|table)\b/i.test(article.body)) errors.push("Nội dung (body) đang trống hoặc không phải HTML.");
    const names = [article.slug, slugify(article.title)].filter(Boolean);
    if (names.some((name) => taken.has(name))) errors.push("Bài này trùng tiêu đề hoặc đường dẫn với một bài đã có, nên được bỏ qua.");
    names.forEach((name) => taken.add(name));

    const { body, droppedLinks } = prepareBody(article.body, paths, origins);
    const text = plainText(body.replace(/<(?=\/?(p|h\d|li|td|th|br|div)\b)/gi, " <"));
    const words = text ? text.split(" ").length : 0;
    const contacts = unknownContacts([article.title, article.excerpt, article.meta_title, article.meta_description, text, ...(body.match(/(?:tel|mailto):[^"]+/g) ?? [])].join(" \n "), company);
    if (contacts.length > 0) warnings.push(`Có số điện thoại hoặc email không phải của công ty: ${contacts.join(", ")}.`);
    if (droppedLinks > 0) warnings.push(`Đã bỏ ${droppedLinks} link dẫn tới trang không có trên web (chữ vẫn giữ).`);
    if (errors.length === 0 && words < 600) warnings.push(`Bài hơi ngắn (${words} chữ).`);
    if (article.meta_title.length > 65) warnings.push(`Tiêu đề Google dài ${article.meta_title.length} ký tự, có thể bị cắt.`);
    if (article.meta_description.length > 165) warnings.push(`Mô tả Google dài ${article.meta_description.length} ký tự, có thể bị cắt.`);
    return { ...article, cover: safeUrl(toLocal(article.cover, origins)), body, words, errors, warnings, risky: contacts.length > 0 };
  });
}

/** What gets stored. Pictures were copied to this site beforehand, so any that still points elsewhere is dropped. */
export function toEntry(article: BulkArticle, status: EntryInput["status"]): EntryInput {
  return {
    type: "post", slug: article.slug, title: article.title, excerpt: article.excerpt,
    body: sanitizeHtml(article.body, {
      allowedTags: false, allowedAttributes: false,
      exclusiveFilter: (frame) => frame.tag === "img" && !isLocal(frame.attribs.src ?? ""),
    }),
    cover: isLocal(article.cover) ? article.cover : "", gallery: [], status, featured: false, sort: 100,
    meta_title: article.meta_title, meta_description: article.meta_description, extra: { category: article.category },
    expires_on: null, published_at: new Date(),
  };
}

/** The text to paste into an AI chat, filled with what the site holds right now. */
export async function buildPrompt(): Promise<string> {
  const [{ company }, services, projects, posts] = await Promise.all([
    getSettings(), visibleEntries("service"), visibleEntries("project"), visibleEntries("post", 200),
  ]);
  const phones = [company.phone, company.phone2].filter(Boolean);
  const categories = [...new Set(posts.map((post) => post.extra.category).filter(Boolean))].slice(0, 12);
  const pictures = [...services, ...projects].flatMap((entry) =>
    [...new Set([entry.cover, ...entry.gallery.map((item) => item.image)])].filter(isLocal).map((image) => `- ${image} : ${entry.title}`));
  const today = new Date().toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  const link = (entry: (typeof posts)[number]) => `- ${entry.title} : ${entryUrl(entry)}`;

  return `Bạn là người viết nội dung SEO tiếng Việt có kinh nghiệm về vệ sinh công nghiệp. Hãy viết bài cho website của ${company.name}, công ty vệ sinh công nghiệp tại TP. Hồ Chí Minh, rồi xuất kết quả thành MỘT file JSON để tôi tải thẳng lên website. Hôm nay là ${today}.

# YÊU CẦU CỦA TÔI
${REQUEST_MARK}

Nếu yêu cầu trên không ghi số bài thì viết 1 bài. Nếu cần nhiều hơn 5 bài, hãy làm 5 bài mỗi lần rồi hỏi tôi có làm tiếp không, để bài không bị viết vội.

# THÔNG TIN CÔNG TY (chỉ dùng đúng những gì ghi ở đây)
- Tên: ${company.name}${company.legal_name ? ` (${company.legal_name})` : ""}
${company.address ? `- Địa chỉ: ${company.address}\n` : ""}- Điện thoại: ${phones.join(" hoặc ")}
- Email: ${company.email}
- Không ghi bất kỳ số điện thoại, Zalo hay email nào khác.

# CÁCH VIẾT
1. Mỗi bài trả lời một nhu cầu tìm kiếm riêng, có một từ khóa chính và vài từ khóa liên quan. Các bài không được na ná nhau và không trùng với danh sách bài đã có ở cuối.
2. Mở bài trả lời thẳng câu hỏi của người đọc trong 2 đến 3 câu, có từ khóa chính một cách tự nhiên. Không nhồi từ khóa.
3. Dài khoảng 1.000 đến 1.800 chữ, tùy chủ đề. Mỗi đoạn phải có ích: các bước làm, cách chọn, lỗi thường gặp, ví dụ cụ thể, bảng so sánh, danh sách kiểm tra.
4. Văn phong tự nhiên, câu ngắn, dễ hiểu với người quản lý văn phòng, tòa nhà, nhà xưởng. Tránh câu sáo rỗng như "Trong thời đại ngày nay".
5. KHÔNG bịa. Không tự nghĩ ra số năm kinh nghiệm, số khách hàng, tên khách hàng, chứng nhận, giải thưởng, cam kết bồi thường, giá tiền hay khuyến mãi của công ty. Khi nói đến giá, giải thích các yếu tố ảnh hưởng và mời khảo sát.
6. Số liệu, quy định pháp luật hay tiêu chuẩn chỉ được nêu khi bạn đã tra được nguồn đáng tin, và phải kèm link tới nguồn đó. Không tra được thì bỏ.
7. Không chép nguyên văn từ trang khác. Không nói xấu công ty khác.
8. Cuối bài có mục "Câu hỏi thường gặp" gồm 3 đến 5 câu, sau đó là một đoạn mời liên hệ ngắn với link /lien-he và số điện thoại ở trên.

# ĐỊNH DẠNG HTML CỦA NỘI DUNG
- Chỉ dùng các thẻ: h2, h3, p, strong, em, ul, ol, li, table, thead, tbody, tr, th, td, blockquote, a, img, hr. Không dùng h1, không dùng Markdown, không dùng class, style hay script.
- Mỗi bài có ít nhất 4 mục h2, có h3 khi cần, có ít nhất 1 danh sách và 1 bảng nếu nội dung phù hợp. Ý quan trọng đặt trong blockquote.
- Bảng: <table><thead><tr><th>…</th></tr></thead><tbody><tr><td>…</td></tr></tbody></table>
- Ảnh đặt riêng một đoạn: <p><img src='LINK_ẢNH' alt='Mô tả ảnh bằng tiếng Việt'></p>
- Số điện thoại viết dạng link: <a href='tel:${(company.phone || "").replace(/\D/g, "")}'>${company.phone}</a>
- Chèn 3 đến 5 link nội bộ, chỉ chọn trong các danh sách bên dưới và chép đúng đường dẫn, ví dụ <a href='/lien-he'>liên hệ</a>.

# HÌNH ẢNH
- Mỗi bài có 1 ảnh đại diện (cover) và 2 đến 3 ảnh trong bài, đúng với nội dung đoạn văn, không lặp lại trong cùng một bài.
- Hãy tìm trên mạng ảnh mẫu được phép dùng lại miễn phí (Pexels, Pixabay, Unsplash, Wikimedia Commons). Dùng link trực tiếp tới file ảnh, ngang, rộng từ 1.000 pixel. Website sẽ tự tải ảnh về.
- CHỈ dùng link bạn đã thực sự mở hoặc nhìn thấy trong kết quả tìm kiếm. Tuyệt đối không đoán hay tự ghép link ảnh. Không dùng ảnh có logo hoặc chữ của công ty khác.
- Nếu không tìm được ảnh hoặc không có công cụ tìm web, hãy chọn trong "ẢNH CÓ SẴN" bên dưới, chép đúng đường dẫn, bắt đầu bằng dấu /.
- Nếu giấy phép yêu cầu ghi nguồn, thêm đoạn cuối bài: <p><em>Ảnh minh họa: tên tác giả, giấy phép, link nguồn.</em></p>

# FILE JSON CẦN XUẤT
Tạo file tên bai-viet.json để tôi tải về, mã hóa UTF-8, đúng cấu trúc sau. Nếu không tạo được file, hãy in toàn bộ JSON trong một khối mã và không viết gì khác.

{
  "articles": [
    {
      "title": "Tiêu đề bài, có từ khóa chính, dưới 90 ký tự",
      "slug": "duong-dan-khong-dau-ngan-gon",
      "category": "${categories[0] ?? "Kinh nghiệm"}",
      "excerpt": "Mô tả ngắn 1 đến 2 câu, hiện ở danh sách bài viết",
      "meta_title": "Tiêu đề trên Google, tối đa 60 ký tự",
      "meta_description": "Mô tả trên Google, 130 đến 155 ký tự, có từ khóa chính",
      "cover": "https://…/anh.jpg",
      "body": "<p>Mở bài…</p><h2>…</h2><p>…</p>"
    }
  ]
}

- Trong body, thuộc tính HTML dùng dấu nháy đơn (<a href='/lien-he'>). Dấu nháy kép trong câu văn viết là \\". Không xuống dòng bên trong một chuỗi.
- Nếu có công cụ chạy mã, hãy tạo file bằng json.dumps(..., ensure_ascii=False) rồi đọc lại bằng json.loads để chắc chắn file không lỗi.
- category chọn trong: ${categories.join(", ") || "Kinh nghiệm"}. Chỉ đặt tên mới khi không có mục nào hợp.
- Trước khi giao file, tự kiểm tra lại: không có thông tin bịa, đúng số điện thoại, link nội bộ và link ảnh đúng, JSON hợp lệ.

# TRANG DỊCH VỤ ĐỂ CHÈN LINK
${services.map(link).join("\n")}
- Công trình đã làm : /cong-trinh
- Sản phẩm : /san-pham
- Liên hệ : /lien-he

# BÀI ĐÃ CÓ (không viết trùng, có thể chèn link)
${posts.map(link).join("\n")}

# ẢNH CÓ SẴN
${pictures.slice(0, 80).join("\n")}
`;
}
