// pngjs 7 adaptive filtering, RGBA8 only. Reused from #2001 (astra-asm-perf).
#include <stdint.h>
#include <stdlib.h>
#ifndef SCALAR
#include <arm_neon.h>
#endif

enum { NONE, SUB, UP, AVG, PAETH, COUNT };

static int paeth(int left, int up, int corner) {
    int dl = abs(up - corner), du = abs(left - corner);
    int dc = abs(left + up - 2 * corner);
    if (dl <= du && dl <= dc)
        return left;
    return du <= dc ? up : corner;
}

typedef struct {
    const uint8_t *row, *above;
    uint8_t *output;
    size_t bytes;
} Line;

static void scalar(Line line, size_t x, uint64_t *scores, int winner) {
    int a = x >= 4 ? line.row[x - 4] : 0;
    int b = line.above ? line.above[x] : 0;
    int c = x >= 4 && line.above ? line.above[x - 4] : 0;
    int predictors[] = {0, a, b, (a + b) / 2, paeth(a, b, c)};
    if (scores) {
        for (int i = 0; i < COUNT; ++i)
            scores[i] += abs(line.row[x] - predictors[i]);
    } else {
        line.output[x] = (uint8_t)(line.row[x] - predictors[winner]);
    }
}

#ifndef SCALAR
static uint8x8_t paeth8(uint8x8_t a, uint8x8_t b, uint8x8_t c) {
    int16x8_t ac = vreinterpretq_s16_u16(vsubl_u8(a, c));
    int16x8_t bc = vreinterpretq_s16_u16(vsubl_u8(b, c));
    int16x8_t dl = vabsq_s16(bc), du = vabsq_s16(ac);
    int16x8_t dc = vabsq_s16(vaddq_s16(ac, bc));
    uint8x8_t left = vmovn_u16(vcleq_s16(dl, vminq_s16(du, dc)));
    return vbsl_u8(left, a, vbsl_u8(vmovn_u16(vcleq_s16(du, dc)), b, c));
}

static uint8x16_t paeth16(uint8x16_t a, uint8x16_t b, uint8x16_t c) {
    uint8x8_t low = paeth8(vget_low_u8(a), vget_low_u8(b), vget_low_u8(c));
    uint8x8_t high = paeth8(vget_high_u8(a), vget_high_u8(b), vget_high_u8(c));
    return vcombine_u8(low, high);
}

static unsigned distance16(uint8x16_t value, uint8x16_t predictor) {
#ifdef INTRINSICS
    uint8x16_t diff = vabdq_u8(value, predictor);
#else
    uint8x16_t diff;
    __asm__("uabd %0.16b, %1.16b, %2.16b" : "=w"(diff) : "w"(value), "w"(predictor));
#endif
    return vaddlvq_u8(diff);
}

static void vectorBlock(Line line, size_t x, uint64_t *scores, int winner) {
    uint8x16_t value = vld1q_u8(line.row + x);
    uint8x16_t a = vld1q_u8(line.row + x - 4);
    uint8x16_t b = line.above ? vld1q_u8(line.above + x) : vdupq_n_u8(0);
    uint8x16_t c = line.above ? vld1q_u8(line.above + x - 4) : vdupq_n_u8(0);
    if (scores) {
        scores[NONE] += vaddlvq_u8(value);
        scores[SUB] += distance16(value, a);
        scores[UP] += distance16(value, b);
        scores[AVG] += distance16(value, vhaddq_u8(a, b));
        scores[PAETH] += distance16(value, paeth16(a, b, c));
        return;
    }
    uint8x16_t prediction = vdupq_n_u8(0);
    switch (winner) {
    case SUB:
        prediction = a;
        break;
    case UP:
        prediction = b;
        break;
    case AVG:
        prediction = vhaddq_u8(a, b);
        break;
    case PAETH:
        prediction = paeth16(a, b, c);
        break;
    }
    vst1q_u8(line.output + x, vsubq_u8(value, prediction));
}
#endif

static void pass(Line line, uint64_t *scores, int winner) {
    size_t x = 0;
#ifndef SCALAR
    for (; x < 4; ++x)
        scalar(line, x, scores, winner);
    for (; x + 16 <= line.bytes; x += 16)
        vectorBlock(line, x, scores, winner);
#endif
    for (; x < line.bytes; ++x)
        scalar(line, x, scores, winner);
}

int filter_rgba(const uint8_t *input, uint8_t *output, const uint32_t *shape, uint32_t fields) {
    if (!input || !output || !shape || fields != 4)
        return 0;
    uint32_t width = shape[0], height = shape[1], inputSize = shape[2], outputSize = shape[3];
    if (!width || !height || width > 32000000u / height)
        return 0;
    size_t bytes = 4u * width;
    if (inputSize != bytes * height || outputSize != inputSize + height)
        return 0;
    const uint8_t *above = NULL;
    for (uint32_t y = 0; y < height; ++y) {
        Line line = {input, above, output + 1, bytes};
        uint64_t scores[COUNT] = {0};
        pass(line, scores, NONE);
        int winner = NONE;
        for (int i = SUB; i < COUNT; ++i)
            if (scores[i] < scores[winner])
                winner = i;
        output[0] = (uint8_t)winner;
        pass(line, NULL, winner);
        above = input;
        input += bytes;
        output += bytes + 1;
    }
    return 1;
}
