// @harness-uid u_tld7vb5eo6
import type { AiLadderSource, FactoryAiEffort, FactoryAiLadderRung } from './FactorySpec.types';

const EFFORT_SUFFIXES: ReadonlySet<string> = new Set(['low', 'medium', 'high', 'max']);

const SHORT_MODEL_NAMES: Readonly<Record<string, string>> = {
	'muse-ember-1.1': 'Ember 1.1',
	'muse-spark-1.1': 'Spark 1.1',
	'claude-haiku-5-5': 'Haiku',
	'claude-sonnet-5-5': 'Sonnet',
	'claude-opus-5-5': 'Opus',
	'claude-sonnet-5-6': 'Sonnet',
	'claude-opus-5-6': 'Opus'
};

const SHORT_EFFORT_NAMES: Readonly<Record<FactoryAiEffort, string>> = {
	low: 'low',
	medium: 'med',
	high: 'high',
	max: 'max'
};

/** Default AI step ladder: start on Muse Ember 1.1, climb to Haiku max, then Sonnet medium. */
export const DEFAULT_AI_MODEL_LADDER: readonly FactoryAiLadderRung[] = [
	{ model: 'muse-ember-1.1', effort: 'medium' },
	{ model: 'claude-haiku-5-5', effort: 'max' },
	{ model: 'claude-sonnet-5-5', effort: 'medium' }
];

/** Parse a `model:effort` or bare `model` rung string into a structured ladder rung. */
export function parseLadderRungString(
	entry: string,
	defaultEffort: FactoryAiEffort = 'medium'
): FactoryAiLadderRung {
	const trimmed = entry.trim();
	const colon = trimmed.lastIndexOf(':');
	if (colon > 0) {
		const suffix = trimmed.slice(colon + 1);
		if (EFFORT_SUFFIXES.has(suffix)) {
			return { model: trimmed.slice(0, colon), effort: suffix as FactoryAiEffort };
		}
	}
	return { model: trimmed, effort: defaultEffort };
}

function rungKey(rung: FactoryAiLadderRung): string {
	return `${rung.model}:${rung.effort}`;
}

/**
 * Resolve an AI step's ordered model ladder.
 * Uses explicit `modelLadder` when declared; otherwise combines `model`/`effort` with `fallbackOrder`.
 */
export function resolveAiModelLadder(ai?: AiLadderSource): FactoryAiLadderRung[] {
	if (!ai) return [...DEFAULT_AI_MODEL_LADDER];
	if (ai.modelLadder && ai.modelLadder.length > 0) {
		return ai.modelLadder.map((rung) => ({ ...rung }));
	}
	const effort = ai.effort ?? 'medium';
	const rungs: FactoryAiLadderRung[] = [];
	const seen = new Set<string>();
	const pushUnique = (rung: FactoryAiLadderRung) => {
		const key = rungKey(rung);
		if (seen.has(key)) return;
		seen.add(key);
		rungs.push(rung);
	};
	if (ai.model) pushUnique({ model: ai.model, effort });
	for (const entry of ai.fallbackOrder ?? []) {
		pushUnique(parseLadderRungString(entry, effort));
	}
	return rungs.length > 0 ? rungs : [...DEFAULT_AI_MODEL_LADDER];
}

/** Short human-readable label for a single rung (e.g. `Ember`, `Haiku max`, `Sonnet med`). */
export function formatAiLadderRung(rung: FactoryAiLadderRung): string {
	const name = SHORT_MODEL_NAMES[rung.model] ?? rung.model;
	if (rung.model.startsWith('muse-') && rung.effort === 'medium') return name;
	return `${name} ${SHORT_EFFORT_NAMES[rung.effort]}`;
}

/** Format an AI step's full ladder for design sheets and logs (e.g. `Ember 1.1 → Haiku max → Sonnet med`). */
export function formatAiModelLadder(ai?: AiLadderSource): string {
	return resolveAiModelLadder(ai).map(formatAiLadderRung).join(' → ');
}
