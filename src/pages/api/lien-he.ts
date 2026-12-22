import type { APIRoute } from "astro";
import { query } from "../../lib/db";
import { allowRequest, field, isEmail, json } from "../../lib/request";

const THANKS = "Đã nhận được yêu cầu. Chúng tôi sẽ liên hệ lại với bạn.";

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  // Hidden field that only bots fill in.
  if (field(form, "website", 10)) return json(200, THANKS);

  const name = field(form, "name", 100);
  const phone = field(form, "phone", 20);
  const email = field(form, "email", 150);
  if (!name) return json(400, "Vui lòng nhập họ và tên.");
  if (phone.replace(/\D/g, "").length < 8) return json(400, "Số điện thoại chưa đúng.");
  if (email && !isEmail(email)) return json(400, "Email chưa đúng.");
  if (!(await allowRequest(context, "contact", 5, 3600))) return json(429, "Bạn đã gửi nhiều lần. Vui lòng gọi điện hoặc thử lại sau.");

  await query("INSERT INTO contacts (name, phone, email, service, message) VALUES ($1, $2, $3, $4, $5)", [
    name, phone, email, field(form, "service", 200), field(form, "message", 3000),
  ]);
  return json(200, THANKS);
};
