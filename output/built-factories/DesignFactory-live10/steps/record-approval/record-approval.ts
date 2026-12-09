type Deps = {
  fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  render: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

const KNOWN = ["E_APPROVE_COMMIT_MISMATCH", "E_APPROVAL_STALE"];

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function utf8(str: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.codePointAt(i) as number;
    if (cp > 0xffff) i++;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return out;
}

function sha256(str: string): string {
  const bytes = utf8(str);
  const K: number[] = [];
  const H: number[] = [];
  let n = 0;
  for (let c = 2; n < 64; c++) {
    let prime = true;
    for (let d = 2; d * d <= c; d++) {
      if (c % d === 0) { prime = false; break; }
    }
    if (prime) {
      if (n < 8) H[n] = ((Math.pow(c, 1 / 2) % 1) * 4294967296) | 0;
      K[n] = ((Math.pow(c, 1 / 3) % 1) * 4294967296) | 0;
      n++;
    }
  }
  const len = bytes.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const m: number[] = bytes.slice();
  m.push(0x80);
  while (m.length < total - 8) m.push(0);
  const bitsHi = Math.floor((len * 8) / 4294967296);
  const bitsLo = (len * 8) >>> 0;
  m.push((bitsHi >>> 24) & 255, (bitsHi >>> 16) & 255, (bitsHi >>> 8) & 255, bitsHi & 255);
  m.push((bitsLo >>> 24) & 255, (bitsLo >>> 16) & 255, (bitsLo >>> 8) & 255, bitsLo & 255);
  const rotr = (x: number, k: number) => (x >>> k) | (x << (32 - k));
  const h = H.slice();
  for (let off = 0; off < m.length; off += 64) {
    const w: number[] = new Array(64);
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      w[i] = ((m[j] << 24) | (m[j + 1] << 16) | (m[j + 2] << 8) | m[j + 3]) | 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

function toText(v: unknown): string {
  return typeof v === "string" ? v : JSON.stringify(v);
}

function sameContent(a: unknown, b: unknown): boolean {
  const ta = toText(a);
  const tb = toText(b);
  if (sha256(ta) === sha256(tb)) return true;
  try {
    const pa = typeof a === "string" ? JSON.parse(a) : a;
    const pb = typeof b === "string" ? JSON.parse(b) : b;
    return JSON.stringify(pa) === JSON.stringify(pb);
  } catch {
    return false;
  }
}

function errCode(e: unknown): string | undefined {
  return e && typeof e === "object" ? ((e as { code?: string }).code) : undefined;
}

export async function executeRecordApproval(
  input: Record<string, unknown>,
  deps: Deps,
): Promise<Record<string, unknown>> {
  const commit = input ? input["approve-commit"] : undefined;
  const factory = input ? input["factory.json"] : undefined;
  if (typeof commit !== "string" || commit.trim() === "") {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit is required");
  }
  if (factory === undefined || factory === null || factory === "") {
    throw fail("E_APPROVAL_STALE", "factory.json is required");
  }
  const factoryText = toText(factory);
  const digest = sha256(factoryText);

  // 1. The approved commit must hold the current factory.json.
  let gitReply: Record<string, unknown>;
  try {
    gitReply = (await deps.git("read", { commit: commit.trim(), path: "factory.json", ref: commit.trim() })) || {};
  } catch (e) {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "cannot read factory.json at commit " + commit);
  }
  if (gitReply.holdsFactory === false || gitReply.matches === false) {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "commit does not hold the current factory.json");
  }
  const committed = gitReply.content !== undefined ? gitReply.content : gitReply["factory.json"];
  if (committed !== undefined && committed !== null) {
    if (!sameContent(committed, factory)) {
      throw fail("E_APPROVE_COMMIT_MISMATCH", "commit does not hold the current factory.json");
    }
  } else if (typeof gitReply.sha256 === "string" && gitReply.sha256 !== digest) {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "commit does not hold the current factory.json");
  }

  // 2. Stale check: factory.json in the design dir must still match.
  let current: Record<string, unknown> | undefined;
  try {
    current = await deps.fs("read-brief", { path: "factory.json" });
  } catch (e) {
    current = undefined;
  }
  if (current && typeof current === "object") {
    const cur = current.content !== undefined ? current.content : current["factory.json"];
    if (cur !== undefined && cur !== null && !sameContent(cur, factory)) {
      throw fail("E_APPROVAL_STALE", "factory.json changed since review");
    }
    if (typeof current.sha256 === "string" && current.sha256 !== digest) {
      throw fail("E_APPROVAL_STALE", "factory.json sha256 no longer matches");
    }
  }

  // 3. Record approval in a single write, so no partial file is left behind.
  const approved = { commit: commit.trim(), sha256: digest };
  try {
    await deps.fs("write-design-dir", {
      path: "approved.json",
      content: JSON.stringify(approved, null, 2) + "\n",
    });
  } catch (e) {
    const code = errCode(e);
    throw fail(code && KNOWN.indexOf(code) >= 0 ? code : "E_APPROVAL_STALE", "approved.json was not written");
  }
  return { "approved.json": approved };
}
