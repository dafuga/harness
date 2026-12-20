fn write_u32(buf: &mut [u8], pos: usize, mut v: u32) -> usize {
    if v == 0 {
        buf[pos] = b'0';
        return 1;
    }
    let mut tmp = [0u8; 12];
    let mut len: usize = 0;
    while v > 0 {
        tmp[len] = b'0' + ((v % 10) as u8);
        v /= 10;
        len += 1;
    }
    let mut i: usize = 0;
    while i < len {
        buf[pos + i] = tmp[len - 1 - i];
        i += 1;
    }
    len
}

fn build_input(buf: &mut [u8], exprs: usize) -> usize {
    let mut pos: usize = 0;
    let mut s: u32 = 0x1357_9BDF;
    let ops = [b'+', b'-', b'*', b'^'];
    let mut i: usize = 0;
    while i < exprs {
        s ^= s << 13; s ^= s >> 17; s ^= s << 5;
        let a = s % 997;
        s ^= s << 13; s ^= s >> 17; s ^= s << 5;
        let b = s % 997;
        s ^= s << 13; s ^= s >> 17; s ^= s << 5;
        let c = s % 97;
        s ^= s << 13; s ^= s >> 17; s ^= s << 5;
        let d = s % 31;
        let op1 = ops[(s & 3) as usize];
        let op2 = ops[((s >> 2) & 3) as usize];
        let op3 = ops[((s >> 4) & 3) as usize];

        pos += write_u32(buf, pos, a); buf[pos] = b' '; pos += 1;
        pos += write_u32(buf, pos, b); buf[pos] = b' '; pos += 1;
        buf[pos] = op1; pos += 1; buf[pos] = b' '; pos += 1;
        pos += write_u32(buf, pos, c); buf[pos] = b' '; pos += 1;
        buf[pos] = op2; pos += 1; buf[pos] = b' '; pos += 1;
        pos += write_u32(buf, pos, d); buf[pos] = b' '; pos += 1;
        buf[pos] = op3; pos += 1; buf[pos] = b'\n'; pos += 1;
        i += 1;
    }
    pos
}

fn eval_lines(buf: &[u8]) -> (u32, u32) {
    let mut stack = [0u32; 16];
    let mut top: usize = 0;
    let mut total: u32 = 0;
    let mut ok: u32 = 0;
    let len = buf.len();
    let mut i: usize = 0;
    while i < len {
        let ch = buf[i];
        if ch == b' ' || ch == b'\t' {
            i += 1;
        } else if ch >= b'0' && ch <= b'9' {
            let mut val: u32 = 0;
            while i < len {
                let d = buf[i];
                if d >= b'0' && d <= b'9' {
                    val = val.wrapping_mul(10).wrapping_add((d - b'0') as u32);
                    i += 1;
                } else {
                    break;
                }
            }
            if top < 16 {
                stack[top] = val;
                top += 1;
            }
        } else if ch == b'+' || ch == b'-' || ch == b'*' || ch == b'^' {
            if top >= 2 {
                top -= 1;
                let r = stack[top];
                top -= 1;
                let l = stack[top];
                let v = if ch == b'+' {
                    l.wrapping_add(r)
                } else if ch == b'-' {
                    l.wrapping_sub(r)
                } else if ch == b'*' {
                    l.wrapping_mul(r)
                } else {
                    l ^ r
                };
                stack[top] = v;
                top += 1;
            }
            i += 1;
        } else if ch == b'\n' {
            if top == 1 {
                total = total.wrapping_add(stack[0]);
                ok += 1;
            }
            top = 0;
            i += 1;
        } else {
            i += 1;
        }
    }
    (total, ok)
}

fn main() {
    let exprs: usize = 500_000;
    let mut buf = vec![0u8; exprs * 32];
    let len = build_input(&mut buf, exprs);
    let (total, ok) = eval_lines(&buf[..len]);
    println!("{total} {ok}");
}
