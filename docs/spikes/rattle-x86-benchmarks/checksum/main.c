#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static void build_table(uint32_t table[256]) {
    for (uint32_t i = 0; i < 256; i++) {
        uint32_t c = i;
        for (int j = 0; j < 8; j++) {
            c = (c & 1u) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
        }
        table[i] = c;
    }
}

static uint32_t crc32_buf(const uint32_t table[256], const uint8_t *buf, size_t len, uint32_t init) {
    uint32_t crc = init;
    for (size_t i = 0; i < len; i++) {
        crc = table[(crc ^ buf[i]) & 0xFFu] ^ (crc >> 8);
    }
    return crc;
}

int main(void) {
    const size_t len = 8u * 1024u * 1024u;
    uint8_t *buf = (uint8_t *)malloc(len);
    if (!buf) return 1;
    uint32_t s = 0x9E3779B9u;
    for (size_t i = 0; i < len; i++) {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        buf[i] = (uint8_t)(s & 0xFFu);
    }
    uint32_t table[256];
    build_table(table);
    uint32_t crc = 0xFFFFFFFFu;
    for (int pass = 0; pass < 4; pass++) {
        crc = crc32_buf(table, buf, len, crc ^ (uint32_t)pass);
    }
    crc ^= 0xFFFFFFFFu;
    free(buf);
    printf("%u\n", crc);
    return 0;
}
