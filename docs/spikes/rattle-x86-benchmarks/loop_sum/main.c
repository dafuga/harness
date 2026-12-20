#include <stdint.h>
#include <stdio.h>

static uint32_t run_loop(uint32_t n) {
    uint32_t x = 0x12345678u;
    uint32_t acc = 0u;
    for (uint32_t i = 0; i < n; i++) {
        x = x * 1664525u + 1013904223u;
        acc += x ^ (x >> 16);
    }
    return acc;
}

int main(void) {
    uint32_t res = run_loop(200000000u);
    printf("%u\n", res);
    return 0;
}
