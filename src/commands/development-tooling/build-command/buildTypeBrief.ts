// @harness-uid u_kw7hf3onif

/** What a worker is asked of the typography a contract states exactly. */
export const typeAsked =
	'Write every font-weight, letter-spacing and line-height exactly as given, and box-decoration-break where a row says how its box wraps.';

/** What the shared tester fails typography on; every other difference is stated, not failed. */
export const typeFails =
	'a font weight two steps off or bold for regular (one step, such as 700 for 600, is named in a failed row but never fails alone), letter spacing more than 0.03em of the text size and a third of a pixel off, a line more than 2px and a tenth taller or shorter, a wrapped inline box cut at the line break where the design draws each line fragment whole, or the reverse';

/** Pure: both, as the phone block says them. */
export const typeRule = `${typeAsked} The tester fails a text size more than 1px off, ${typeFails}.`;
