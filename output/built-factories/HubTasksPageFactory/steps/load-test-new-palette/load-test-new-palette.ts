function malformedError(message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = "MALFORMED_REQUEST";
  return err;
}
function normalizeHex(raw: string): string | null {
  let value = raw.trim().toLowerCase();
  if (value.startsWith("#")) value = value.slice(1);
  if (!/^[0-9a-f]{3}$|^[0-9a-f]{4}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/.test(value)) return null;
  if (value.length === 3 || value.length === 4) value = value.split("").map((ch) => ch + ch).join("").slice(0, 6);
  if (value.length === 8) value = value.slice(0, 6);
  return "#" + value;
}
function collectColors(value: unknown, out: string[], depth: number): void {
  if (depth > 6 || value === null || value === undefined) return;
  if (typeof value === "string") {
    const trimmed = value.trim();
    const exact = normalizeHex(trimmed);
    if (exact && (trimmed.startsWith("#") || /^[0-9a-fA-F]{6}$/.test(trimmed))) {
      out.push(exact);
      return;
    }
    const matches = trimmed.match(/#[0-9a-fA-F]{3,8}\b/g);
    if (matches) for (const match of matches) { const normalized = normalizeHex(match); if (normalized) out.push(normalized); }
    return;
  }
  if (Array.isArray(value)) { for (const item of value) collectColors(item, out, depth + 1); return; }
  if (typeof value === "object") { for (const entry of Object.values(value as Record<string, unknown>)) collectColors(entry, out, depth + 1); }
}
function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return hash >>> 0;
}
function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360 / 360;
  const s = Math.max(0, Math.min(1, saturation));
  const l = Math.max(0, Math.min(1, lightness));
  if (s === 0) { const gray = Math.round(l * 255); const part = gray.toString(16).padStart(2, "0"); return "#" + part + part + part; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number): number => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  const toHex = (t: number): string => Math.round(channel(t) * 255).toString(16).padStart(2, "0");
  return "#" + toHex(h + 1 / 3) + toHex(h) + toHex(h - 1 / 3);
}
function hexToHsl(hex: string): { hue: number; saturation: number; lightness: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min) return { hue: 0, saturation: 0, lightness };
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue = 0;
  if (max === r) hue = ((g - b) / delta + (g < b ? 6 : 0)) * 60;
  else if (max === g) hue = ((b - r) / delta + 2) * 60;
  else hue = ((r - g) / delta + 4) * 60;
  return { hue, saturation, lightness };
}
function varyColor(hex: string, index: number, total: number): string {
  const hsl = hexToHsl(hex);
  const step = total > 1 ? index / total : 0;
  const hueShift = index === 0 ? 0 : (step * 70 - 35);
  const lightnessShift = index === 0 ? 0 : ((index % 3) - 1) * 0.12 + (index > 2 ? 0.08 : 0);
  return hslToHex(hsl.hue + hueShift, hsl.saturation === 0 ? 0.55 : hsl.saturation, hsl.lightness + lightnessShift);
}
function requestedCountFrom(request: unknown, fallback: number): number {
  if (request !== null && typeof request === "object" && !Array.isArray(request)) {
    const obj = request as Record<string, unknown>;
    const keys = ["count", "size", "numColors", "numberOfColors", "length", "n"];
    for (const key of keys) { const value = obj[key]; if (typeof value === "number" && Number.isFinite(value) && value >= 1) return Math.min(12, Math.floor(value)); }
  }
  if (Array.isArray(request) && request.length >= 1) return Math.min(12, request.length);
  return Math.min(12, Math.max(1, fallback));
}
export async function executeLoadTestNewPalette(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw malformedError("MALFORMED_REQUEST: input must be an object containing palette-request");
  if (!("palette-request" in input)) throw malformedError("MALFORMED_REQUEST: palette-request is required");
  const request: unknown = input["palette-request"];
  if (request === null || request === undefined) throw malformedError("MALFORMED_REQUEST: palette-request must not be null or undefined");
  if (typeof request === "string" && request.trim() === "") throw malformedError("MALFORMED_REQUEST: palette-request string must not be empty");
  if (Array.isArray(request) && request.length === 0) throw malformedError("MALFORMED_REQUEST: palette-request array must not be empty");
  if (typeof request === "boolean" || typeof request === "function" || typeof request === "symbol" || typeof request === "bigint") throw malformedError("MALFORMED_REQUEST: palette-request has an unsupported type");
  if (typeof request === "number" && !Number.isFinite(request)) throw malformedError("MALFORMED_REQUEST: palette-request number must be finite");
  const collected: string[] = [];
  collectColors(request, collected, 0);
  const explicit: string[] = [];
  for (const color of collected) if (!explicit.includes(color)) explicit.push(color);
  let name: string | null = null;
  let seed: string | number | null = null;
  if (request !== null && typeof request === "object" && !Array.isArray(request)) {
    const obj = request as Record<string, unknown>;
    if (typeof obj.name === "string" && obj.name.trim() !== "") name = obj.name;
    if (typeof obj.seed === "string" || typeof obj.seed === "number") seed = obj.seed;
  }
  if (typeof request === "string" && !explicit.length) name = request;
  if (typeof request === "number") seed = request;
  const desired = requestedCountFrom(request, explicit.length > 0 ? explicit.length : 5);
  let colors: string[] = [];
  if (explicit.length > 0) {
    if (desired <= explicit.length) colors = explicit.slice(0, desired);
    else {
      for (let i = 0; i < desired; i++) {
        const base = explicit[i % explicit.length];
        const round = Math.floor(i / explicit.length);
        const varied = round === 0 ? base : varyColor(base, i, desired);
        if (!colors.includes(varied)) colors.push(varied);
        else if (round > 0) colors.push(varyColor(base, i + 1, desired));
      }
    }
  } else {
    let seedText = "";
    try { seedText = typeof request === "string" ? request : JSON.stringify(request) ?? String(request); } catch { seedText = String(seed ?? name ?? "palette"); }
    const hash = hashString(seedText);
    const baseHue = hash % 360;
    for (let i = 0; i < desired; i++) { const hue = baseHue + i * (360 / desired) + (hash % 24); colors.push(hslToHex(hue, 0.65, 0.55)); }
  }
  colors = colors.slice(0, 12);
  const result: Record<string, unknown> = { colors, count: colors.length, derivedLocally: true, valid: true };
  if (name !== null) result.name = name;
  if (seed !== null) result.seed = seed;
  if (explicit.length > 0) result.sourceColors = explicit;
  return { "palette-test-result": result };
}
