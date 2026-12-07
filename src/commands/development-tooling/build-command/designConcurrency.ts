// @harness-uid u_kw7hf3onif
import type { DrawSession, SessionGate } from './designReferenceDrawing.types';

export const maxConcurrentDesignCalls = 4;

const gates = new WeakMap<DrawSession, SessionGate>();

function gateFor(session: DrawSession): SessionGate {
	let gate = gates.get(session);
	if (!gate) {
		gate = { active: 0, waiters: [] };
		gates.set(session, gate);
	}
	return gate;
}

async function withDesignSlot<T>(session: DrawSession, fn: () => Promise<T>): Promise<T> {
	const gate = gateFor(session);
	if (gate.active >= maxConcurrentDesignCalls) {
		await new Promise<void>((resolve) => gate.waiters.push(resolve));
	}
	gate.active += 1;
	try {
		return await fn();
	} finally {
		gate.active -= 1;
		gate.waiters.shift()?.();
	}
}

/** Run independent design calls concurrently up to the per-session cap when `parallelCalls` is enabled. */
export async function runDesignWave<T, R>(
	session: DrawSession,
	items: readonly T[],
	fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
	if (!session.parallelCalls || items.length <= 1) {
		const out: R[] = [];
		for (const [index, item] of items.entries()) out.push(await fn(item, index));
		return out;
	}
	return Promise.all(items.map((item, index) => withDesignSlot(session, () => fn(item, index))));
}

function cleanFormAttrs(attrs: string): string {
	const kept = attrs
		.replace(
			/\s+(?:action|method|enctype|target|novalidate)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi,
			''
		)
		.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
	return /\brole\s*=/i.test(kept) ? kept : `${kept} role="group"`;
}

/** Deterministically strips `<link>`/`<base>` and converts `<form>` wrappers to `<div>` in LLM-drawn HTML. */
export function sanitizeDrawnHtml(html: string): string {
	return html
		.replace(/<(?:link|base)\b[^>]*>/gi, '')
		.replace(/<form\b([^>]*)>/gi, (_m, attrs: string) => `<div${cleanFormAttrs(attrs)}>`)
		.replace(/<\/form\s*>/gi, '</div>');
}

/** Whether a design target explicitly names a standalone modal, dialog, sheet, or drawer. */
export function isOverlayDesignTarget(target: string): boolean {
	return /(?:Dialog|Sheet|Modal|Drawer|Popover|Overlay)\b/i.test(
		target.replace(/^the page\s+/i, '').trim()
	);
}

/** Strips inline modal/dialog sections from resting non-overlay page outlines. */
export function filterOutlineSections<T extends { id: string; title: string; kind: string }>(
	target: string,
	sections: T[]
): T[] {
	if (isOverlayDesignTarget(target)) return sections;
	const kept = sections.filter((s) => s.kind !== 'dialog');
	return kept.length >= 1 ? kept : sections;
}

const structuralFixRe =
	/\binline\b[^.\n]*\bform\b|\bone main piece\b|\b(?:second|three) main\b|\bstacked\b[^.\n]*\bsheet|\bempty shell\b|\bchanges structure by size\b/i;

export const needsFreshSplitOutline = (fixText?: string): boolean =>
	Boolean(fixText && structuralFixRe.test(fixText));

export function healSharedCssForFix(sharedCss: string, fix?: string): string {
	if (!fix || !/\bempty\s+(?:vertical\s+)?gap\b|\baspect-ratio\b|\btall\s+fixed\b/i.test(fix))
		return sharedCss;
	return sharedCss.replace(/\baspect-ratio\s*:\s*1(?:\s*\/\s*1)?\s*;?/gi, '');
}
