function sheetError(message: string): Error {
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

function isObj(v: unknown): v is Record<string, any> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseFactory(raw: unknown): Record<string, any> {
  let v: unknown = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      throw sheetError("factory.json is not valid JSON");
    }
  }
  if (!isObj(v)) throw sheetError("factory.json is missing");
  if (!Array.isArray(v.steps)) throw sheetError("factory.json has no steps");
  return v;
}

function orderSteps(f: Record<string, any>): Record<string, any>[] {
  const steps: Record<string, any>[] = (f.steps as unknown[]).filter(isObj);
  const byId: Record<string, Record<string, any>> = {};
  for (const s of steps) byId[String(s.id)] = s;
  const flows: unknown[] = Array.isArray(f.flows) ? f.flows : [];
  const main = flows.find((x) => isObj(x) && Array.isArray(x.steps)) as Record<string, any> | undefined;
  const out: Record<string, any>[] = [];
  const seen: Record<string, boolean> = {};
  if (main) {
    for (const id of main.steps as unknown[]) {
      const s = byId[String(id)];
      if (s && !seen[String(s.id)]) {
        seen[String(s.id)] = true;
        out.push(s);
      }
    }
  }
  // append remaining steps respecting "after" where possible
  let remaining = steps.filter((s) => !seen[String(s.id)]);
  let guard = remaining.length + 1;
  while (remaining.length && guard-- > 0) {
    const next: Record<string, any>[] = [];
    for (const s of remaining) {
      const after: unknown[] = Array.isArray(s.after) ? s.after : [];
      if (after.every((a) => seen[String(a)] || !byId[String(a)])) {
        seen[String(s.id)] = true;
        out.push(s);
      } else next.push(s);
    }
    if (next.length === remaining.length) {
      for (const s of next) out.push(s);
      break;
    }
    remaining = next;
  }
  return out;
}

function buildHtml(f: Record<string, any>): string {
  const steps = orderSteps(f);
  const name = f.name ? String(f.name) : "Factory line";
  const title = f.summary ? `${name} — ${String(f.summary)}` : name;
  const boxes = steps
    .map((s) => {
      const kind = s.kind ? String(s.kind) : "step";
      const model = kind === "ai" && isObj(s.ai) && s.ai.model ? String(s.ai.model) : "";
      const label = model ? `${kind} · ${model}` : kind;
      return `<div class="box"><div class="id">${esc(s.id)}</div><div class="kind">${esc(label)}</div></div>`;
    })
    .join('<div class="arrow" aria-hidden="true"><svg width="16" height="28" viewBox="0 0 16 28"><line x1="8" y1="0" x2="8" y2="20" stroke="#555" stroke-width="2"/><polygon points="2,18 14,18 8,27" fill="#555"/></svg></div>');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=390">
<style>
*{box-sizing:border-box}
html,body{margin:0;padding:0;width:390px;max-width:390px;overflow-x:hidden;background:#fff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111}
.wrap{width:390px;padding:16px}
h1{margin:0 0 16px 0;font-size:16px;line-height:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.flow{display:flex;flex-direction:column;align-items:stretch}
.box{border:2px solid #333;border-radius:8px;padding:10px 12px;background:#f5f7fa;width:100%;overflow-wrap:anywhere;word-break:break-word}
.id{font-weight:600;font-size:15px}
.kind{font-size:13px;color:#444;margin-top:2px}
.arrow{display:flex;justify-content:center;height:28px}
</style></head><body><div class="wrap"><h1>${esc(title)}</h1><div class="flow">${boxes}</div></div></body></html>`;
}

export async function executeDrawSheet(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    render: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const raw = isObj(input) ? (input["factory.json"] ?? (input as any).factory ?? (input as any).factoryJson) : undefined;
  if (raw === undefined || raw === null) throw sheetError("factory.json is required");
  const factory = parseFactory(raw);
  const html = buildHtml(factory);

  let png = "";
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await deps.render("headless-browser", { html, width: 390 });
      const p = res && (res as any).png;
      if (typeof p !== "string" || !p) throw sheetError("render returned no png");
      png = p.replace(/^data:image\/png;base64,/, "");
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (lastErr !== null || !png) throw sheetError("sheet render failed after 2 attempts");

  let path = "sheet.png";
  try {
    const w = await deps.fs("write-design-dir", { path: "sheet.png", content: png, encoding: "base64" });
    if (w && typeof (w as any).path === "string" && (w as any).path) path = (w as any).path;
  } catch {
    throw sheetError("could not write sheet.png");
  }
  return { "sheet.png": path };
}