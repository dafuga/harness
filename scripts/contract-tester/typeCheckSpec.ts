// @harness-uid u_n2iwibqynb
import { existsSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { z } from 'zod';
import type { JsonPathRead } from './typeCheckSpec.types';
import type { UntrustedValue } from './untrustedValue.types';

const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const file = z
	.string()
	.min(1)
	.refine((f) => normalize(f) === f && !f.startsWith('/') && !f.startsWith('..'), {
		message: 'file must be a normalized repository-relative path'
	});
const read = z
	.object({ path: z.string().regex(/^[^.]+(\.[^.]+)*$/), equals: z.unknown() })
	.strict()
	.refine((r) => 'equals' in r, { message: 'read entry needs equals' });

export const valueCheck = z
	.object({
		file,
		type: z.string().regex(IDENT),
		value: z.unknown(),
		compiles: z.boolean(),
		read: z.array(read).min(1).optional()
	})
	.strict()
	.refine((c) => 'value' in c, { message: 'typeCheck needs value' });
const exportsCheck = z.object({ file, valueExports: z.array(z.string().regex(IDENT)) }).strict();

export const typeCheckSchema = z.union([valueCheck, exportsCheck]);

/**
 * The unit-owned absolute path for a repository-relative file, or null when not owned. Sources are
 * absolute, so the file must be the whole path below a repository root (one with a unit registry).
 */
export function ownedSource(sources: string[], relFile: string): string | null {
	const match = sources.find((s) => {
		if (!s.endsWith(`/${relFile}`)) return false;
		const root = s.slice(0, s.length - relFile.length - 1);
		return existsSync(join(root, 'specification/units'));
	});
	return match ?? null;
}

export function pathSegments(path: string): string[] {
	return path.split('.');
}

/** Reads a dot path from plain JSON; `found` is false when any segment is not an own property. */
export function readJsonPath(value: UntrustedValue, path: string): JsonPathRead {
	let current = value;
	for (const seg of pathSegments(path)) {
		if (typeof current !== 'object' || current === null || !Object.hasOwn(current, seg)) {
			return { found: false };
		}
		current = (current as Record<string, unknown>)[seg];
	}
	return { found: true, value: current };
}

/** Replaces the value at a dot path (which must exist) and returns a deep copy. */
export function replaceJsonPath(
	value: UntrustedValue,
	path: string,
	replacement: UntrustedValue
): unknown {
	const copy = structuredClone(value);
	const segs = pathSegments(path);
	let current = copy as Record<string, unknown>;
	for (const seg of segs.slice(0, -1)) current = current[seg] as Record<string, unknown>;
	current[segs[segs.length - 1]] = replacement;
	return copy;
}

/** TypeScript read expression for a dot path, e.g. base.created?.threadId or base.files?.[0]. */
export function tsReadExpression(base: string, path: string): string {
	return pathSegments(path)
		.map((seg, i) => {
			const prefix = i === 0 ? '' : '?.';
			if (/^\d+$/.test(seg)) return `${prefix || '?.'}[${seg}]`;
			if (IDENT.test(seg)) return `${prefix || '.'}${seg}`;
			return `${prefix || '?.'}[${JSON.stringify(seg)}]`;
		})
		.reduce((expr, part) => expr + part, base);
}
