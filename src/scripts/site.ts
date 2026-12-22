// Menu
const toggle = document.querySelector<HTMLButtonElement>(".menu-toggle");
toggle?.addEventListener("click", () => {
  const open = document.body.classList.toggle("menu-open");
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Đóng menu" : "Mở menu");
});
for (const button of document.querySelectorAll<HTMLButtonElement>(".submenu-toggle")) {
  button.addEventListener("click", () => {
    const open = button.parentElement!.classList.toggle("open");
    button.setAttribute("aria-expanded", String(open));
  });
}

// Forms are sent without leaving the page
for (const form of document.querySelectorAll<HTMLFormElement>("[data-async-form]")) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = form.querySelector<HTMLElement>(".form-status")!;
    const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
    button.disabled = true;
    status.className = "form-status";
    status.textContent = "Đang gửi…";
    try {
      const response = await fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } });
      const { message } = await response.json();
      status.textContent = message;
      status.classList.add(response.ok ? "ok" : "error");
      if (response.ok) form.reset();
    } catch {
      status.textContent = "Chưa gửi được. Vui lòng thử lại hoặc gọi điện cho chúng tôi.";
      status.classList.add("error");
    }
    button.disabled = false;
  });
}

// Banner slides
const slides = [...document.querySelectorAll<HTMLElement>(".slide")];
if (slides.length > 1) {
  const dots = [...document.querySelectorAll<HTMLButtonElement>(".slide-dots button")];
  let current = 0;
  let timer = 0;
  const show = (index: number) => {
    current = (index + slides.length) % slides.length;
    slides.forEach((slide, i) => {
      slide.classList.toggle("active", i === current);
      slide.inert = i !== current;
    });
    dots.forEach((dot, i) => dot.setAttribute("aria-current", String(i === current)));
  };
  const play = () => {
    clearInterval(timer);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) timer = window.setInterval(() => show(current + 1), 6500);
  };
  dots.forEach((dot, i) => dot.addEventListener("click", () => { show(i); play(); }));
  const hero = document.querySelector(".hero")!;
  hero.addEventListener("mouseenter", () => clearInterval(timer));
  hero.addEventListener("mouseleave", play);
  show(0);
  play();
}

// Product and project photos
const main = document.querySelector<HTMLImageElement>(".gallery-main img");
for (const thumb of document.querySelectorAll<HTMLButtonElement>(".gallery-thumbs button")) {
  thumb.addEventListener("click", () => {
    if (!main) return;
    main.removeAttribute("srcset");
    main.src = thumb.dataset.image!;
    document.querySelector(".gallery-thumbs [aria-current=true]")?.setAttribute("aria-current", "false");
    thumb.setAttribute("aria-current", "true");
  });
}

// Visits and people online, shown on the admin dashboard
function visitorId(): string {
  try {
    const saved = localStorage.getItem("visitor");
    if (saved) return saved;
    const id = crypto.randomUUID();
    localStorage.setItem("visitor", id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}
const visitor = visitorId();
const report = (view: boolean) =>
  navigator.sendBeacon("/api/luot-xem", JSON.stringify({ visitor, view, path: location.pathname }));
report(true);
setInterval(() => document.visibilityState === "visible" && report(false), 120_000);
