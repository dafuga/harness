// The complete vocabulary a page file can use to compute a value. Data only: nothing here
// evaluates text as code, and an unknown shape is refused when the page is planned.
import { z } from 'zod';
import { identifier, path } from './recordSchema';
import type { Condition, PageScope, PageValue } from './pageValues.types';
export type { Condition, PageScope, PageValue } from './pageValues.types';

export const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export const condition: z.ZodType<Condition> = z.lazy(() =>
	z.union([
		path,
		z.strictObject({ not: condition }),
		z.strictObject({ all: z.array(condition).min(1) }),
		z.strictObject({ any: z.array(condition).min(1) }),
		z.strictObject({ empty: path }),
		z.strictObject({ is: z.tuple([value, value]) })
	])
);
const template = z.string().refine((text) => {
	const plain = text.replace(/\{([^{}|]+)(?:\|dayTime)?\}/g, (_, source: string) =>
		path.safeParse(source).success ? '' : '{'
	);
	return !/[{}]/.test(plain);
}, 'Expected {source} or {source|dayTime}');
export const value: z.ZodType<PageValue> = z.lazy(() =>
	z.union([
		path,
		z.strictObject({ literal: z.json() }),
		z.strictObject({ text: template }),
		z.strictObject({
			first: z.array(z.strictObject({ when: condition, then: value })).min(1),
			otherwise: value.optional()
		}),
		z.strictObject({ if: condition }),
		z.strictObject({ count: path, where: z.record(identifier, scalar).optional() }),
		z.strictObject({
			list: path,
			as: z.record(identifier, path),
			unique: identifier.optional()
		}),
		z.strictObject({ choose: path, from: path }),
		z.strictObject({ action: identifier, with: z.record(identifier, value).optional() })
	])
);

/** Every source a value or condition reads, so the planner can check each one. */
export function valueSources(input: PageValue | Condition): string[] {
	if (typeof input === 'string') return [input];
	const every = (items: (PageValue | Condition)[]) => items.flatMap(valueSources);
	if ('text' in input)
		return [...input.text.matchAll(/\{([^{}|]+)(?:\|dayTime)?\}/g)].map((m) => m[1]!);
	if ('first' in input)
		return every([
			...input.first.flatMap((rule) => [rule.when, rule.then]),
			...(input.otherwise === undefined ? [] : [input.otherwise])
		]);
	if ('if' in input) return valueSources(input.if);
	if ('not' in input) return valueSources(input.not);
	if ('all' in input) return every(input.all);
	if ('any' in input) return every(input.any);
	if ('is' in input) return every(input.is);
	if ('empty' in input) return [input.empty];
	if ('count' in input) return [input.count];
	if ('list' in input) return [input.list];
	if ('choose' in input) return [input.choose, input.from];
	if ('action' in input)
		return ['actions.' + input.action, ...every(Object.values(input.with ?? {}))];
	return [];
}

/** Missing data reads as undefined: a page shows its unavailable state instead of failing. */
export function sourceAt(scope: unknown, source: string) {
	let found = scope;
	for (const part of source.split('.')) {
		if (found === null || typeof found !== 'object' || !(part in found)) return undefined;
		found = (found as Record<string, unknown>)[part];
	}
	return found;
}
const rows = (scope: PageScope, source: string) => {
	const found = sourceAt(scope, source);
	return Array.isArray(found) ? found : [];
};
function dayTime(input: unknown) {
	const time = typeof input === 'string' || typeof input === 'number' ? new Date(input) : null;
	if (!time || !Number.isFinite(time.getTime())) return null;
	return new Intl.DateTimeFormat('en-GB', {
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit'
	}).format(time);
}
/** One date that cannot be read leaves the whole text blank, never half a sentence. */
function fillText(text: string, scope: PageScope) {
	let readable = true;
	const filled = text.replace(
		/\{([^{}|]+)(\|dayTime)?\}/g,
		(_, source: string, format?: string) => {
			const found = sourceAt(scope, source);
			if (!format) return String(found ?? '');
			const date = dayTime(found);
			if (date === null) readable = false;
			return date ?? '';
		}
	);
	return readable ? filled : '';
}
/** Rows with a blank field are left out; `unique` keeps the first row of each value. */
function listRows(
	input: { list: string; as: Record<string, string>; unique?: string },
	scope: PageScope
) {
	const seen = new Set<unknown>();
	return rows(scope, input.list).flatMap((row) => {
		const entries = Object.entries(input.as).map(([name, source]) => {
			const found = sourceAt(row, source);
			return [name, typeof found === 'string' ? found.trim() : found] as const;
		});
		if (entries.some(([, found]) => found === '' || found === null || found === undefined))
			return [];
		const item = Object.fromEntries(entries);
		if (input.unique) {
			if (seen.has(item[input.unique])) return [];
			seen.add(item[input.unique]);
		}
		return [item];
	});
}

export function holds(input: Condition, scope: PageScope): boolean {
	if (typeof input === 'string') return Boolean(sourceAt(scope, input));
	if ('not' in input) return !holds(input.not, scope);
	if ('all' in input) return input.all.every((item) => holds(item, scope));
	if ('any' in input) return input.any.some((item) => holds(item, scope));
	if ('empty' in input) return rows(scope, input.empty).length === 0;
	return readValue(input.is[0], scope) === readValue(input.is[1], scope);
}

/** `run` turns an action name and its fixed arguments into a handler, or undefined when off. */
export function readValue(input: PageValue, scope: PageScope): unknown {
	if (typeof input === 'string') return sourceAt(scope, input);
	if ('literal' in input) return input.literal;
	if ('text' in input) return fillText(input.text, scope);
	if ('if' in input) return holds(input.if, scope);
	if ('first' in input) {
		const rule = input.first.find((item) => holds(item.when, scope));
		if (rule) return readValue(rule.then, scope);
		return input.otherwise === undefined ? undefined : readValue(input.otherwise, scope);
	}
	if ('count' in input) {
		const where = Object.entries(input.where ?? {});
		return rows(scope, input.count).filter((row) => where.every(([k, v]) => sourceAt(row, k) === v))
			.length;
	}
	if ('list' in input) return listRows(input, scope);
	if ('choose' in input) {
		const options = rows(scope, input.from) as { value: unknown }[];
		const saved = sourceAt(scope, input.choose);
		return options.some((item) => item.value === saved) ? saved : (options[0]?.value ?? null);
	}
	const handler = sourceAt(scope, 'actions.' + input.action);
	if (typeof handler !== 'function') return undefined;
	const args = Object.fromEntries(
		Object.entries(input.with ?? {}).map(([name, item]) => [name, readValue(item, scope)])
	);
	return (event: unknown) => handler(event, args);
}
