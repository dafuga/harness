#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static uint32_t write_u32(uint8_t *buf, size_t pos, uint32_t v) {
    uint8_t tmp[12];
    int len = 0;
    if (v == 0) {
        buf[pos] = '0';
        return 1;
    }
    while (v > 0) {
        tmp[len++] = (uint8_t)('0' + (v % 10u));
        v /= 10u;
    }
    for (int i = 0; i < len; i++) {
        buf[pos + (size_t)i] = tmp[len - 1 - i];
    }
    return (uint32_t)len;
}

static size_t build_input(uint8_t *buf, size_t exprs) {
    size_t pos = 0;
    uint32_t s = 0x13579BDFu;
    const uint8_t ops[4] = {'+', '-', '*', '^'};
    for (size_t i = 0; i < exprs; i++) {
        s ^= s << 13; s ^= s >> 17; s ^= s << 5;
        uint32_t a = s % 997u;
        s ^= s << 13; s ^= s >> 17; s ^= s << 5;
        uint32_t b = s % 997u;
        s ^= s << 13; s ^= s >> 17; s ^= s << 5;
        uint32_t c = s % 97u;
        s ^= s << 13; s ^= s >> 17; s ^= s << 5;
        uint32_t d = s % 31u;
        uint8_t op1 = ops[s & 3u];
        uint8_t op2 = ops[(s >> 2) & 3u];
        uint8_t op3 = ops[(s >> 4) & 3u];

        pos += write_u32(buf, pos, a); buf[pos++] = ' ';
        pos += write_u32(buf, pos, b); buf[pos++] = ' ';
        buf[pos++] = op1; buf[pos++] = ' ';
        pos += write_u32(buf, pos, c); buf[pos++] = ' ';
        buf[pos++] = op2; buf[pos++] = ' ';
        pos += write_u32(buf, pos, d); buf[pos++] = ' ';
        buf[pos++] = op3; buf[pos++] = '\n';
    }
    return pos;
}

static uint32_t eval_lines(const uint8_t *buf, size_t len, uint32_t *ok_out) {
    uint32_t stack[16];
    uint32_t top = 0;
    uint32_t total = 0;
    uint32_t ok = 0;
    size_t i = 0;
    while (i < len) {
        uint8_t ch = buf[i];
        if (ch == ' ' || ch == '\t') {
            i++;
        } else if (ch >= '0' && ch <= '9') {
            uint32_t val = 0;
            while (i < len) {
                uint8_t d = buf[i];
                if (d >= '0' && d <= '9') {
                    val = val * 10u + (uint32_t)(d - '0');
                    i++;
                } else {
                    break;
                }
            }
            if (top < 16) stack[top++] = val;
        } else if (ch == '+' || ch == '-' || ch == '*' || ch == '^') {
            if (top >= 2) {
                uint32_t r = stack[--top];
                uint32_t l = stack[--top];
                uint32_t v = 0;
                if (ch == '+') v = l + r;
                else if (ch == '-') v = l - r;
                else if (ch == '*') v = l * r;
                else v = l ^ r;
                stack[top++] = v;
            }
            i++;
        } else if (ch == '\n') {
            if (top == 1) {
                total += stack[0];
                ok++;
            }
            top = 0;
            i++;
        } else {
            i++;
        }
    }
    *ok_out = ok;
    return total;
}

int main(void) {
    const size_t exprs = 500000u;
    uint8_t *buf = (uint8_t *)malloc(exprs * 32u);
    if (!buf) return 1;
    size_t len = build_input(buf, exprs);
    uint32_t ok = 0;
    uint32_t total = eval_lines(buf, len, &ok);
    free(buf);
    printf("%u %u\n", total, ok);
    return 0;
}
