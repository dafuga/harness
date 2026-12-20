.text
.globl crc32_buf_asm
.type crc32_buf_asm, @function
.p2align 4
# uint32_t crc32_buf_asm(const uint32_t *table, const uint8_t *buf, size_t len, uint32_t init)
# rdi = table, rsi = buf, rdx = len, ecx = init
crc32_buf_asm:
    movl    %ecx, %eax          # crc = init
    testq   %rdx, %rdx
    je      .Lcrc_done
    addq    %rsi, %rdx          # end = buf + len
.p2align 4
.Lcrc_loop:
    movzbl  (%rsi), %ecx
    xorl    %eax, %ecx
    movzbl  %cl, %ecx
    shrl    $8, %eax
    xorl    (%rdi,%rcx,4), %eax
    incq    %rsi
    cmpq    %rdx, %rsi
    jne     .Lcrc_loop
.Lcrc_done:
    ret
.size crc32_buf_asm, .-crc32_buf_asm
.section .note.GNU-stack,"",@progbits
