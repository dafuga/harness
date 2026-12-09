function sheetError(message) {
  const e = new Error(message);
  e.code = 'E_SHEET_RENDER';
  return e;
}

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseFactory(raw) {
  let f = raw;
  if (typeof f === 'string') {
    try { f = JSON.parse(f); } catch (_) { f = null; }
  }
  if (!f || typeof f !== 'object' || Array.isArray(f)) return { name: typeof raw === 'string' ? raw.slice(0, 60) : 'Factory line', steps: [] };
  if (!Array.isArray(f.steps)) return Object.assign({}, f, { steps: [] });
  return f;
}

function orderSteps(f) {
  const steps = f.steps.filter((s) => s && typeof s === 'object');
  const byId = new Map();
  steps.forEach((s) => { if (s.id != null) byId.set(String(s.id), s); });
  const out = [];
  const seen = new Set();
  const flow = Array.isArray(f.flows) && f.flows[0] && Array.isArray(f.flows[0].steps) ? f.flows[0].steps : [];
  flow.forEach((id) => {
    const s = byId.get(String(id));
    if (s && !seen.has(String(id))) { seen.add(String(id)); out.push(s); }
  });
  const rest = steps.filter((s) => !seen.has(String(s.id)));
  let guard = rest.length * rest.length + 1;
  while (rest.length && guard-- > 0) {
    const idx = rest.findIndex((s) => (Array.isArray(s.after) ? s.after : []).every((a) => seen.has(String(a)) || !byId.has(String(a))));
    const pick = rest.splice(idx < 0 ? 0 : idx, 1)[0];
    seen.add(String(pick.id));
    out.push(pick);
  }
  return out;
}

function buildHtml(f) {
  const steps = orderSteps(f);
  const title = f.summary ? String(f.name || '') + ' — ' + String(f.summary) : String(f.name || 'Factory line');
  const boxes = steps.map((s, i) => {
    const kind = String(s.kind || 'step');
    const model = kind === 'ai' && s.ai && s.ai.model ? String(s.ai.model) : '';
    const arrow = i < steps.length - 1 ? '<div class="arrow"><span class="shaft"></span><span class="head"></span></div>' : '';
    return '<div class="box"><div class="id">' + esc(s.id) + '</div>' +
      '<div class="meta"><span class="kind k-' + esc(kind.replace(/[^a-z0-9-]/gi, '')) + '">' + esc(kind) + '</span>' +
      (model ? '<span class="model">' + esc(model) + '</span>' : '') + '</div></div>' + arrow;
  }).join('');
  return '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=390, initial-scale=1">' +
    '<style>' +
    '*{box-sizing:border-box}' +
    'html,body{margin:0;padding:0;width:390px;max-width:390px;overflow-x:hidden;background:#fff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1a1a1a}' +
    '.sheet{width:390px;padding:16px;overflow:hidden}' +
    'h1{font-size:15px;margin:0 0 16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.box{width:100%;border:2px solid #333;border-radius:8px;padding:10px 12px;background:#f7f7fa}' +
    '.id{font-size:14px;font-weight:600;overflow-wrap:anywhere}' +
    '.meta{margin-top:6px;display:flex;flex-wrap:wrap;gap:6px;font-size:12px}' +
    '.kind{background:#dde4ff;border-radius:4px;padding:2px 6px}' +
    '.k-code{background:#d9f2e0}' +
    '.model{background:#fff0cf;border-radius:4px;padding:2px 6px;overflow-wrap:anywhere}' +
    '.arrow{display:flex;flex-direction:column;align-items:center;height:28px}' +
    '.shaft{width:2px;height:18px;background:#333}' +
    '.head{width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #333}' +
    '</style></head><body><div class="sheet" id="sheet"><h1>' + esc(title) + '</h1>' + boxes + '</div></body></html>';
}

function pickPng(res) {
  if (res == null) return null;
  if (typeof res === 'string') return res === '' ? null : res;
  if (typeof res !== 'object') return res;
  const keys = ['png', 'image', 'data', 'base64', 'content', 'bytes', 'file', 'path', 'screenshot', 'output', 'result'];
  for (const k of keys) {
    if (res[k] != null && res[k] !== '') return res[k];
  }
  return res;
}

export async function executeDrawSheet(input, deps) {
  const src = input && typeof input === 'object' ? input : {};
  const raw = src['factory.json'] !== undefined ? src['factory.json'] : src.factory;
  if (raw === undefined || raw === null || raw === '') {
    throw sheetError('factory.json is missing');
  }
  const factory = parseFactory(raw);
  const html = buildHtml(factory);

  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await deps.render('headless-browser', {
        html,
        width: 390,
        selector: '#sheet',
        fullPage: true,
        format: 'png',
      });
      const png = pickPng(res);
      if (png == null) throw sheetError('render returned no image');
      await deps.fs('write-design-dir', {
        path: 'sheet.png',
        content: png,
        encoding: 'base64',
      });
      return { 'sheet.png': png };
    } catch (e) {
      lastErr = e;
    }
  }
  throw sheetError('sheet render failed after 2 attempts' + (lastErr && lastErr.message ? ': ' + lastErr.message : ''));
}