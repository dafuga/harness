const FONT: number[] = [
0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x5F,0x00,0x00,0x00,0x07,0x00,0x07,0x00,0x14,0x7F,0x14,0x7F,0x14,
0x24,0x2A,0x7F,0x2A,0x12,0x23,0x13,0x08,0x64,0x62,0x36,0x49,0x56,0x20,0x50,0x00,0x08,0x07,0x03,0x00,
0x00,0x1C,0x22,0x41,0x00,0x00,0x41,0x22,0x1C,0x00,0x2A,0x1C,0x7F,0x1C,0x2A,0x08,0x08,0x3E,0x08,0x08,
0x00,0x80,0x70,0x30,0x00,0x08,0x08,0x08,0x08,0x08,0x00,0x00,0x60,0x60,0x00,0x20,0x10,0x08,0x04,0x02,
0x3E,0x51,0x49,0x45,0x3E,0x00,0x42,0x7F,0x40,0x00,0x72,0x49,0x49,0x49,0x46,0x21,0x41,0x49,0x4D,0x33,
0x18,0x14,0x12,0x7F,0x10,0x27,0x45,0x45,0x45,0x39,0x3C,0x4A,0x49,0x49,0x31,0x41,0x21,0x11,0x09,0x07,
0x36,0x49,0x49,0x49,0x36,0x46,0x49,0x49,0x29,0x1E,0x00,0x00,0x14,0x00,0x00,0x00,0x40,0x34,0x00,0x00,
0x00,0x08,0x14,0x22,0x41,0x14,0x14,0x14,0x14,0x14,0x00,0x41,0x22,0x14,0x08,0x02,0x01,0x59,0x09,0x06,
0x3E,0x41,0x5D,0x59,0x4E,0x7C,0x12,0x11,0x12,0x7C,0x7F,0x49,0x49,0x49,0x36,0x3E,0x41,0x41,0x41,0x22,
0x7F,0x41,0x41,0x41,0x3E,0x7F,0x49,0x49,0x49,0x41,0x7F,0x09,0x09,0x09,0x01,0x3E,0x41,0x41,0x51,0x73,
0x7F,0x08,0x08,0x08,0x7F,0x00,0x41,0x7F,0x41,0x00,0x20,0x40,0x41,0x3F,0x01,0x7F,0x08,0x14,0x22,0x41,
0x7F,0x40,0x40,0x40,0x40,0x7F,0x02,0x1C,0x02,0x7F,0x7F,0x04,0x08,0x10,0x7F,0x3E,0x41,0x41,0x41,0x3E,
0x7F,0x09,0x09,0x09,0x06,0x3E,0x41,0x51,0x21,0x5E,0x7F,0x09,0x19,0x29,0x46,0x26,0x49,0x49,0x49,0x32,
0x03,0x01,0x7F,0x01,0x03,0x3F,0x40,0x40,0x40,0x3F,0x1F,0x20,0x40,0x20,0x1F,0x3F,0x40,0x38,0x40,0x3F,
0x63,0x14,0x08,0x14,0x63,0x03,0x04,0x78,0x04,0x03,0x61,0x59,0x49,0x4D,0x43,0x00,0x7F,0x41,0x41,0x41,
0x02,0x04,0x08,0x10,0x20,0x00,0x41,0x41,0x41,0x7F,0x04,0x02,0x01,0x02,0x04,0x40,0x40,0x40,0x40,0x40,
0x00,0x03,0x07,0x08,0x00,0x20,0x54,0x54,0x78,0x40,0x7F,0x28,0x44,0x44,0x38,0x38,0x44,0x44,0x44,0x28,
0x38,0x44,0x44,0x28,0x7F,0x38,0x54,0x54,0x54,0x18,0x00,0x08,0x7E,0x09,0x02,0x18,0xA4,0xA4,0x9C,0x78,
0x7F,0x08,0x04,0x04,0x78,0x00,0x44,0x7D,0x40,0x00,0x20,0x40,0x40,0x3D,0x00,0x7F,0x10,0x28,0x44,0x00,
0x00,0x41,0x7F,0x40,0x00,0x7C,0x04,0x78,0x04,0x78,0x7C,0x08,0x04,0x04,0x78,0x38,0x44,0x44,0x44,0x38,
0xFC,0x18,0x24,0x24,0x18,0x18,0x24,0x24,0x18,0xFC,0x7C,0x08,0x04,0x04,0x08,0x48,0x54,0x54,0x54,0x24,
0x04,0x04,0x3F,0x44,0x24,0x3C,0x40,0x40,0x20,0x7C,0x1C,0x20,0x40,0x20,0x1C,0x3C,0x40,0x30,0x40,0x3C,
0x44,0x28,0x10,0x28,0x44,0x4C,0x90,0x90,0x90,0x7C,0x44,0x64,0x54,0x4C,0x44,0x00,0x08,0x36,0x41,0x00,
0x00,0x00,0x77,0x00,0x00,0x00,0x41,0x36,0x08,0x00,0x02,0x01,0x02,0x04,0x02,
];

const SHEET_WIDTH = 390;
const MAX_STEPS = 200;

function fail(message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = "E_SHEET_RENDER";
  throw err;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (isObj(v)) {
    for (const k of ["name", "id", "label", "model"]) {
      if (typeof v[k] === "string" && (v[k] as string).trim()) return (v[k] as string).trim();
    }
  }
  return "";
}

interface Step { name: string; kind: string; model: string }
interface Factory { title: string; steps: Step[] }

function parseFactory(raw: unknown): Factory {
  let f: unknown = raw;
  if (typeof f === "string") {
    try { f = JSON.parse(f); } catch { fail("factory.json is not valid JSON"); }
  }
  if (!isObj(f)) fail("factory.json must be an object");
  const obj = f as Record<string, unknown>;
  const inner = isObj(obj.factory) ? (obj.factory as Record<string, unknown>) : undefined;
  let list: unknown;
  for (const src of [obj, inner]) {
    if (!src) continue;
    for (const k of ["steps", "stages", "line", "nodes", "pipeline"]) {
      if (src[k] !== undefined && src[k] !== null) { list = src[k]; break; }
    }
    if (list !== undefined) break;
  }
  let items: unknown[] = [];
  if (Array.isArray(list)) items = list;
  else if (isObj(list)) {
    items = Object.keys(list).map((k) => {
      const v = (list as Record<string, unknown>)[k];
      return isObj(v) ? { id: k, ...v } : { id: k, kind: v };
    });
  }
  if (items.length === 0) fail("factory.json has no steps");
  if (items.length > MAX_STEPS) items = items.slice(0, MAX_STEPS);
  const steps: Step[] = items.map((it, i) => {
    if (!isObj(it)) {
      return { name: str(it) || "step " + (i + 1), kind: "-", model: "-" };
    }
    const name = str(it.name) || str(it.id) || str(it.label) || str(it.title) || "step " + (i + 1);
    const kind = str(it.kind) || str(it.type) || "-";
    const model = str(it.model) || "-";
    return { name, kind, model };
  });
  const src = inner && !obj.title && !obj.name ? inner : obj;
  const title = str(src.title) || str(src.name) || str(src.id) || "Factory line";
  return { title, steps };
}

class Canvas {
  data: Uint8Array;
  constructor(public w: number, public h: number) {
    this.data = new Uint8Array(w * h * 3).fill(255);
  }
  px(x: number, y: number, c: number[]): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.data[i] = c[0]; this.data[i + 1] = c[1]; this.data[i + 2] = c[2];
  }
  rect(x: number, y: number, w: number, h: number, c: number[]): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }
  frame(x: number, y: number, w: number, h: number, t: number, c: number[]): void {
    this.rect(x, y, w, t, c);
    this.rect(x, y + h - t, w, t, c);
    this.rect(x, y, t, h, c);
    this.rect(x + w - t, y, t, h, c);
  }
  text(s: string, x: number, y: number, scale: number, c: number[]): void {
    let cx = x;
    for (let k = 0; k < s.length; k++) {
      let code = s.charCodeAt(k);
      if (code < 32 || code > 126) code = 63;
      const base = (code - 32) * 5;
      for (let col = 0; col < 5; col++) {
        const bits = FONT[base + col];
        for (let row = 0; row < 8; row++) {
          if (bits & (1 << row)) this.rect(cx + col * scale, y + row * scale, scale, scale, c);
        }
      }
      cx += 6 * scale;
    }
  }
}

function fit(s: string, maxChars: number): string {
  let t = s.replace(/\s+/g, " ");
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    out += c < 32 || c > 126 ? "?" : t[i];
  }
  t = out;
  if (t.length <= maxChars) return t;
  return t.slice(0, Math.max(1, maxChars - 2)) + "..";
}

const PALETTE: number[][] = [
  [37, 99, 235], [5, 150, 105], [217, 119, 6], [147, 51, 234], [220, 38, 38], [8, 145, 178],
];

function accent(kind: string): number[] {
  let h = 0;
  for (let i = 0; i < kind.length; i++) h = (h * 31 + kind.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

let CRC_TABLE: Uint32Array | null = null;
function crc32(buf: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zlibStore(raw: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  const dv = new DataView(out.buffer);
  let p = 0;
  out[p++] = 0x78; out[p++] = 0x01;
  let pos = 0;
  for (let b = 0; b < blocks; b++) {
    const len = Math.min(65535, raw.length - pos);
    out[p++] = b === blocks - 1 ? 1 : 0;
    out[p++] = len & 0xff; out[p++] = len >>> 8;
    out[p++] = ~len & 0xff; out[p++] = (~len >>> 8) & 0xff;
    out.set(raw.subarray(pos, pos + len), p);
    p += len; pos += len;
  }
  let a = 1, bsum = 0;
  for (let i = 0; i < raw.length; i++) {
    a = (a + raw[i]) % 65521;
    bsum = (bsum + a) % 65521;
  }
  dv.setUint32(p, ((bsum << 16) | a) >>> 0);
  return out;
}

function encodePng(cv: Canvas): Uint8Array {
  const stride = cv.w * 3;
  const raw = new Uint8Array((stride + 1) * cv.h);
  for (let y = 0; y < cv.h; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(cv.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const idat = zlibStore(raw);
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, cv.w); hv.setUint32(4, cv.h);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  const chunk = (type: string, body: Uint8Array): Uint8Array => {
    const o = new Uint8Array(12 + body.length);
    const dv = new DataView(o.buffer);
    dv.setUint32(0, body.length);
    for (let i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i);
    o.set(body, 8);
    dv.setUint32(8 + body.length, crc32(o.subarray(4, 8 + body.length)));
    return o;
  };
  const parts = [new Uint8Array(sig), chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const png = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { png.set(p, off); off += p.length; }
  return png;
}

function render(raw: unknown): Uint8Array {
  const fac = parseFactory(raw);
  const margin = 16;
  const boxW = SHEET_WIDTH - margin * 2;
  const boxH = 84;
  const gap = 30;
  const top = 54;
  const n = fac.steps.length;
  const height = top + n * boxH + (n - 1) * gap + margin;
  const cv = new Canvas(SHEET_WIDTH, height);
  const ink = [17, 24, 39];
  const grey = [75, 85, 99];
  const maxTitle = Math.floor(boxW / 12);
  cv.text(fit(fac.title, maxTitle), margin, 14, 2, ink);
  cv.rect(margin, 36, boxW, 2, [209, 213, 219]);
  const cx = Math.floor(SHEET_WIDTH / 2);
  const maxChars = Math.floor((boxW - 24) / 12);
  for (let i = 0; i < n; i++) {
    const s = fac.steps[i];
    const y = top + i * (boxH + gap);
    cv.rect(margin, y, boxW, boxH, [249, 250, 251]);
    cv.frame(margin, y, boxW, boxH, 2, [107, 114, 128]);
    cv.rect(margin, y, 8, boxH, accent(s.kind));
    const tx = margin + 18;
    cv.text(fit((i + 1) + ". " + s.name, maxChars), tx, y + 10, 2, ink);
    cv.text(fit("kind: " + s.kind, maxChars), tx, y + 34, 2, grey);
    cv.text(fit("model: " + s.model, maxChars), tx, y + 58, 2, grey);
    if (i < n - 1) {
      const y0 = y + boxH;
      const y1 = y0 + gap;
      cv.rect(cx - 1, y0, 3, gap - 9, ink);
      for (let k = 0; k < 9; k++) {
        const hw = 8 - k;
        cv.rect(cx - hw, y1 - 9 + k, hw * 2 + 1, 1, ink);
      }
    }
  }
  return encodePng(cv);
}

export async function executeDrawSheet(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || input["factory.json"] === undefined || input["factory.json"] === null) {
    fail("factory.json is required");
  }
  const raw = input["factory.json"];
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const png = render(raw);
      return { "sheet.png": png };
    } catch (e) {
      lastErr = e;
    }
  }
  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
  fail("sheet render failed after 2 attempts: " + msg);
}