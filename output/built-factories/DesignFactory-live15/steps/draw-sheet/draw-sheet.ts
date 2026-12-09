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
    .replace(/"/g, "&quot;");
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function readFactory(input: Record<string, unknown>): Record<string, unknown> {
  let raw: unknown = isObj(input) ? input["factory.json"] : undefined;
  if (raw === undefined && isObj(input)) raw = input["factory"];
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
  const steps = (f.steps as unknown[]).filter(isObj) as Record<string, unknown>[];
  const byId = new Map<string, Record<string, unknown>>();
  for (const s of steps) byId.set(String(s.id), s);
  const out: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  const flows = Array.isArray(f.flows) ? f.flows : [];
  const first = flows.find(isObj) as Record<string, unknown> | undefined;
  if (first && Array.isArray(first.steps)) {
    for (const id of first.steps) {
      const s = byId.get(String(id));
      if (s && !seen.has(String(id))) {
        seen.add(String(id));
        out.push(s);
      }
    }
  }
  for (const s of steps) {
    if (!seen.has(String(s.id))) {
      seen.add(String(s.id));
      out.push(s);
    }
  }
  return out;
}

function buildHtml(f: Record<string, unknown>): string {
  const steps = orderSteps(f);
  const title = [f.name, f.summary]
    .filter((x) => typeof x === "string" && x)
    .join(" - ");
  const boxes = steps
    .map((s, i) => {
      const kind = esc(s.kind);
      const ai = isObj(s.ai) ? s.ai : undefined;
      const model = ai && ai.model ? esc(ai.model) : "";
      const arrow =
        i < steps.length - 1
          ? '<div class="arrow" aria-hidden="true"><svg width="20" height="28" viewBox="0 0 20 28"><line x1="10" y1="0" x2="10" y2="20" stroke="#475569" stroke-width="2"/><polygon points="3,18 17,18 10,27" fill="#475569"/></svg></div>'
          : "";
      return (
        '<div class="box"><div class="id">' +
        esc(s.id) +
        '</div><div class="meta"><span class="kind ' +
        kind +
        '">' +
        kind +
        "</span>" +
        (model ? '<span class="model">' + model + "</span>" : "") +
        "</div></div>" +
        arrow
      );
    })
    .join("");
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=390">' +
    "<style>" +
    "*{box-sizing:border-box;max-width:100%}" +
    "html,body{margin:0;padding:0;width:390px;overflow-x:hidden;background:#f8fafc;font-family:system-ui,Arial,sans-serif;color:#0f172a}" +
    ".wrap{width:390px;padding:16px}" +
    "h1{font-size:16px;margin:0 0 16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".line{display:flex;flex-direction:column;align-items:center}" +
    ".box{width:100%;background:#fff;border:2px solid #334155;border-radius:10px;padding:10px 12px;overflow-wrap:anywhere}" +
    ".id{font-weight:700;font-size:15px}" +
    ".meta{margin-top:6px;display:flex;flex-wrap:wrap;gap:6px;font-size:12px}" +
    ".kind{background:#e2e8f0;border-radius:999px;padding:2px 8px}" +
    ".kind.ai{background:#ddd6fe}.kind.code{background:#bbf7d0}" +
    ".model{background:#fef3c7;border-radius:999px;padding:2px 8px;overflow-wrap:anywhere}" +
    ".arrow{height:28px;line-height:0}" +
    "</style></head><body><div class=\"wrap\"><h1>" +
    esc(title || "Factory line") +
    '</h1><div class="line">' +
    boxes +
    "</div></div></body></html>"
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

  let png: unknown = undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const reply = await deps.render("headless-browser", {
        html,
        width: 390,
        fullPage: true,
        format: "png",
      });
      const r = isObj(reply) ? reply : {};
      const p = r.png ?? r.data ?? r.base64 ?? r.image;
      if (p === undefined || p === null || p === "") {
        throw fail("empty render result");
      }
      png = p;
      break;
    } catch {
      png = undefined;
    }
  }
  if (png === undefined) throw fail("sheet render failed after 2 attempts");

  let written: Record<string, unknown>;
  try {
    written = await deps.fs("write-design-dir", {
      path: "sheet.png",
      data: png,
      encoding: "base64",
    });
  } catch {
    throw fail("sheet.png could not be written");
  }
  const w = isObj(written) ? written : {};
  return { "sheet.png": typeof w.path === "string" && w.path ? w.path : "sheet.png" };
}