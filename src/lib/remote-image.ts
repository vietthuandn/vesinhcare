import { lookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 9000;

/** An error whose message can be shown to the person. */
export class ImageError extends Error {}

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(address, prefix, "ipv4");
// Tunnels that can wrap a private IPv4 address.
blocked.addSubnet("2001::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");
const publicIpv6 = new BlockList();
publicIpv6.addSubnet("2000::", 3, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  return family === 6 && publicIpv6.check(address, "ipv6") && !blocked.check(address, "ipv6");
}

/** Checks the very address that gets connected to, so a name cannot point elsewhere between check and use. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, found) => {
    const addresses = found as LookupAddress[];
    if (error) return callback(error, "", 0);
    if (addresses.length === 0 || !addresses.every((item) => isPublicAddress(item.address))) {
      return callback(new ImageError("Link ảnh trỏ tới địa chỉ không được phép."), "", 0);
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

function parseUrl(address: string, base?: string): URL {
  const url = URL.parse(address, base);
  if (!url || !/^https?:$/.test(url.protocol) || url.port || url.username || url.password) throw new ImageError("Link ảnh không hợp lệ.");
  // A bare address skips the lookup above, so it is checked here.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) throw new ImageError("Link ảnh trỏ tới địa chỉ không được phép.");
  return url;
}

function request(url: URL, signal: AbortSignal): Promise<{ status: number; location?: string; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const headers = { "User-Agent": "Mozilla/5.0 (compatible; ImageImport/1.0)", Accept: "image/avif,image/webp,image/*,text/html;q=0.5" };
    client.get(url, { lookup: publicLookup, signal, headers }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("error", reject);
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BYTES) response.destroy(new ImageError("Ảnh nặng quá 10 MB."));
        else chunks.push(chunk);
      });
      response.on("end", () => resolve({ status: response.statusCode ?? 0, location: response.headers.location, body: Buffer.concat(chunks) }));
    }).on("error", reject);
  });
}

/** Recognises a picture by its first bytes, whatever the server claims it is. SVG is left out because it can hold scripts. */
export function imageType(data: Buffer): string | undefined {
  const text = data.toString("latin1", 0, 16);
  if (text.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (text.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (/^GIF8[79]a/.test(text)) return "image/gif";
  if (/^RIFF[^]{4}WEBP/.test(text)) return "image/webp";
  if (/^ftypavi[fs]/.test(text.slice(4))) return "image/avif";
}

/** The main picture a web page names for sharing. */
export function sharedPicture(html: string): string | undefined {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (!/(property|name)\s*=\s*["']?(og:image|twitter:image)(:url|:secure_url)?["'\s>]/i.test(tag)) continue;
    const content = /content\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(tag);
    if (content) return (content[1] ?? content[2]).replace(/&amp;/g, "&");
  }
}

/** Downloads a picture from an untrusted link. A link to a web page gives the picture that page is shared with. */
export async function fetchImage(address: string): Promise<{ data: Buffer; type: string }> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = parseUrl(address);
  let fromPage = false;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const { status, location, body } = await request(url, signal);
      if (status >= 300 && status < 400 && location) {
        url = parseUrl(location, url.href);
        continue;
      }
      if (status !== 200) throw new ImageError(status === 404 ? "Link ảnh không tồn tại." : `Trang chứa ảnh từ chối (mã ${status}).`);
      const type = imageType(body);
      if (type) return { data: body, type };
      const picture = fromPage ? undefined : sharedPicture(body.toString("utf8", 0, 500_000));
      if (!picture) throw new ImageError("Link này không phải ảnh.");
      fromPage = true;
      url = parseUrl(picture, url.href);
    }
  } catch (error) {
    if (error instanceof ImageError) throw error;
    throw new ImageError(signal.aborted ? "Trang chứa ảnh phản hồi quá chậm." : "Không kết nối được tới trang chứa ảnh.");
  }
  throw new ImageError("Link ảnh chuyển hướng quá nhiều lần.");
}
