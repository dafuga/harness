type Obj = Record<string, unknown>;

function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

const SHA_K: number[] = [];
const SHA_H0: number[] = [];
(function initConstants() {
  let n = 2;
  while (SHA_K.length < 64) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) {
      if (n % d === 0) {
        prime = false;
        break;
      }
    }
    if (prime) {
      if (SHA_H0.length < 8) SHA_H0.push((Math.pow(n, 1 / 2) % 1) * 4294967296 | 0);
      SHA_K.push((Math.pow(n, 1 / 3) % 1) * 4294967296 | 0);
    }
    n++;
  }
})();

function sha256Hex(bytes: Uint8Array): string {
  const l = bytes.length;
  const total = ((l + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[l] = 0x80;
  const hi = Math.floor(l / 0x20000000);
  const lo = (l << 3) >>> 0;
  const put = (off: number, v: number) => {
    buf[off] = (v >>> 24) & 255;
    buf[off + 1] = (v >>> 16) & 255;
    buf[off + 2] = (v >>> 8) & 255;
    buf[off + 3] = v & 255;
  };
  put(total - 8, hi);
  put(total - 4, lo);

  const H = SHA_H0.slice();
  const w = new Array<number>(64).fill(0);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      w[i] = (buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA_K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0;
    H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0;
    H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0;
    H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0;
    H[7] = (H[7] + h) | 0;
  }
  let out = "";
  for (let i = 0; i < 8; i++) out += (H[i] >>> 0).toString(16).padStart(8, "0");
  return out;
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (isObj(v)) {
    return (
      "{" +
      Object.keys(v)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(v[k]))
        .join(",") +
      "}"
    );
  }
  const s = JSON.stringify(v);
  return s === undefined ? "null" : s;
}

// Raw text used for hashing the file.
function rawText(v: unknown): string {
  return typeof v === "string" ? v : canonical(v);
}

// Normalised form used for equality of two representations of the same file.
function normText(v: unknown): string {
  if (typeof v === "string") {
    try {
      return canonical(JSON.parse(v));
    } catch {
      return v;
    }
  }
  return canonical(v);
}

function hashOf(v: unknown): string {
  return sha256Hex(new TextEncoder().encode(rawText(v)));
}

function present(v: unknown): boolean {
  return v !== undefined && v !== null && !(typeof v === "string" && v.trim() === "");
}

function parseMaybeJson(v: unknown): unknown {
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return undefined;
    }
  }
  return v;
}

export async function executeRecordApproval(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const src: Obj = isObj(input) ? input : {};
  const ac = src["approve-commit"];
  const factory = src["factory.json"];

  if (!present(ac)) {
    fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit is required");
  }
  if (!present(factory)) {
    fail("E_APPROVAL_STALE", "factory.json is required");
  }

  let commit: string | undefined;
  let commitContent: unknown;
  let commitSha: string | undefined;
  let prior: unknown = src["approved.json"];

  if (typeof ac === "string") {
    commit = ac.trim();
  } else if (isObj(ac)) {
    const c = ac["commit"] ?? ac["id"] ?? ac["sha"] ?? ac["hash"];
    commit = typeof c === "string" ? c.trim() : undefined;
    const files = isObj(ac["files"]) ? (ac["files"] as Obj) : undefined;
    commitContent = ac["factory.json"] ?? (files ? files["factory.json"] : undefined) ?? ac["factory"];
    const s = ac["factorySha256"] ?? ac["factory.json.sha256"];
    commitSha = typeof s === "string" ? s.toLowerCase() : undefined;
    if (prior === undefined) prior = ac["approved.json"] ?? ac["approved"];
  } else {
    fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit must be a commit id or commit object");
  }

  if (!commit) {
    fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit has no commit id");
  }

  const currentSha = hashOf(factory);

  // The commit must hold the current factory.json.
  if (commitContent !== undefined && commitContent !== null) {
    if (normText(commitContent) !== normText(factory)) {
      fail("E_APPROVE_COMMIT_MISMATCH", "commit " + commit + " does not hold the current factory.json");
    }
  } else if (commitSha !== undefined) {
    if (commitSha !== currentSha) {
      fail("E_APPROVE_COMMIT_MISMATCH", "commit " + commit + " does not hold the current factory.json");
    }
  }

  // A previously recorded approval is stale when the sha256 no longer matches.
  const p = parseMaybeJson(prior);
  if (isObj(p) && typeof p["sha256"] === "string") {
    if ((p["sha256"] as string).toLowerCase() !== currentSha) {
      fail("E_APPROVAL_STALE", "factory.json sha256 no longer matches the recorded approval");
    }
  }

  return { "approved.json": { commit, sha256: currentSha } };
}