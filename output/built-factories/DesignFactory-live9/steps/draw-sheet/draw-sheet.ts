type Rec = Record<string, unknown>;
type Deps = {
  fs: (action: string, request: Rec) => Promise<Rec>;
  render: (action: string, request: Rec) => Promise<Rec>;
};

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

function isRec(v: unknown): v is Rec {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseFactory(raw: unknown): Rec {
  let v: unknown = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      throw fail("factory.json is not valid JSON");
    }
  }
  if (isRec(v) && isRec(v["factory.json"])) v = v["factory.json"];
  if (Array.isArray(v)) v = { steps: v };
  if (!isRec(v)) throw fail("factory.json must be an object");
  return v;
}

function pickSteps(f: Rec): Rec[] {
  const cands = [f.steps, f.stages, f.nodes, f.line, f.pipeline];
  for (const c of cands) {
    if (Array.isArray(c)) {
      return c.map((s, i) =>
        isRec(s) ? s : { id: typeof s === "string" ? s : "step " + (i + 1) }
      );
    }
  }
  throw fail("factory.json has no steps");
}

function buildHtml(f: Rec, steps: Rec[]): string {
  const title = String(f.title ?? f.name ?? f.id ?? "Factory line");
  const parts: string[] = [];
  steps.forEach((s, i) => {
    const name = s.name ?? s.id ?? s.title ?? "step " + (i + 1);
    const kind = s.kind ?? s.type ?? "";
    const model = s.model ?? s.modelId ?? "";
    if (i > 0) parts.push('<div class="arrow"><span class="shaft"></span><span class="head"></span></div>');
    parts.push(
      '<div class="box"><div class="n">' + esc(i + 1) + ". " + esc(name) + "</div>" +
        (kind !== "" ? '<div class="row"><span class="k">kind</span><span class="v">' + esc(kind) + "</span></div>" : "") +
        (model !== "" ? '<div class="row"><span class="k">model</span><span class="v">' + esc(model) + "</span></div>" : "") +
        "</div>"
    );
  });
  const css =
    "*{box-sizing:border-box}html,body{margin:0;padding:0;width:390px;max-width:390px;overflow-x:hidden;background:#fff;font-family:Helvetica,Arial,sans-serif;color:#1a1a1a}" +
    ".sheet{width:390px;padding:16px;overflow:hidden}" +
    "h1{font-size:16px;margin:0 0 14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".box{width:100%;border:2px solid #2b4c7e;border-radius:8px;padding:10px 12px;background:#eef3fa}" +
    ".n{font-weight:bold;font-size:14px;margin-bottom:4px;overflow-wrap:anywhere}" +
    ".row{font-size:12px;display:flex;gap:8px;overflow-wrap:anywhere}.k{color:#555;width:44px;flex:none}.v{flex:1;min-width:0}" +
    ".arrow{display:flex;flex-direction:column;align-items:center;height:26px}" +
    ".shaft{width:2px;flex:1;background:#2b4c7e}" +
    ".head{width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #2b4c7e}";
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=390"><style>' +
    css + '</style></head><body><div class="sheet"><h1>' + esc(title) + "</h1>" +
    parts.join("") + "</div></body></html>"
  );
}

export async function executeDrawSheet(input: Record<string, unknown>, deps: Deps): Promise<Record<string, unknown>> {
  const raw = input ? (input["factory.json"] ?? input["factory"]) : undefined;
  if (raw === undefined || raw === null || raw === "") {
    throw fail("missing required input factory.json");
  }
  const factory = parseFactory(raw);
  const steps = pickSteps(factory);
  const html = buildHtml(factory, steps);

  let rendered: Rec | undefined;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      rendered = await deps.render("headless-browser", {
        html,
        width: 390,
        fullPage: true,
        format: "png",
        output: "sheet.png",
      });
      lastErr = undefined;
      break;
    } catch (e) {
      lastErr = e;
      rendered = undefined;
    }
  }
  if (!rendered) {
    const msg = lastErr instanceof Error ? lastErr.message : "render failed";
    throw fail("sheet render failed after 2 attempts: " + msg);
  }

  const png = rendered.png ?? rendered.image ?? rendered.data ?? rendered.content ?? rendered.bytes;
  try {
    const w = await deps.fs("write-design-dir", {
      path: "sheet.png",
      content: png === undefined ? rendered : png,
      encoding: "binary",
    });
    const p = (w && (w.path ?? w.file)) as unknown;
    return { "sheet.png": typeof p === "string" && p ? p : "sheet.png" };
  } catch (e) {
    throw fail("could not write sheet.png: " + (e instanceof Error ? e.message : "error"));
  }
}
