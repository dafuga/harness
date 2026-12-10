function fail(message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = "E_SHEET_RENDER";
  return e;
}

function esc(v: unknown): string {
  return String(v === undefined || v === null ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function readFactory(input: Record<string, unknown>): Record<string, unknown> {
  let raw: unknown = undefined;
  if (input && input["factory.json"] !== undefined) raw = input["factory.json"];
  else if (input && input["factory"] !== undefined) raw = input["factory"];
  else if (input && Array.isArray((input as Record<string, unknown>).steps)) raw = input;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      throw fail("factory.json is not valid JSON");
    }
  }
  if (!isObj(raw)) throw fail("factory.json is required");
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) {
    throw fail("factory.json has no steps");
  }
  return raw;
}

function orderSteps(f: Record<string, unknown>): Record<string, unknown>[] {
  const steps = (f.steps as unknown[]).filter(isObj);
  const byId = new Map<string, Record<string, unknown>>();
  for (const s of steps) byId.set(String(s.id), s);
  const out: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  const flows = Array.isArray(f.flows) ? f.flows : [];
  const first = flows.find(isObj);
  if (first && Array.isArray(first.steps)) {
    for (const id of first.steps) {
      const k = String(id);
      const s = byId.get(k);
      if (s && !seen.has(k)) {
        seen.add(k);
        out.push(s);
      }
    }
  }
  for (const s of steps) {
    const k = String(s.id);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(s);
    }
  }
  return out;
}

function buildHtml(f: Record<string, unknown>): string {
  const steps = orderSteps(f);
  const name = esc(f.name || "Factory line");
  const summary = f.summary ? " – " + esc(f.summary) : "";
  const boxes = steps
    .map((s, i) => {
      const kind = String(s.kind || "step");
      let label = kind;
      if (kind === "ai" && isObj(s.ai) && s.ai.model) {
        label = "ai · " + String(s.ai.model);
      }
      const arrow =
        i < steps.length - 1
          ? '<div class="arrow"><span class="line"></span><span class="head"></span></div>'
          : "";
      return (
        '<div class="box ' + esc(kind) + '">' +
        '<div class="id">' + esc(s.id) + "</div>" +
        '<div class="meta">' + esc(label) + "</div>" +
        "</div>" + arrow
      );
    })
    .join("");
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=390">' +
    "<style>" +
    "*{box-sizing:border-box}" +
    "html,body{margin:0;padding:0;width:390px;max-width:390px;overflow-x:hidden;background:#fff;" +
    "font-family:Helvetica,Arial,sans-serif;color:#1a1a1a}" +
    ".wrap{width:390px;padding:16px}" +
    ".title{width:100%;font-size:16px;font-weight:700;white-space:nowrap;overflow:hidden;" +
    "text-overflow:ellipsis;margin:0 0 16px 0}" +
    ".box{width:100%;border:2px solid #333;border-radius:8px;padding:10px 12px;background:#f4f6fa;" +
    "overflow-wrap:anywhere;word-break:break-word}" +
    ".box.ai{background:#eaf1ff;border-color:#2a5bd7}" +
    ".box.code{background:#eef8ee;border-color:#2e7d32}" +
    ".id{font-size:15px;font-weight:600}" +
    ".meta{font-size:12px;color:#444;margin-top:4px}" +
    ".arrow{display:flex;flex-direction:column;align-items:center;height:28px}" +
    ".line{width:2px;height:20px;background:#333}" +
    ".head{width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;" +
    "border-top:8px solid #333}" +
    "</style></head><body><div class=\"wrap\">" +
    '<h1 class="title">' + name + summary + "</h1>" +
    boxes +
    "</div></body></html>"
  );
}

export async function executeDrawSheet(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    render: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const factory = readFactory(input);
  const html = buildHtml(factory);

  let png: string | null = null;
  for (let attempt = 0; attempt < 2 && png === null; attempt++) {
    try {
      const res = await deps.render("headless-browser", { html, width: 390 });
      if (res && typeof res.png === "string" && res.png.length > 0) {
        png = res.png;
      }
    } catch {
      png = null;
    }
  }
  if (png === null) throw fail("sheet render failed after 2 attempts");

  let path = "sheet.png";
  try {
    const w = await deps.fs("write-design-dir", {
      path: "sheet.png",
      content: png,
      encoding: "base64",
    });
    if (w && typeof w.path === "string" && w.path) path = w.path;
  } catch {
    throw fail("could not write sheet.png");
  }
  return { "sheet.png": path };
}