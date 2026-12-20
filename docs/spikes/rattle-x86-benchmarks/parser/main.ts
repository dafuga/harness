function writeU32(buf: Uint8Array, pos: number, v: number): number {
  if (v === 0) {
    buf[pos] = 48;
    return 1;
  }
  const tmp = new Uint8Array(12);
  let len = 0;
  let x = v >>> 0;
  while (x > 0) {
    tmp[len++] = 48 + (x % 10);
    x = Math.floor(x / 10);
  }
  for (let i = 0; i < len; i++) {
    buf[pos + i] = tmp[len - 1 - i];
  }
  return len;
}

function buildInput(buf: Uint8Array, exprs: number): number {
  let pos = 0;
  let s = 0x13579bdf >>> 0;
  const ops = [43, 45, 42, 94]; // + - * ^
  for (let i = 0; i < exprs; i++) {
    s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0;
    const a = s % 997;
    s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0;
    const b = s % 997;
    s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0;
    const c = s % 97;
    s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0;
    const d = s % 31;
    const op1 = ops[s & 3];
    const op2 = ops[(s >>> 2) & 3];
    const op3 = ops[(s >>> 4) & 3];

    pos += writeU32(buf, pos, a); buf[pos++] = 32;
    pos += writeU32(buf, pos, b); buf[pos++] = 32;
    buf[pos++] = op1; buf[pos++] = 32;
    pos += writeU32(buf, pos, c); buf[pos++] = 32;
    buf[pos++] = op2; buf[pos++] = 32;
    pos += writeU32(buf, pos, d); buf[pos++] = 32;
    buf[pos++] = op3; buf[pos++] = 10;
  }
  return pos;
}

function evalLines(buf: Uint8Array, len: number): [number, number] {
  const stack = new Uint32Array(16);
  let top = 0;
  let total = 0;
  let ok = 0;
  let i = 0;
  while (i < len) {
    const ch = buf[i];
    if (ch === 32 || ch === 9) {
      i++;
    } else if (ch >= 48 && ch <= 57) {
      let val = 0;
      while (i < len) {
        const d = buf[i];
        if (d >= 48 && d <= 57) {
          val = (Math.imul(val, 10) + (d - 48)) >>> 0;
          i++;
        } else {
          break;
        }
      }
      if (top < 16) stack[top++] = val;
    } else if (ch === 43 || ch === 45 || ch === 42 || ch === 94) {
      if (top >= 2) {
        const r = stack[--top];
        const l = stack[--top];
        let v = 0;
        if (ch === 43) v = (l + r) >>> 0;
        else if (ch === 45) v = (l - r) >>> 0;
        else if (ch === 42) v = Math.imul(l, r) >>> 0;
        else v = (l ^ r) >>> 0;
        stack[top++] = v;
      }
      i++;
    } else if (ch === 10) {
      if (top === 1) {
        total = (total + stack[0]) >>> 0;
        ok++;
      }
      top = 0;
      i++;
    } else {
      i++;
    }
  }
  return [total >>> 0, ok >>> 0];
}

const exprs = 500_000;
const buf = new Uint8Array(exprs * 32);
const len = buildInput(buf, exprs);
const [total, ok] = evalLines(buf, len);
console.log(`${total} ${ok}`);
