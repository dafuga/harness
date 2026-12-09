export async function executeDrawSheet(input: Record<string, unknown>, deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; render: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (message: string): Error => {
    const e = new Error(message) as Error & { code: string };
    e.code = "E_SHEET_RENDER";
    return e;
  };

  let raw: unknown = input ? (input as Record<string, unknown>)["factory.json"] : undefined;
  if (raw === undefined || raw === null || raw === "") throw fail("factory.json is required");
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch { throw fail("factory.json is not valid JSON"); }
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw fail("factory.json must be an object");
  const factory = raw as Record<string, unknown>;
  if (!Array.isArray(factory.steps)) throw fail("factory.json has no steps");

  const esc = (v: unknown): string =>
    String(v === undefined || v === null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  const name = typeof factory.name === "string" && factory.name ? factory.name : "Factory";
  const summary = typeof factory.summary === "string" ? factory.summary : "";
  const title = summary ? name + " — " + summary : name;

  const steps = (factory.steps as unknown[]).filter((s) => s && typeof s === "object") as Record<string, unknown>[];

  const boxes = steps.map((s, i) => {
    const kind = typeof s.kind === "string" ? s.kind : "step";
    const mock = s.mock && typeof s.mock === "object" ? (s.mock as Record<string, unknown>) : {};
    const modelRaw = s.model !== undefined ? s.model : mock.model;
    const model = typeof modelRaw === "string" && modelRaw ? modelRaw : "";
    const label = model ? kind + " / " + model : kind;
    const arrow = i < steps.length - 1 ? '<div class="arrow"><span class="line"></span><span class="head"></span></div>' : "";
    return '<div class="box"><div class="id">' + esc(s.id) + '</div><div class="kind">' + esc(label) + "</div></div>" + arrow;
  }).join("");

  const body = boxes || '<div class="box"><div class="id">(no steps)</div></div>';
  const height = 24 + 44 + Math.max(1, steps.length) * 84 + 16;

  const html =
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=390">' +
    "<style>" +
    "*{box-sizing:border-box}" +
    "html,body{margin:0;padding:0;width:390px;max-width:390px;overflow-x:hidden;background:#fff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111}" +
    ".sheet{width:390px;padding:16px;display:flex;flex-direction:column;align-items:center}" +
    "h1{margin:0 0 16px;font-size:15px;line-height:20px;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}" +
    ".box{width:100%;border:2px solid #222;border-radius:8px;padding:10px 12px;background:#f5f7fa;text-align:center;overflow-wrap:anywhere}" +
    ".id{font-weight:600;font-size:14px}" +
    ".kind{font-size:12px;color:#444;margin-top:4px}" +
    ".arrow{display:flex;flex-direction:column;align-items:center;height:28px}" +
    ".line{width:2px;height:18px;background:#222}" +
    ".head{width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #222}" +
    "</style></head><body><div class=\"sheet\"><h1>" + esc(title) + "</h1>" + body + "</div></body></html>";

  let rendered: Record<string, unknown> | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await deps.render("headless-browser", {
        html,
        width: 390,
        height,
        fullPage: true,
        format: "png",
        name: "sheet.png",
      });
      rendered = r && typeof r === "object" ? r : {};
      break;
    } catch {
      rendered = undefined;
    }
  }
  if (!rendered) throw fail("sheet render failed after 2 attempts");

  const content = rendered.png ?? rendered.data ?? rendered.image ?? rendered.content ?? rendered.bytes;
  let written: Record<string, unknown> = {};
  try {
    const w = await deps.fs("write-design-dir", {
      path: "sheet.png",
      name: "sheet.png",
      content,
      encoding: "base64",
    });
    written = w && typeof w === "object" ? w : {};
  } catch {
    throw fail("could not write sheet.png");
  }

  const ref = typeof written.path === "string" && written.path ? written.path : "sheet.png";
  return { "sheet.png": ref };
}