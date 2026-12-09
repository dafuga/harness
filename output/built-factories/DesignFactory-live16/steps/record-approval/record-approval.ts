const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function utf8Bytes(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d < 0xe000) {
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

function sha256Hex(text: string): string {
  const bytes = utf8Bytes(text);
  const len = bytes.length;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const hi = Math.floor((len * 8) / 4294967296);
  const lo = (len * 8) >>> 0;
  bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
  bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  const w = new Array<number>(64);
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
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, "0")).join("");
}

function canon(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v !== null && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return (
      "{" +
      Object.keys(o)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canon(o[k]))
        .join(",") +
      "}"
    );
  }
  const s = JSON.stringify(v);
  return s === undefined ? "null" : s;
}

function normalize(x: unknown): string {
  if (typeof x === "string") {
    try {
      return canon(JSON.parse(x));
    } catch (_e) {
      return x;
    }
  }
  return canon(x);
}

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function sameCommit(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 7) return false;
  return a.startsWith(b) || b.startsWith(a);
}

export async function executeRecordApproval(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    render: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  },
): Promise<Record<string, unknown>> {
  const rawCommit = input["approve-commit"] ?? input["approveCommit"];
  const factory = input["factory.json"] ?? input["factory"];
  if (typeof rawCommit !== "string" || rawCommit.trim() === "") {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit is required");
  }
  if (factory === undefined || factory === null || factory === "") {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "factory.json is required");
  }
  const commit = rawCommit.trim();

  const hashText = typeof factory === "string" ? factory : canon(factory);
  const sha256 = sha256Hex(hashText);

  // Verify the commit holds the current factory.json.
  let staged: unknown;
  try {
    const res = await deps.git("read", {});
    staged = (res as Record<string, unknown>).staged;
  } catch (_e) {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "cannot verify commit " + commit);
  }
  if (staged === null || typeof staged !== "object") {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "no commit data available for " + commit);
  }
  const st = staged as Record<string, unknown>;
  const stCommit = typeof st.commit === "string" ? st.commit : "";
  if (!stCommit || !sameCommit(stCommit, commit)) {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "commit " + commit + " is not the commit read from git");
  }
  const files = st.files !== null && typeof st.files === "object" ? (st.files as Record<string, unknown>) : {};
  const held = files["factory.json"] ?? st["factory.json"];
  if (held === undefined || held === null || normalize(held) !== normalize(factory)) {
    throw fail("E_APPROVE_COMMIT_MISMATCH", "commit " + commit + " does not hold the current factory.json");
  }

  // Stale: a recorded approval whose sha256 no longer matches factory.json.
  const prior = st.approved;
  if (prior !== null && typeof prior === "object") {
    const p = prior as Record<string, unknown>;
    const sameTarget = typeof p.commit !== "string" || sameCommit(p.commit, commit);
    if (sameTarget && typeof p.sha256 === "string" && p.sha256 !== sha256) {
      throw fail("E_APPROVAL_STALE", "recorded sha256 no longer matches factory.json");
    }
  }

  const record = { commit, sha256 };
  const written = await deps.fs("write-design-dir", {
    path: "approved.json",
    content: JSON.stringify(record, null, 2) + "\n",
  });
  if (!written || (written as Record<string, unknown>).ok === false) {
    throw fail("E_APPROVAL_STALE", "approved.json could not be written");
  }
  return { "approved.json": record };
}