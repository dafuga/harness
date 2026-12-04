// @harness-uid u_kw7hf3onif

/** What a worker is asked of the typography a contract states exactly. */
export const typeAsked =
	'Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps.';

/**
 * What the shared tester fails typography on. The rest is stated and named in a failed row, never
 * failed alone: one weight step and the line height, which parts a person sees as the same get
 * wrong today (measured on the parts that pass: see `partTypeChecks`).
 */
export const typeFails =
	'bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse';

/** Pure: both, as the phone block says them: there a text size may be 2px off. */
export const typeRule = `${typeAsked} The tester fails a text size more than 2px off, ${typeFails}.`;
