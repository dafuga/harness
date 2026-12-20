fn run_loop(n: u32) -> u32 {
    let mut x: u32 = 0x1234_5678;
    let mut acc: u32 = 0;
    let mut i: u32 = 0;
    while i < n {
        x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        acc = acc.wrapping_add(x ^ (x >> 16));
        i += 1;
    }
    acc
}

fn main() {
    let res = run_loop(200_000_000);
    println!("{res}");
}
