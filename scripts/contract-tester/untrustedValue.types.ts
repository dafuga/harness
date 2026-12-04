// @harness-uid u_dzgb7lumm3
/** A value read from outside the program (row data, caught errors, page evaluations): narrow it before use. */
export type UntrustedValue = NonNullable<unknown> | null | undefined;
