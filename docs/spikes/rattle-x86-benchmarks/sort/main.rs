fn insertion_sort(a: &mut [u32], lo: usize, hi: usize) {
    let mut i = lo + 1;
    while i <= hi {
        let key = a[i];
        let mut j = i;
        while j > lo && a[j - 1] > key {
            a[j] = a[j - 1];
            j -= 1;
        }
        a[j] = key;
        i += 1;
    }
}

fn partition(a: &mut [u32], lo: usize, hi: usize) -> usize {
    let mid = lo + (hi - lo) / 2;
    if a[mid] < a[lo] { a.swap(lo, mid); }
    if a[hi] < a[lo] { a.swap(lo, hi); }
    if a[mid] < a[hi] { a.swap(mid, hi); }
    let pivot = a[hi];
    let mut i = lo;
    let mut j = lo;
    while j < hi {
        if a[j] <= pivot {
            a.swap(i, j);
            i += 1;
        }
        j += 1;
    }
    a.swap(i, hi);
    i
}

fn quicksort(a: &mut [u32]) {
    let n = a.len();
    if n <= 1 { return; }
    let mut lo_stack = [0usize; 128];
    let mut hi_stack = [0usize; 128];
    let mut top: usize = 0;
    lo_stack[top] = 0;
    hi_stack[top] = n - 1;
    top += 1;
    while top > 0 {
        top -= 1;
        let mut lo = lo_stack[top];
        let mut hi = hi_stack[top];
        while hi > lo {
            if hi - lo < 16 {
                insertion_sort(a, lo, hi);
                break;
            }
            let p = partition(a, lo, hi);
            let left_len = if p > lo { p - lo } else { 0 };
            let right_len = if p < hi { hi - p } else { 0 };
            if left_len > right_len {
                if p > lo + 1 {
                    lo_stack[top] = lo;
                    hi_stack[top] = p - 1;
                    top += 1;
                }
                if p + 1 < hi { lo = p + 1; } else { break; }
            } else {
                if p + 1 < hi {
                    lo_stack[top] = p + 1;
                    hi_stack[top] = hi;
                    top += 1;
                }
                if p > lo + 1 { hi = p - 1; } else { break; }
            }
        }
    }
}

fn main() {
    let n: usize = 500_000;
    let mut a = vec![0u32; n];
    let mut s: u32 = 0x243F_6A88;
    let mut i: usize = 0;
    while i < n {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        a[i] = s;
        i += 1;
    }
    quicksort(&mut a);
    let mut check: u32 = 0;
    let mut k: usize = 1;
    while k < n {
        if a[k - 1] > a[k] {
            eprintln!("unsorted at {k}");
            std::process::exit(2);
        }
        if (k & 1023) == 0 {
            check = check.wrapping_add(a[k]);
        }
        k += 1;
    }
    check = check.wrapping_add(a[0]).wrapping_add(a[n - 1]);
    println!("{check}");
}
