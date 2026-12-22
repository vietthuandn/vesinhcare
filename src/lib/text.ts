import sanitizeHtml from "sanitize-html";

/** "Vệ sinh Nhà xưởng" -> "ve-sinh-nha-xuong" */
export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

/** Keeps what the editor can produce and drops scripts, event handlers and unknown embeds. */
export function cleanHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "h2", "h3", "h4", "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "mark", "span", "sub", "sup", "code", "pre",
      "blockquote", "ul", "ol", "li", "a", "img", "figure", "figcaption", "div", "iframe",
      "table", "colgroup", "col", "thead", "tbody", "tr", "th", "td",
    ],
    allowedAttributes: {
      a: ["href", "target", "rel", "title"],
      img: ["src", "alt", "title", "width", "height", "loading"],
      iframe: ["src", "width", "height", "allowfullscreen", "title", "loading"],
      div: ["data-youtube-video"],
      th: ["colspan", "rowspan", "colwidth"],
      td: ["colspan", "rowspan", "colwidth"],
      ol: ["start"],
      "*": ["style"],
    },
    allowedStyles: {
      "*": {
        "text-align": [/^(left|right|center|justify)$/],
        color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s,.%]+\)$/i],
        "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s,.%]+\)$/i],
        "font-size": [/^\d+(\.\d+)?(px|em|rem)$/],
      },
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowedIframeHostnames: ["www.youtube.com", "www.youtube-nocookie.com", "www.google.com"],
    transformTags: {
      h1: "h2",
      img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: "lazy" } }),
      a: (tagName, attribs) => ({
        tagName,
        attribs: attribs.target === "_blank" ? { ...attribs, rel: "noopener" } : attribs,
      }),
    },
    exclusiveFilter: (frame) => (frame.tag === "iframe" || frame.tag === "img") && !frame.attribs.src,
  });
}

/** The words of a piece of HTML, on one line. */
export const plainText = (html: string) =>
  sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, " ").trim();

/** Returns the link if it is safe to put in an href or src, else an empty string. */
export function safeUrl(url: string | undefined): string {
  const value = (url ?? "").trim();
  return /^(https?:\/\/|\/(?!\/)|#|tel:|mailto:)/i.test(value) ? value : "";
}

export const telUrl = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

export const formatDate = (date: Date | string) =>
  new Date(date).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" });

export const formatDateTime = (date: Date | string) =>
  new Date(date).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });

/** JSON for a <script> block, safe against a "</script>" inside the data. */
export const scriptJson = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

/** Uploads are stored in two sizes; this points browsers at the small one for small slots. */
export function srcset(url: string): string | undefined {
  const match = /^(\/media\/[\w-]+)\.webp$/.exec(url);
  return match ? `${match[1]}-sm.webp 640w, ${url} 1600w` : undefined;
}
