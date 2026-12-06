// @harness-uid u_gs5pnxnxt4
import type { DesignTier, DesignRouteChoice } from './designTaskRoute.types';
import type { TrackerModelItem } from './classifyTrackerTask.types';
import type { TrackerTaskTable } from './parseTrackerModelStatus.types';

const explicitTier =
	/\bdesign[- ]tier\s*[:=]\s*(variant|simple|sonnet|page|flow|medium|opus|core|novel|new|fable)\b/i;

const corePatterns = [
	/\bnew visual (?:language|direction|identity|system)\b/i,
	/\b(?:new|redesign)\s+(?:the\s+)?(?:home|navigation|nav)\s+(?:concept|dashboard|layout|shell)\b/i,
	/\bgive daniel options\b|\bdesign options\b|\bopen product questions?\b/i,
	/\bshared styles\b|\bfirst (?:card )?family\b|\bfable core\b/i
];

const variantPatterns = [
	/\b(?:extra|remaining|additional|all)\s+states?\b|\bstate sheets?\b/i,
	/\b(?:phone|mobile|iphone|mac|tablet)\s+(?:size|sizes|variant|variants|layout)\b/i,
	/\b(?:sibling|another)\s+(?:card|cards|screen|screens|state|states|variant|variants)\b/i,
	/\b(?:copy|sample[- ]data|text)\s+(?:change|changes|update|updates|tweaks?)\b/i,
	/\bvariants?\s+of\s+(?:an?\s+)?existing\b|\bpattern reuse\b|\bsonnet (?:child|variant)\b/i
];

const pagePatterns = [
	/\bnew\s+(?:page|pages|view|views|flow|flows|modal|drawer|sheet|panel|screen)\b/i,
	/\bexisting (?:design[- ]system )?parts\b|\bwritten spec\b/i,
	/\b(?:subtasks?|lists?)\s+(?:page|view|design|designs|mockups?)\b/i,
	/\bnew card family\b/i
];

const tierAliases: Record<string, DesignTier> = {
	variant: 'variant',
	simple: 'variant',
	sonnet: 'variant',
	page: 'page',
	flow: 'page',
	medium: 'page',
	opus: 'page',
	core: 'core',
	novel: 'core',
	new: 'core',
	fable: 'core'
};

function parseExplicitTier(text: string): DesignTier | undefined {
	const match = text.match(explicitTier)?.[1]?.toLowerCase();
	return match ? tierAliases[match] : undefined;
}

/**
 * Classifies a design item into the vvfexn routing rubric:
 * - `variant`: Sonnet 5.5 medium (existing styles + sibling pattern)
 * - `page`: Opus 5.5 high (new page/flow from existing design-system parts)
 * - `core`: Fable 5.2 high (new visual language, options, shared styles, or ambiguous)
 */
export function classifyDesignTier(item: TrackerModelItem): DesignTier {
	const text = [item.title, item.notes, item.brief].filter(Boolean).join('\n');
	if (!text.trim()) return 'core';
	const explicit = parseExplicitTier(text);
	if (explicit) return explicit;
	if (corePatterns.some((pattern) => pattern.test(text))) return 'core';
	if (variantPatterns.some((pattern) => pattern.test(text))) return 'variant';
	if (pagePatterns.some((pattern) => pattern.test(text))) return 'page';
	return 'core';
}

export function designTaskRoute(
	item: TrackerModelItem,
	table: TrackerTaskTable = {}
): DesignRouteChoice {
	const tier = classifyDesignTier(item);
	if (tier === 'variant') {
		return { tier, spec: 'sonnet:medium', retry: ['opus:high'], label: 'design (variant)' };
	}
	if (tier === 'page') {
		return { tier, spec: 'opus:high', retry: ['fable:high'], label: 'design (page)' };
	}
	return { tier, spec: table.design ?? 'fable:high', retry: [], label: 'design' };
}

export type { DesignTier, DesignRouteChoice } from './designTaskRoute.types';

export { designTaskRoute as designRouteChoice };
