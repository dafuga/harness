fn build_table() -> [u32; 256] {
    let mut table = [0u32; 256];
    let mut i: usize = 0;
    while i < 256 {
        let mut c = i as u32;
        let mut j = 0;
        while j < 8 {
            c = if (c & 1) != 0 { 0xEDB8_8320u32 ^ (c >> 1) } else { c >> 1 };
            j += 1;
        }
        table[i] = c;
        i += 1;
    }
    table
}

fn crc32_buf(table: &[u32; 256], buf: &[u8], init: u32) -> u32 {
    let mut crc = init;
    let mut i: usize = 0;
    while i < buf.len() {
        let idx = ((crc ^ (buf[i] as u32)) & 0xFF) as usize;
        crc = table[idx] ^ (crc >> 8);
        i += 1;
    }
    crc
}

fn main() {
    let len: usize = 8 * 1024 * 1024;
    let mut buf = vec![0u8; len];
    let mut s: u32 = 0x9E37_79B9;
    let mut i: usize = 0;
    while i < len {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        buf[i] = (s & 0xFF) as u8;
        i += 1;
    }
    let table = build_table();
    let mut crc: u32 = 0xFFFF_FFFF;
    let mut pass: u32 = 0;
    while pass < 4 {
        crc = crc32_buf(&table, &buf, crc ^ pass);
        pass += 1;
    }
    crc ^= 0xFFFF_FFFF;
    println!("{crc}");
}
