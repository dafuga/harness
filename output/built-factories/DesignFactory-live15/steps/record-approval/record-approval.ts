function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function utf8(str: string): number[] {
  const out: number[] = [];
  for (const ch of str) {
    const c = ch.codePointAt(0) as number;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function sha256Hex(msg: string): string {
  const bytes = utf8(msg);
  const K: number[] = [];
  const H: number[] = [];
  let n = 2;
  while (K.length < 64) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) {
      if (n % d === 0) { prime = false; break; }
    }
    if (prime) {
      if (H.length < 8) H.push(Math.floor((Math.sqrt(n) % 1) * 4294967296) >>> 0);
      K.push(Math.floor((Math.cbrt(n) % 1) * 4294967296) >>> 0);
    }
    n++;
  }
  const l = bytes.length;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const bitsHi = Math.floor((l * 8) / 4294967296);
  const bitsLo = (l * 8) >>> 0;
  bytes.push((bitsHi >>> 24) & 255, (bitsHi >>> 16) & 255, (bitsHi >>> 8) & 255, bitsHi & 255);
  bytes.push((bitsLo >>> 24) & 255, (bitsLo >>> 16) & 255, (bitsLo >>> 8) & 255, bitsLo & 255);
  const rotr = (x: number, k: number) => (x >>> k) | (x << (32 - k));
  for (let off = 0; off < bytes.length; off += 64) {
    const w: number[] = new Array(64).fill(0);
    for (let i = 0; i < 16; i++) {
      w[i] = ((bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3]) >>> 0;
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
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, "0")).join("");
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + canonical(o[k])).join(",") + "}";
  }
  return JSON.stringify(v);
}

function normalize(v: unknown): string {
  if (typeof v === "string") {
    try { return canonical(JSON.parse(v)); } catch { return v; }
  }
  return canonical(v);
}

function fileText(v: unknown): string {
  return typeof v === "string" ? v : JSON.stringify(v, null, 2) + "\n";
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
  const commit = typeof rawCommit === "string" ? rawCommit.trim() : "";
  if (!commit) fail("E_APPROVE_COMMIT_MISMATCH", "approve-commit is required");

  const factory = input["factory.json"] ?? input["factory"];
  if (factory === undefined || factory === null || factory === "") {
    fail("E_APPROVAL_STALE", "factory.json is required");
  }
  const currentText = fileText(factory);
  const sha256 = sha256Hex(currentText);

  const prior = input["approved.json"];
  if (prior && typeof prior === "object") {
    const p = prior as Record<string, unknown>;
    if (p.commit === commit && typeof p.sha256 === "string" && p.sha256 !== sha256) {
      fail("E_APPROVAL_STALE", "factory.json sha256 no longer matches the recorded approval");
    }
  }

  const reply = await deps.git("read", { ref: commit, commit, path: "factory.json" });
  const committed = reply ? (reply.content ?? reply.text ?? reply.file) : undefined;
  if (committed === undefined || committed === null) {
    fail("E_APPROVE_COMMIT_MISMATCH", "commit " + commit + " does not hold factory.json");
  }
  if (normalize(committed) !== normalize(factory)) {
    fail("E_APPROVE_COMMIT_MISMATCH", "commit " + commit + " does not hold the current factory.json");
  }

  const approved = { commit, sha256 };
  await deps.fs("write-design-dir", {
    path: "approved.json",
    content: JSON.stringify(approved, null, 2) + "\n",
  });
  return { "approved.json": approved };
}