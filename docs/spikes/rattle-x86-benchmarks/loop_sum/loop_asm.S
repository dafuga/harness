.text
.globl run_loop_asm
.type run_loop_asm, @function
.p2align 4
# uint32_t run_loop_asm(uint32_t n)
# edi = n, returns eax = acc
run_loop_asm:
    xorl    %eax, %eax          # acc = 0
    testl   %edi, %edi
    je      .Ldone
    movl    $0x12345678, %ecx   # x = 0x12345678
    movl    $1664525, %r8d
    movl    $1013904223, %r9d
.p2align 4
.Lloop:
    imull   %r8d, %ecx
    addl    %r9d, %ecx
    movl    %ecx, %edx
    shrl    $16, %edx
    xorl    %ecx, %edx
    addl    %edx, %eax
    decl    %edi
    jne     .Lloop
.Ldone:
    ret
.size run_loop_asm, .-run_loop_asm
.section .note.GNU-stack,"",@progbits
