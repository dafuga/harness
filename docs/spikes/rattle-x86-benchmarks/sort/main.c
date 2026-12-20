#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static void insertion_sort(uint32_t *a, size_t lo, size_t hi) {
    for (size_t i = lo + 1; i <= hi; i++) {
        uint32_t key = a[i];
        size_t j = i;
        while (j > lo && a[j - 1] > key) {
            a[j] = a[j - 1];
            j--;
        }
        a[j] = key;
    }
}

static size_t partition(uint32_t *a, size_t lo, size_t hi) {
    size_t mid = lo + (hi - lo) / 2;
    if (a[mid] < a[lo]) { uint32_t t = a[lo]; a[lo] = a[mid]; a[mid] = t; }
    if (a[hi] < a[lo])  { uint32_t t = a[lo]; a[lo] = a[hi];  a[hi] = t; }
    if (a[mid] < a[hi]) { uint32_t t = a[mid]; a[mid] = a[hi]; a[hi] = t; }
    uint32_t pivot = a[hi];
    size_t i = lo;
    for (size_t j = lo; j < hi; j++) {
        if (a[j] <= pivot) {
            uint32_t t = a[i]; a[i] = a[j]; a[j] = t;
            i++;
        }
    }
    uint32_t t = a[i]; a[i] = a[hi]; a[hi] = t;
    return i;
}

static void quicksort(uint32_t *a, size_t n) {
    if (n <= 1) return;
    size_t lo_stack[128];
    size_t hi_stack[128];
    size_t top = 0;
    lo_stack[top] = 0;
    hi_stack[top] = n - 1;
    top++;
    while (top > 0) {
        top--;
        size_t lo = lo_stack[top];
        size_t hi = hi_stack[top];
        while (hi > lo) {
            if (hi - lo < 16) {
                insertion_sort(a, lo, hi);
                break;
            }
            size_t p = partition(a, lo, hi);
            size_t left_len = (p > lo) ? (p - lo) : 0;
            size_t right_len = (p < hi) ? (hi - p) : 0;
            if (left_len > right_len) {
                if (p > lo + 1) { lo_stack[top] = lo; hi_stack[top] = p - 1; top++; }
                if (p + 1 < hi) { lo = p + 1; } else { break; }
            } else {
                if (p + 1 < hi) { lo_stack[top] = p + 1; hi_stack[top] = hi; top++; }
                if (p > lo + 1) { hi = p - 1; } else { break; }
            }
        }
    }
}

int main(void) {
    const size_t n = 500000u;
    uint32_t *a = (uint32_t *)malloc(n * sizeof(uint32_t));
    if (!a) return 1;
    uint32_t s = 0x243F6A88u;
    for (size_t i = 0; i < n; i++) {
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        a[i] = s;
    }
    quicksort(a, n);
    uint32_t check = 0;
    for (size_t i = 1; i < n; i++) {
        if (a[i - 1] > a[i]) {
            fprintf(stderr, "unsorted at %zu\n", i);
            free(a);
            return 2;
        }
        if ((i & 1023u) == 0) check += a[i];
    }
    check += a[0] + a[n - 1];
    free(a);
    printf("%u\n", check);
    return 0;
}
