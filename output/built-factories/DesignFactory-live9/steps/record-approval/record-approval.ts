function utf8Bytes(str: string): number[] {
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
  const bytes = utf8Bytes(text);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
  bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w: number[] = new Array(64).fill(0);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let t = 0; t < 16; t++) {
      const j = off + t * 4;
      w[t] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e;
      e = (d + t1) >>> 0;
      d = c; c = b; b = a;
      a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, "0")).join("");
}

function fail(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

function canon(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (isObj(v)) {
    return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  }
  return JSON.stringify(v);
}

function tryParse(v: unknown): { ok: boolean; value?: unknown } {
  if (typeof v !== "string") return { ok: true, value: v };
  try {
    return { ok: true, value: JSON.parse(v) };
  } catch (_e) {
    return { ok: false };
  }
}

export async function executeRecordApproval(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    render: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const commitRaw = input ? input["approve-commit"] : undefined;
  if (typeof commitRaw !== "string" || commitRaw.trim() === "") {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit is required");
  }
  const commit = commitRaw.trim();
  const factory = input["factory.json"];
  if (factory === undefined || factory === null || factory === "") {
    throw fail("E_APPROVAL_STALE", "factory.json is required");
  }

  let currentText: string;
  let recordedSha: string | undefined;
  if (isObj(factory) && typeof factory["content"] === "string") {
    currentText = factory["content"] as string;
    if (typeof factory["sha256"] === "string") recordedSha = (factory["sha256"] as string).toLowerCase();
  } else {
    currentText = textOf(factory);
  }
  const prior = input["approved.json"];
  if (recordedSha === undefined && isObj(prior) && typeof prior["sha256"] === "string") {
    recordedSha = (prior["sha256"] as string).toLowerCase();
  }
  const sha256 = sha256Hex(currentText);

  if (recordedSha !== undefined && recordedSha !== sha256) {
    throw fail("E_APPROVAL_STALE", "factory.json sha256 no longer matches the recorded approval");
  }

  // Check that the commit holds the current factory.json (deps errors propagate).
  const reply = await deps.git("read", { ref: commit, commit, path: "factory.json" });
  if (isObj(reply)) {
    if (reply["holds"] === false || reply["matches"] === false) {
      throw fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit does not hold the current factory.json");
    }
    const committed = reply["content"] ?? reply["factory.json"];
    if (typeof committed === "string" || isObj(committed)) {
      const a = tryParse(committed);
      const b = tryParse(currentText);
      if (a.ok && b.ok && isObj(a.value) && isObj(b.value)) {
        if (canon(a.value) !== canon(b.value)) {
          throw fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit does not hold the current factory.json");
        }
      } else if (typeof committed === "string" && committed === "") {
        throw fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit does not hold the current factory.json");
      }
    }
    const rs = reply["sha256"];
    if (typeof rs === "string" && /^[0-9a-fA-F]{64}$/.test(rs) && rs.toLowerCase() !== sha256) {
      throw fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit does not hold the current factory.json");
    }
  }

  const approved = { commit, sha256 };
  await deps.fs("write-design-dir", {
    path: "approved.json",
    content: JSON.stringify(approved, null, 2) + "\n",
  });

  return { "approved.json": approved };
}