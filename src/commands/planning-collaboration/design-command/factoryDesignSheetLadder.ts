// @harness-uid u_mivrfzcqpq
import type { FactoryStep } from '../../../../packages/factory-runtime/src';

const BADGE_MAX_CHARS = 42;

const EFFORT_LABELS: Readonly<Record<string, string>> = {
	low: 'low',
	medium: 'med',
	high: 'high',
	max: 'max'
};

const MODEL_LABELS: Readonly<Record<string, string>> = {
	'muse-ember-1.1': 'Ember 1.1',
	'muse-spark-1.1': 'Spark 1.1',
	'claude-haiku-5-5': 'Haiku',
	'claude-sonnet-5-5': 'Sonnet',
	'claude-opus-5-5': 'Opus'
};

function formatRung(model: string, effort: string): string {
	const name = MODEL_LABELS[model] ?? model;
	return model.startsWith('muse-') && effort === 'medium'
		? name
		: `${name} ${EFFORT_LABELS[effort] ?? effort}`;
}

function parseRungEntry(entry: string, fallbackEffort: string) {
	const t = entry.trim();
	const i = t.lastIndexOf(':');
	return i > 0 && t.slice(i + 1) in EFFORT_LABELS
		? { model: t.slice(0, i), effort: t.slice(i + 1) }
		: { model: t, effort: fallbackEffort };
}

/** Format an AI step's full model ladder (e.g. `Ember 1.1 → Haiku max → Sonnet med`). */
export function formatDesignSheetAiLadder(ai: Extract<FactoryStep, { kind: 'ai' }>['ai']): string {
	const explicit = (ai as { modelLadder?: Array<{ model: string; effort: string }> }).modelLadder;
	if (explicit?.length) return explicit.map((r) => formatRung(r.model, r.effort)).join(' → ');
	const seen = new Set<string>();
	const all = [
		{ model: ai.model, effort: ai.effort },
		...(ai.fallbackOrder ?? []).map((e) => parseRungEntry(e, ai.effort))
	];
	const rungs = all.filter((r) => {
		const k = `${r.model}:${r.effort}`;
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
	return rungs.map((r) => formatRung(r.model, r.effort)).join(' → ');
}

/** Wrap a ladder badge at ` → ` boundaries so every line fits inside the 320px phone box. */
export function wrapDesignSheetBadgeLines(badge: string): string[] {
	if (badge.length <= BADGE_MAX_CHARS) return [badge];
	const lines: string[] = [];
	let current = '';
	for (const part of badge.split(' → ')) {
		const next = current ? `${current} → ${part}` : part;
		if (current && next.length > BADGE_MAX_CHARS) {
			lines.push(current);
			current = `→ ${part}`;
		} else {
			current = next;
		}
	}
	if (current) lines.push(current);
	return lines;
}
