function insertionSort(a: Uint32Array, lo: number, hi: number): void {
  for (let i = lo + 1; i <= hi; i++) {
    const key = a[i];
    let j = i;
    while (j > lo && a[j - 1] > key) {
      a[j] = a[j - 1];
      j--;
    }
    a[j] = key;
  }
}

function partition(a: Uint32Array, lo: number, hi: number): number {
  const mid = lo + ((hi - lo) >>> 1);
  if (a[mid] < a[lo]) { const t = a[lo]; a[lo] = a[mid]; a[mid] = t; }
  if (a[hi] < a[lo])  { const t = a[lo]; a[lo] = a[hi];  a[hi] = t; }
  if (a[mid] < a[hi]) { const t = a[mid]; a[mid] = a[hi]; a[hi] = t; }
  const pivot = a[hi];
  let i = lo;
  for (let j = lo; j < hi; j++) {
    if (a[j] <= pivot) {
      const t = a[i]; a[i] = a[j]; a[j] = t;
      i++;
    }
  }
  const t = a[i]; a[i] = a[hi]; a[hi] = t;
  return i;
}

function quicksort(a: Uint32Array): void {
  const n = a.length;
  if (n <= 1) return;
  const loStack = new Int32Array(128);
  const hiStack = new Int32Array(128);
  let top = 0;
  loStack[top] = 0;
  hiStack[top] = n - 1;
  top++;
  while (top > 0) {
    top--;
    let lo = loStack[top];
    let hi = hiStack[top];
    while (hi > lo) {
      if (hi - lo < 16) {
        insertionSort(a, lo, hi);
        break;
      }
      const p = partition(a, lo, hi);
      const leftLen = p > lo ? p - lo : 0;
      const rightLen = p < hi ? hi - p : 0;
      if (leftLen > rightLen) {
        if (p > lo + 1) { loStack[top] = lo; hiStack[top] = p - 1; top++; }
        if (p + 1 < hi) { lo = p + 1; } else { break; }
      } else {
        if (p + 1 < hi) { loStack[top] = p + 1; hiStack[top] = hi; top++; }
        if (p > lo + 1) { hi = p - 1; } else { break; }
      }
    }
  }
}

const n = 500_000;
const a = new Uint32Array(n);
let s = 0x243f6a88 >>> 0;
for (let i = 0; i < n; i++) {
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  a[i] = s;
}
quicksort(a);
let check = 0;
for (let i = 1; i < n; i++) {
  if (a[i - 1] > a[i]) {
    console.error(`unsorted at ${i}`);
    process.exit(2);
  }
  if ((i & 1023) === 0) check = (check + a[i]) >>> 0;
}
check = (check + a[0] + a[n - 1]) >>> 0;
console.log(check);
