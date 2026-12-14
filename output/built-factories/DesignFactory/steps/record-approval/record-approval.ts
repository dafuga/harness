type Deps = {
  fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  render: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function utf8(str: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const d = str.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

const K: number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Hex(text: string): string {
  const bytes = utf8(text);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
  bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array<number>(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e;
      e = (d + t1) >>> 0;
      d = c; c = b; b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return h.map((x) => ("00000000" + x.toString(16)).slice(-8)).join("");
}

function asText(v: unknown): string {
  return typeof v === "string" ? v : JSON.stringify(v);
}

function canonical(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return text;
  }
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function sameCommit(a: string, b: string): boolean {
  if (!a || !b) return false;
  return a === b || (a.length >= 7 && b.startsWith(a)) || (b.length >= 7 && a.startsWith(b));
}

// Returns the factory.json text held by the commit, or undefined when absent.
function committedFactory(staged: unknown, commit: string): string | undefined {
  let entry: unknown;
  if (Array.isArray(staged)) {
    entry = staged.find((e) => isObj(e) && typeof e.commit === "string" && sameCommit(commit, e.commit));
  } else if (isObj(staged)) {
    const key = Object.keys(staged).find((k) => sameCommit(commit, k));
    entry = key !== undefined ? staged[key] : undefined;
  }
  if (entry === undefined || entry === null) return undefined;
  if (typeof entry === "string") return entry;
  if (!isObj(entry)) return undefined;
  const files = isObj(entry.files) ? entry.files : entry;
  const content = files["factory.json"] !== undefined ? files["factory.json"] : entry.content;
  if (content === undefined || content === null) return undefined;
  return asText(content);
}

export async function executeRecordApproval(
  input: Record<string, unknown>,
  deps: Deps,
): Promise<Record<string, unknown>> {
  const commitRaw = input["approve-commit"];
  const commit = typeof commitRaw === "string" ? commitRaw.trim() : "";
  if (!commit) throw fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit is required");

  const factoryRaw = input["factory.json"];
  if (factoryRaw === undefined || factoryRaw === null || factoryRaw === "") {
    throw fail("E_APPROVAL_STALE", "factory.json is required");
  }
  const currentText = asText(factoryRaw);
  const currentSha = sha256Hex(currentText);

  const read = await deps.git("read", {});
  const held = committedFactory(read ? read.staged : undefined, commit);
  if (held === undefined) {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "commit " + commit + " does not hold factory.json");
  }

  let heldSha = sha256Hex(held);
  if (heldSha !== currentSha && canonical(held) === canonical(currentText)) heldSha = currentSha;
  if (heldSha !== currentSha) {
    throw fail("E_APPROVAL_STALE", "factory.json sha256 no longer matches the commit");
  }

  const approved = { commit, sha256: currentSha };
  await deps.fs("write-design-dir", {
    path: "approved.json",
    content: JSON.stringify(approved, null, 2) + "\n",
  });
  return { "approved.json": approved };
}