// pngjs 7 adaptive filtering, RGBA8 only, in Rust (safe scalar + optional AArch64 NEON).
use std::slice;

#[cfg(all(neon, target_arch = "aarch64"))]
use std::arch::aarch64::*;

const NONE: usize = 0;
const SUB: usize = 1;
const UP: usize = 2;
const AVG: usize = 3;
const PAETH: usize = 4;
const COUNT: usize = 5;

#[inline(always)]
fn paeth(left: i32, up: i32, corner: i32) -> i32 {
    let dl = (up - corner).abs();
    let du = (left - corner).abs();
    let dc = (left + up - 2 * corner).abs();
    if dl <= du && dl <= dc {
        left
    } else if du <= dc {
        up
    } else {
        corner
    }
}

#[inline(always)]
fn scalar_score(row: &[u8], above: Option<&[u8]>, x: usize, scores: &mut [u64; COUNT]) {
    let a = if x >= 4 { row[x - 4] as i32 } else { 0 };
    let b = above.map_or(0, |r| r[x] as i32);
    let c = if x >= 4 { above.map_or(0, |r| r[x - 4] as i32) } else { 0 };
    let v = row[x] as i32;
    let predictors = [0, a, b, (a + b) >> 1, paeth(a, b, c)];
    for i in 0..COUNT {
        scores[i] += (v - predictors[i]).abs() as u64;
    }
}

#[inline(always)]
fn scalar_emit(row: &[u8], above: Option<&[u8]>, x: usize, winner: usize) -> u8 {
    let a = if x >= 4 { row[x - 4] as i32 } else { 0 };
    let b = above.map_or(0, |r| r[x] as i32);
    let c = if x >= 4 { above.map_or(0, |r| r[x - 4] as i32) } else { 0 };
    let pred = match winner {
        SUB => a,
        UP => b,
        AVG => (a + b) >> 1,
        PAETH => paeth(a, b, c),
        _ => 0,
    };
    (row[x] as i32).wrapping_sub(pred) as u8
}

#[cfg(all(neon, target_arch = "aarch64"))]
/// # Safety
/// The executing CPU must support AArch64 NEON.
#[inline(always)]
unsafe fn paeth8(a: uint8x8_t, b: uint8x8_t, c: uint8x8_t) -> uint8x8_t {
    let ac = vreinterpretq_s16_u16(vsubl_u8(a, c));
    let bc = vreinterpretq_s16_u16(vsubl_u8(b, c));
    let dl = vabsq_s16(bc);
    let du = vabsq_s16(ac);
    let dc = vabsq_s16(vaddq_s16(ac, bc));
    let left = vmovn_u16(vcleq_s16(dl, vminq_s16(du, dc)));
    let up = vmovn_u16(vcleq_s16(du, dc));
    vbsl_u8(left, a, vbsl_u8(up, b, c))
}

#[cfg(all(neon, target_arch = "aarch64"))]
/// # Safety
/// The executing CPU must support AArch64 NEON.
#[inline(always)]
unsafe fn paeth16(a: uint8x16_t, b: uint8x16_t, c: uint8x16_t) -> uint8x16_t {
    let low = paeth8(vget_low_u8(a), vget_low_u8(b), vget_low_u8(c));
    let high = paeth8(vget_high_u8(a), vget_high_u8(b), vget_high_u8(c));
    vcombine_u8(low, high)
}

#[cfg(all(neon, target_arch = "aarch64"))]
/// # Safety
/// The executing CPU must support AArch64 NEON.
#[inline(always)]
unsafe fn distance16(value: uint8x16_t, predictor: uint8x16_t) -> u64 {
    vaddlvq_u8(vabdq_u8(value, predictor)) as u64
}

fn score_row(row: &[u8], above: Option<&[u8]>) -> [u64; COUNT] {
    let mut scores = [0u64; COUNT];
    let bytes = row.len();
    let mut x = 0;

    #[cfg(all(neon, target_arch = "aarch64"))]
    while x < 4 && x < bytes {
        scalar_score(row, above, x, &mut scores);
        x += 1;
    }
    #[cfg(all(neon, target_arch = "aarch64"))]
    // SAFETY: NEON is enabled. The first pixel is scalar, so x >= 4 in the loop.
    // Equal row lengths and x + 16 <= bytes bound both current and shifted loads.
    unsafe {
        let zero = vdupq_n_u8(0);
        while x + 16 <= bytes {
            let value = vld1q_u8(row.as_ptr().add(x));
            let a = vld1q_u8(row.as_ptr().add(x - 4));
            let (b, c) = match above {
                Some(ab) => (vld1q_u8(ab.as_ptr().add(x)), vld1q_u8(ab.as_ptr().add(x - 4))),
                None => (zero, zero),
            };
            scores[NONE] += vaddlvq_u8(value) as u64;
            scores[SUB] += distance16(value, a);
            scores[UP] += distance16(value, b);
            scores[AVG] += distance16(value, vhaddq_u8(a, b));
            scores[PAETH] += distance16(value, paeth16(a, b, c));
            x += 16;
        }
    }

    while x < bytes {
        scalar_score(row, above, x, &mut scores);
        x += 1;
    }
    scores
}

fn emit_row(row: &[u8], above: Option<&[u8]>, out: &mut [u8], winner: usize) {
    let bytes = row.len();
    let mut x = 0;

    #[cfg(all(neon, target_arch = "aarch64"))]
    while x < 4 && x < bytes {
        out[x] = scalar_emit(row, above, x, winner);
        x += 1;
    }
    #[cfg(all(neon, target_arch = "aarch64"))]
    // SAFETY: NEON is enabled. The first pixel is scalar, so x >= 4 in the loop.
    // Equal row lengths and x + 16 <= bytes bound both current and shifted loads.
    // The exclusive output slice has the same length as the input row.
    unsafe {
        let zero = vdupq_n_u8(0);
        while x + 16 <= bytes {
            let value = vld1q_u8(row.as_ptr().add(x));
            let a = vld1q_u8(row.as_ptr().add(x - 4));
            let (b, c) = match above {
                Some(ab) => (vld1q_u8(ab.as_ptr().add(x)), vld1q_u8(ab.as_ptr().add(x - 4))),
                None => (zero, zero),
            };
            let pred = match winner {
                SUB => a,
                UP => b,
                AVG => vhaddq_u8(a, b),
                PAETH => paeth16(a, b, c),
                _ => zero,
            };
            vst1q_u8(out.as_mut_ptr().add(x), vsubq_u8(value, pred));
            x += 16;
        }
    }

    while x < bytes {
        out[x] = scalar_emit(row, above, x, winner);
        x += 1;
    }
}

fn filter_slices(input: &[u8], output: &mut [u8], width: usize, height: usize) {
    let bytes = width * 4;
    let mut above: Option<&[u8]> = None;
    for y in 0..height {
        let row = &input[y * bytes..(y + 1) * bytes];
        let out_row = &mut output[y * (bytes + 1)..(y + 1) * (bytes + 1)];
        let scores = score_row(row, above);
        let mut winner = NONE;
        for i in SUB..COUNT {
            if scores[i] < scores[winner] {
                winner = i;
            }
        }
        out_row[0] = winner as u8;
        emit_row(row, above, &mut out_row[1..], winner);
        above = Some(row);
    }
}

/// # Safety
/// For non-null arguments and four fields, shape must point to four aligned u32s.
/// For valid dimensions and lengths, input and output must cover the declared sizes
/// in separate allocations, with input initialized and output exclusively writable.
/// Neither range may overlap shape. All buffers must remain valid during the call.
#[no_mangle]
pub unsafe extern "C" fn filter_rgba(
    input: *const u8,
    output: *mut u8,
    shape: *const u32,
    fields: u32,
) -> i32 {
    if input.is_null() || output.is_null() || shape.is_null() || fields != 4 {
        return 0;
    }
    let shape = slice::from_raw_parts(shape, 4);
    let (width, height, input_size, output_size) =
        (shape[0] as usize, shape[1] as usize, shape[2] as usize, shape[3] as usize);
    if width == 0 || height == 0 || width > 32_000_000 / height {
        return 0;
    }
    let bytes = 4 * width;
    if input_size != bytes * height || output_size != input_size + height {
        return 0;
    }
    let in_slice = slice::from_raw_parts(input, input_size);
    let out_slice = slice::from_raw_parts_mut(output, output_size);
    filter_slices(in_slice, out_slice, width, height);
    1
}
