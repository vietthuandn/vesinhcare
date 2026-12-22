import type { APIRoute } from "astro";
import { query } from "../../lib/db";
import { allowRequest, field, isEmail, json } from "../../lib/request";

const THANKS = "Đã đăng ký nhận tin.";

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  if (field(form, "website", 10)) return json(200, THANKS);
  const email = field(form, "email", 150).toLowerCase();
  if (!isEmail(email)) return json(400, "Email chưa đúng.");
  if (!(await allowRequest(context, "subscribe", 5, 3600))) return json(429, "Bạn đã gửi nhiều lần. Vui lòng thử lại sau.");
  await query("INSERT INTO subscribers (email) VALUES ($1) ON CONFLICT DO NOTHING", [email]);
  return json(200, THANKS);
};
