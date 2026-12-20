#include <stdint.h>
#include <stdio.h>

extern uint32_t run_loop_asm(uint32_t n);

int main(void) {
    uint32_t res = run_loop_asm(200000000u);
    printf("%u\n", res);
    return 0;
}
