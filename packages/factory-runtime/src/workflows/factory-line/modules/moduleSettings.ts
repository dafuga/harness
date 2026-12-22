// @harness-uid u_jnvu2xas6q
import type { z } from 'zod';

/** Settings are data: an unknown, missing or malformed one refuses before any request is served. */
export function moduleSettings<T>(module: string, schema: z.ZodType<T>, settings: unknown): T {
	const parsed = schema.safeParse(settings);
	if (!parsed.success) throw new Error(`Invalid ${module} settings`);
	return parsed.data;
}
