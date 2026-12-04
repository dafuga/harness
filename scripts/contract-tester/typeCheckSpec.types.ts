// @harness-uid u_n2iwibqynb
import type { z } from 'zod';
import type { valueCheck, typeCheckSchema } from './typeCheckSpec';

export type TypeCheckSpec = z.infer<typeof typeCheckSchema>;

export type ValueTypeCheck = z.infer<typeof valueCheck>;

/** Result of reading a dot path from plain JSON; `found` is false when a segment is missing. */
export interface JsonPathRead {
	found: boolean;
	value?: unknown;
}
