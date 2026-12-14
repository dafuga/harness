// @harness-uid u_cp4m8n2k7v
import type { PlanShape } from './uiWiringPinPreflight.types';

const NOUN_KEY_HINTS: Record<string, RegExp> = {
	options: /option/i,
	tiles: /tile|item|browser|row|card/i,
	cards: /card|item|row|task/i,
	choices: /choice|item|option/i,
	pictures: /item|picture|image|photo/i,
	days: /day/i,
	columns: /column/i
};

function collectArrays(value: unknown, prefix = '', out: Array<{ key: string; len: number }> = []): Array<{ key: string; len: number }> {
	if (Array.isArray(value)) {
		out.push({ key: prefix, len: value.length });
		return out;
	}
	if (!value || typeof value !== 'object') return out;
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		collectArrays(v, k, out);
	}
	return out;
}

function extractPromises(text: string): Array<{ count: number; noun: string; phrase: string }> {
	if (/showing\s+\d+\s+of\s+\d+/i.test(text)) return [];
	const out: Array<{ count: number; noun: string; phrase: string }> = [];
	const re = /\b(\d+)\s+(options|tiles|cards|choices|pictures|days|columns)\b|\b(\d+)-day\b/gi;
	for (const m of text.matchAll(re)) {
		const count = Number(m[1] ?? m[3]);
		const noun = (m[2] ?? 'days').toLowerCase();
		if (count >= 2 && count <= 31) out.push({ count, noun, phrase: m[0] });
	}
	return out;
}

function collectTitles(value: unknown, out: string[] = []): string[] {
	if (!value || typeof value !== 'object') return out;
	if (Array.isArray(value)) return out;
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		if (k === 'title' && typeof v === 'string') out.push(v);
		else if (v && typeof v === 'object' && !Array.isArray(v)) collectTitles(v, out);
	}
	return out;
}

const BUILDER_JARGON_RE = /\b(?:iso\s+dates?|derived\s+from|fixture\s+props?|ui-local|sample\s+fixture)\b/i;

function collectBuilderJargon(value: unknown, stateName: string, out: string[]): void {
	if (typeof value === 'string') {
		const m = BUILDER_JARGON_RE.exec(value);
		if (m) out.push(`State "${stateName}" sample data contains builder-note jargon "${m[0]}" (use user-facing copy)`);
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) collectBuilderJargon(item, stateName, out);
		return;
	}
	if (!value || typeof value !== 'object') return;
	for (const v of Object.values(value as Record<string, unknown>)) collectBuilderJargon(v, stateName, out);
}

/** Verify that states or fixture titles naming an item count ("3 tiles", "7-day", "3 options") actually supply that many items in fixtureProps, and refuse builder-note jargon in visible sample strings. */
export function collectCountParityIssues(plan: Pick<PlanShape, 'states'>): string[] {
	const issues: string[] = [];
	for (const st of plan.states ?? []) {
		if (st.notApplicable || !st.fixtureProps) continue;
		collectBuilderJargon(st.fixtureProps, st.name, issues);
		const arrays = collectArrays(st.fixtureProps);
		if (arrays.length === 0) continue;
		const texts = [st.when ?? '', st.shows ?? '', ...collectTitles(st.fixtureProps)].join(' | ');
		for (const p of extractPromises(texts)) {
			const hint = NOUN_KEY_HINTS[p.noun];
			const matching = arrays.filter((a) => hint?.test(a.key));
			if (matching.length === 0) continue;
			const best = Math.max(...matching.map((a) => a.len));
			if (best < p.count) {
				issues.push(`State "${st.name}" promises "${p.phrase}" but sample data has only ${best} ${p.noun}`);
			}
		}
	}
	return issues;
}
