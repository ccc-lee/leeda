// leeda's environment for riscv-tests: bare machine, code at 0, the result in a0 at ecall
#define RVTEST_RV32U
#define RVTEST_RV64U
#define TESTNUM gp
#define RVTEST_CODE_BEGIN .text; .globl _start; _start:
#define RVTEST_CODE_END unimp
#define RVTEST_PASS li a0, 0; ecall
#define RVTEST_FAIL mv a0, TESTNUM; ecall
#define RVTEST_DATA_BEGIN .data; .align 4
#define RVTEST_DATA_END
