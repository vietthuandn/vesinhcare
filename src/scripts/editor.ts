import { Editor } from "@tiptap/core";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import Youtube from "@tiptap/extension-youtube";
import StarterKit from "@tiptap/starter-kit";
import { ask } from "./dialog";
import { pickImage, uploadImage } from "./images";

/** Adds "https://" when someone types a bare domain, and leaves internal links alone. */
const normalizeLink = (link: string) => (/^([a-z]+:|\/|#)/i.test(link) ? link : `https://${link}`);

export function setUpEditor(root: HTMLElement) {
  const textarea = root.querySelector("textarea")!;
  const surface = root.querySelector<HTMLElement>(".surface")!;
  const toolbar = root.querySelector<HTMLElement>(".toolbar")!;
  const blockSelect = toolbar.querySelector<HTMLSelectElement>("[data-block]")!;
  const sizeSelect = toolbar.querySelector<HTMLSelectElement>("[data-size]")!;
  let sourceMode = false;

  const insertFiles = (files: FileList | undefined): boolean => {
    const images = [...(files ?? [])].filter((file) => file.type.startsWith("image/"));
    for (const file of images) {
      uploadImage(file)
        .then((src) => insertImage(src, ""))
        .catch((error: Error) => ask(error.message, "Đóng", []));
    }
    return images.length > 0;
  };

  const editor = new Editor({
    element: surface,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] }, link: { openOnClick: false, HTMLAttributes: { rel: null, target: null } } }),
      TextStyleKit, Highlight.configure({ multicolor: true }), Image, TableKit, Youtube.configure({ width: 800, height: 450 }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: textarea.value,
    editorProps: {
      attributes: { class: "rich", "aria-label": "Nội dung" },
      // Text copied from Word or a web page often comes with a picture of itself; keep the text then.
      handlePaste: (_view, event) => !event.clipboardData?.getData("text/html") && insertFiles(event.clipboardData?.files),
      handleDrop: (_view, event, _slice, moved) => {
        if (moved || !insertFiles(event.dataTransfer?.files)) return false;
        event.preventDefault();
        return true;
      },
    },
    onUpdate: () => {
      textarea.value = editor.isEmpty ? "" : editor.getHTML();
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    },
    onTransaction: () => refresh(),
  });

  const run = () => editor.chain().focus();
  // The new line after the picture keeps the next typed text from replacing it.
  const insertImage = (src: string, alt: string) =>
    run().insertContent([{ type: "image", attrs: { src, alt } }, { type: "paragraph" }]).run();
  const commands: Record<string, () => unknown> = {
    undo: () => run().undo().run(),
    redo: () => run().redo().run(),
    bold: () => run().toggleBold().run(),
    italic: () => run().toggleItalic().run(),
    underline: () => run().toggleUnderline().run(),
    strike: () => run().toggleStrike().run(),
    clear: () => run().unsetAllMarks().clearNodes().run(),
    left: () => run().setTextAlign("left").run(),
    center: () => run().setTextAlign("center").run(),
    right: () => run().setTextAlign("right").run(),
    justify: () => run().setTextAlign("justify").run(),
    bullets: () => run().toggleBulletList().run(),
    numbers: () => run().toggleOrderedList().run(),
    quote: () => run().toggleBlockquote().run(),
    rule: () => run().setHorizontalRule().run(),
    unlink: () => run().extendMarkRange("link").unsetLink().run(),
    link: async () => {
      const current = editor.getAttributes("link");
      const { from, to } = editor.state.selection;
      const needsText = from === to && !editor.isActive("link");
      const values = await ask("Chèn link", "Chèn", [
        ...(needsText ? [{ name: "text", label: "Chữ hiển thị" }] : []),
        { name: "href", label: "Địa chỉ", value: current.href ?? "" },
        { name: "blank", label: "Mở ở tab mới", type: "checkbox", value: current.target === "_blank" ? "on" : "" },
      ]);
      if (!values?.href) return;
      const attributes = { href: normalizeLink(values.href), target: values.blank ? "_blank" : null };
      if (needsText) run().insertContent({ type: "text", text: values.text || values.href, marks: [{ type: "link", attrs: attributes }] }).run();
      else run().extendMarkRange("link").setLink(attributes).run();
    },
    image: async () => {
      const current = editor.isActive("image") ? editor.getAttributes("image") : null;
      const src = current?.src ?? (await pickImage());
      if (!src) return;
      const values = await ask("Mô tả ảnh cho Google", "Xong", [{ name: "alt", label: "Ảnh chụp gì?", value: current?.alt ?? "" }]);
      if (current && !values) return;
      if (current) run().updateAttributes("image", { alt: values!.alt }).run();
      else insertImage(src, values?.alt ?? "");
    },
    video: async () => {
      const values = await ask("Chèn video YouTube", "Chèn", [{ name: "src", label: "Link video" }]);
      if (values?.src && !run().setYoutubeVideo({ src: values.src }).run()) await ask("Link này không phải link YouTube.", "Đóng", []);
    },
    table: () => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    row: () => run().addRowAfter().run(),
    column: () => run().addColumnAfter().run(),
    "delete-row": () => run().deleteRow().run(),
    "delete-column": () => run().deleteColumn().run(),
    "delete-table": () => run().deleteTable().run(),
    source: () => {
      sourceMode = !sourceMode;
      if (!sourceMode) editor.commands.setContent(textarea.value, { emitUpdate: true });
      textarea.hidden = !sourceMode;
      surface.hidden = sourceMode;
      refresh();
    },
  };
  toolbar.addEventListener("click", (event) => {
    const command = (event.target as HTMLElement).closest<HTMLElement>("[data-command]")?.dataset.command;
    if (command) commands[command]();
  });
  blockSelect.addEventListener("change", () => {
    const level = Number(blockSelect.value);
    if (level) run().setHeading({ level: level as 2 | 3 | 4 }).run();
    else run().setParagraph().run();
  });
  sizeSelect.addEventListener("change", () => {
    if (sizeSelect.value) run().setFontSize(sizeSelect.value).run();
    else run().unsetFontSize().run();
  });
  toolbar.querySelector<HTMLInputElement>("[data-color]")!.addEventListener("change", (event) => run().setColor((event.target as HTMLInputElement).value).run());
  toolbar.querySelector<HTMLInputElement>("[data-highlight]")!.addEventListener("change", (event) => run().setHighlight({ color: (event.target as HTMLInputElement).value }).run());

  const active: Record<string, () => boolean> = {
    bold: () => editor.isActive("bold"), italic: () => editor.isActive("italic"), underline: () => editor.isActive("underline"),
    strike: () => editor.isActive("strike"), bullets: () => editor.isActive("bulletList"), numbers: () => editor.isActive("orderedList"),
    quote: () => editor.isActive("blockquote"), link: () => editor.isActive("link"), image: () => editor.isActive("image"),
    center: () => editor.isActive({ textAlign: "center" }), right: () => editor.isActive({ textAlign: "right" }),
    justify: () => editor.isActive({ textAlign: "justify" }), source: () => sourceMode,
  };
  function refresh() {
    for (const [command, isActive] of Object.entries(active)) {
      toolbar.querySelector(`[data-command="${command}"]`)!.setAttribute("aria-pressed", String(isActive()));
    }
    for (const control of toolbar.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>("button, select, input")) {
      control.disabled = sourceMode && control.dataset.command !== "source";
    }
    blockSelect.value = String([2, 3, 4].find((level) => editor.isActive("heading", { level })) ?? 0);
    sizeSelect.value = editor.getAttributes("textStyle").fontSize ?? "";
    if (sizeSelect.selectedIndex < 0) sizeSelect.value = "";
    toolbar.querySelector<HTMLElement>(".table-tools")!.hidden = sourceMode || !editor.isActive("table");
  }
  refresh();
}
