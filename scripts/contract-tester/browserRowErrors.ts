// @harness-uid u_hb3wnofxbs
import type { Page } from 'playwright';
import { expectedThrowName } from './lockedEvidence';
import type { CheckedErrorShape } from './lockedEvidence.types';
import type { UntrustedValue } from './untrustedValue.types';

/**
 * Keeps the real error objects inside the page (uncaught errors and unhandled rejections; the
 * mount script adds mount failures), so the class can be checked where the constructor lives.
 */
export async function captureErrorsInPage(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const g = globalThis as unknown as { __contractErrors: unknown[] };
		g.__contractErrors = [];
		const record = (event: Event) => {
			const seen = event as Event & { error?: unknown; message?: string; reason?: unknown };
			g.__contractErrors.push(event.type === 'error' ? (seen.error ?? seen.message) : seen.reason);
		};
		globalThis.addEventListener('error', record);
		globalThis.addEventListener('unhandledrejection', record);
	});
}

/** Runs in the page (self-contained): the first recorded error and its class check. */
function inspectFirstPageError(expected: string | null) {
	const g = globalThis as unknown as Record<string, unknown>;
	const list = (g.__contractErrors ?? []) as unknown[];
	if (!list.length) return null;
	const err = list[0];
	const isObj = typeof err === 'object' && err !== null;
	const field = (key: string) => (isObj ? (err as Record<string, unknown>)[key] : undefined);
	const resolveCtor = (): unknown => {
		if (!expected) return undefined;
		const mod = g.__contractModule as Record<string, unknown> | undefined;
		if (mod && Object.hasOwn(mod, expected)) return mod[expected];
		const builtins = ['Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError'];
		const more = ['EvalError', 'URIError', 'AggregateError', 'DOMException'];
		return builtins.concat(more).includes(expected) ? g[expected] : undefined;
	};
	const ctor = resolveCtor();
	const proto = (ctor as { prototype?: unknown } | undefined)?.prototype;
	return {
		name: field('name'),
		message: isObj ? field('message') : String(err),
		code: field('code'),
		classMatched: typeof ctor === 'function' ? isObj && Object.getPrototypeOf(err) === proto : null
	};
}

/**
 * The first error the page recorded, with its class checked in the page against the real
 * constructor: an export of the mounted module with the expected name, else a built-in error.
 * Undefined when the page recorded none (or is gone).
 */
export async function readCheckedPageError(
	page: Page,
	expectedThrows: UntrustedValue
): Promise<CheckedErrorShape | undefined> {
	const raw = await page
		.evaluate(inspectFirstPageError, expectedThrowName(expectedThrows))
		.catch(() => null);
	if (!raw) return undefined;
	const message = typeof raw.message === 'string' ? raw.message : '';
	return {
		checkedError: true,
		name: typeof raw.name === 'string' ? raw.name : '',
		// Svelte's dev build appends "\n\n\tin <Component>...\n" to init errors; the module did not.
		message: message.replace(/\n(?:\n(?:\t| {2})in [^\n]*)+\n$/, ''),
		...(raw.code !== undefined ? { code: raw.code } : {}),
		classMatched: raw.classMatched
	};
}
