// @harness-uid u_fsicib5c46
import { z } from 'zod';

const version = z.number().int();
const offset = z.number().int().min(0).max(100_000);
const column = z.enum(['needs-you', 'blocked', 'progress', 'todo', 'done']);
const page = { column, offset, limit: z.number().int().min(1).max(50) };

/** A request that takes nothing but the version it was written for. */
export const plainReadInput = z.strictObject({ version });

/** One task, named by its exact id. */
export const taskReadInput = z.strictObject({
	version,
	itemId: z.string().regex(/^[a-z0-9-]{1,200}$/i)
});

const instant = z.number().int().min(0).max(8_640_000_000_000_000);
/** Part of the dated work from one moment up to another. */
export const scheduleReadInput = z
	.strictObject({
		version,
		from: instant.optional(),
		to: instant.optional(),
		offset,
		limit: z.number().int().min(1).max(100)
	})
	.refine(({ from, to }) => from === undefined || to === undefined || from < to);

/** The start of each column, or one part of one column: its three fields come together. */
export const boardReadInput = z.union([plainReadInput, z.strictObject({ version, ...page })]);
