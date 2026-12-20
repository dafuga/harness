function buildTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i >>> 0;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) >>> 0 : c >>> 1;
    }
    table[i] = c;
  }
  return table;
}

function crc32Buf(table: Uint32Array, buf: Uint8Array, init: number): number {
  let crc = init >>> 0;
  for (let i = 0; i < buf.length; i++) {
    crc = (table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)) >>> 0;
  }
  return crc >>> 0;
}

const len = 8 * 1024 * 1024;
const buf = new Uint8Array(len);
let s = 0x9e3779b9 >>> 0;
for (let i = 0; i < len; i++) {
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  buf[i] = s & 0xff;
}
const table = buildTable();
let crc = 0xffffffff >>> 0;
for (let pass = 0; pass < 4; pass++) {
  crc = crc32Buf(table, buf, (crc ^ pass) >>> 0);
}
crc = (crc ^ 0xffffffff) >>> 0;
console.log(crc);
