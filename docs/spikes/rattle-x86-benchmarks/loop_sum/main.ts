function runLoop(n: number): number {
  let x: number = 0x12345678 >>> 0;
  let acc: number = 0;
  for (let i = 0; i < n; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    acc = (acc + ((x ^ (x >>> 16)) >>> 0)) >>> 0;
  }
  return acc >>> 0;
}

const res = runLoop(200_000_000);
console.log(res);
