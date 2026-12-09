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

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
}

interface Step {
  name: string;
  kind: string;
  model: string;
}

function normalizeSteps(factory: Record<string, unknown>): Step[] {
  const raw: unknown = factory.steps ?? factory.stages ?? factory.nodes ?? factory.line;
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (isObj(raw)) {
    list = Object.keys(raw).map((k) => {
      const v = (raw as Record<string, unknown>)[k];
      return isObj(v) ? { id: k, ...v } : { id: k };
    });
  }
  return list.map((s, i) => {
    if (!isObj(s)) return { name: str(s) || "step " + (i + 1), kind: "", model: "" };
    const name = str(s.name) || str(s.id) || str(s.label) || str(s.title) || "step " + (i + 1);
    const kind = str(s.kind) || str(s.type);
    let model = str(s.model);
    if (!model && isObj(s.model)) {
      const m = s.model as Record<string, unknown>;
      model = str(m.name) || str(m.id);
    }
    return { name, kind, model };
  });
}

function buildHtml(factory: Record<string, unknown>): { html: string; height: number } {
  const title = str(factory.title) || str(factory.name) || str(factory.id) || "Factory line";
  const steps = normalizeSteps(factory);
  const titleH = 52;
  const boxH = 76;
  const arrowH = 30;
  const pad = 16;
  const n = Math.max(steps.length, 1);
  const height = titleH + pad * 2 + n * boxH + (n - 1) * arrowH;

  const parts: string[] = [];
  if (steps.length === 0) {
    parts.push('<div class="box"><div class="nm">(no steps)</div></div>');
  }
  steps.forEach((s, i) => {
    if (i > 0) {
      parts.push(
        '<div class="arrow"><svg width="20" height="' + arrowH + '" viewBox="0 0 20 ' + arrowH +
          '"><line x1="10" y1="0" x2="10" y2="' + (arrowH - 7) +
          '" stroke="#475569" stroke-width="2"/><polygon points="4,' + (arrowH - 8) + " 16," + (arrowH - 8) + " 10," + arrowH +
          '" fill="#475569"/></svg></div>'
      );
    }
    parts.push(
      '<div class="box"><div class="nm">' + esc(s.name) + '</div><div class="meta"><span class="kind">' +
        esc(s.kind || "-") + '</span><span class="model">' + esc(s.model || "-") + "</span></div></div>"
    );
  });

  const css =
    "*{box-sizing:border-box}html,body{margin:0;padding:0;width:390px;max-width:390px;overflow-x:hidden;background:#f8fafc;" +
    "font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0f172a}" +
    ".wrap{width:390px;padding:0 " + pad + "px " + pad + "px}" +
    "h1{margin:0;height:" + titleH + "px;line-height:" + titleH + "px;font-size:18px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".box{height:" + boxH + "px;width:100%;border:2px solid #334155;border-radius:10px;background:#fff;padding:10px 12px;overflow:hidden}" +
    ".nm{font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".meta{margin-top:8px;display:flex;gap:8px;font-size:13px;min-width:0}" +
    ".kind{background:#e0f2fe;color:#075985;border-radius:6px;padding:3px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:45%}" +
    ".model{background:#f1f5f9;color:#334155;border-radius:6px;padding:3px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}" +
    ".arrow{height:" + arrowH + "px;display:flex;justify-content:center}";

  const html =
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=390,initial-scale=1"><style>' +
    css + '</style></head><body><div class="wrap"><h1>' + esc(title) + "</h1>" + parts.join("") + "</div></body></html>";
  return { html, height };
}

export async function executeDrawSheet(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    render: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  let factory: unknown = input ? input["factory.json"] : undefined;
  if (factory === undefined || factory === null || (typeof factory === "string" && factory.trim() === "")) {
    throw fail("factory.json is required");
  }
  if (typeof factory === "string") {
    try {
      factory = JSON.parse(factory);
    } catch {
      factory = { title: factory.slice(0, 80), steps: [] };
    }
  }
  if (Array.isArray(factory)) {
    factory = { steps: factory };
  }
  if (!isObj(factory)) {
    throw fail("factory.json is required");
  }

  const { html, height } = buildHtml(factory);

  let result: unknown;
  let ok = false;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 2 && !ok; attempt++) {
    try {
      result = await deps.render("headless-browser", {
        html,
        width: 390,
        height,
        fullPage: true,
        format: "png",
        output: "sheet.png",
      });
      ok = true;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!ok) {
    throw fail("sheet render failed after 2 attempts" + (lastErr instanceof Error ? ": " + lastErr.message : ""));
  }

  let data: unknown;
  if (isObj(result)) {
    data = result.png ?? result.data ?? result.image ?? result.content ?? result.base64 ?? result.path;
  } else if (result !== undefined && result !== null && result !== "") {
    data = result;
  }
  if (data === undefined || data === null || data === "") {
    data = "sheet.png";
  }

  try {
    await deps.fs("write-design-dir", {
      path: "sheet.png",
      content: data,
      encoding: "base64",
    });
  } catch (e) {
    throw fail("could not write sheet.png" + (e instanceof Error ? ": " + e.message : ""));
  }

  return { "sheet.png": data };
}