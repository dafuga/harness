import type { ModelStatusTaskTable } from './modelStatus.types';

const headingPattern = /^#{1,4}[ \t]*Task-type rules.*$/im;
const policyHeadingPattern = /^#{1,4}[ \t]+(.+)$/gm;
const astraDefaultPattern = /^EVERY SESSION ON ASTRA MEDIUM, EXCEPT CHIEF OF STAFF\b/i;
const emberDefaultPattern = /^EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY\b/i;
const mapPolicyPattern = /^\s*- Map escape keywords:[ \t]*(.+)$/im;
const currentPolicyPattern = /[(;,][ \t]*CURRENT[ \t]*(?=[,)]|$)/i;
const neonDefaultPattern = /^#{1,4}[ \t]+DEFAULT[ \t]*=[ \t]*GEMINI 4 NEON(?:[ \t(]|$)/im;
const antigravityDefaultPattern =
	/^#{1,4}[ \t]+DEFAULT[ \t]*=[ \t]*ANTIGRAVITY CLAUDE AND GPT(?:[ \t(]|$)/im;
const effortGroup = '(low|medium|high|xhigh|max)';
const modelIdPattern = new RegExp(`\`(claude-[a-z0-9.-]+)\`\\)?,?\\s+${effortGroup}\\b`, 'i');
const familyPattern = `(Opus|Sonnet|Fable|Haiku)\\s+[\\d.]+,?\\s+${effortGroup}\\b`;

function formatSpec(found: RegExpExecArray | null): string | undefined {
	return found ? `${found[1].toLowerCase()}:${found[2].toLowerCase()}` : undefined;
}

function namedModel(cell: string): string | undefined {
	return (
		formatSpec(modelIdPattern.exec(cell)) ?? formatSpec(new RegExp(familyPattern, 'i').exec(cell))
	);
}

function labelledModel(cell: string, label: string): string | undefined {
	const pattern = new RegExp(`\\b${label}:\\s*(?:Claude\\s+)?${familyPattern}`, 'i');
	return formatSpec(pattern.exec(cell));
}

function extractRuleRows(text: string): [string, string][] {
	const start = headingPattern.exec(text);
	if (!start) return [];
	const [section] = text.slice(start.index + start[0].length).split(/^#{1,4}\s/m);
	return section
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.startsWith('|'))
		.map((line) =>
			line
				.split('|')
				.slice(1, 3)
				.map((cell) => cell.trim())
		)
		.filter((cells): cells is [string, string] => cells.length === 2);
}

function resolveDefaultRoute(text: string): ModelStatusTaskTable {
	const headings = [...text.matchAll(policyHeadingPattern)];
	const active = headings.findIndex(
		([, title], index) =>
			emberDefaultPattern.test(title) && (index === 0 || currentPolicyPattern.test(title))
	);
	if (active >= 0) {
		const section = text.slice(headings[active].index, headings[active + 1]?.index);
		const keywords = mapPolicyPattern
			.exec(section)?.[1]
			.split(',')
			.map((word) => word.trim())
			.filter(Boolean);
		return { defaultEmber: true, ...(keywords?.length ? { mapEmberEscapes: keywords } : {}) };
	}
	if (antigravityDefaultPattern.test(text)) return { defaultAntigravity: true };
	return neonDefaultPattern.test(text) ? { defaultGemini: 'neon' } : {};
}

/**
 * Workers-native parser for model-status.md matching src/utils/agents-providers/parseTrackerModelStatus.ts.
 * Unreadable rows are omitted; an empty result means the markdown did not declare a valid policy.
 */
export function parseModelStatusMarkdown(text: string): ModelStatusTaskTable {
	const first = text.matchAll(policyHeadingPattern).next().value?.[1] ?? '';
	if (astraDefaultPattern.test(first)) return { defaultAstra: true };
	const table: ModelStatusTaskTable = { ...resolveDefaultRoute(text) };
	for (const [task, cell] of extractRuleRows(text)) {
		if (/coordinator|orchestrator/i.test(task)) table.coordinator = namedModel(cell);
		else if (/^design\b/i.test(task)) table.design = namedModel(cell);
		else if (/^deploys?\b/i.test(task)) {
			table.deployBuildflexity = labelledModel(cell, 'BuildFlexity');
			table.deploy = labelledModel(cell, 'Others');
		}
	}
	return Object.fromEntries(
		Object.entries(table).filter(([, value]) => value !== undefined)
	) as ModelStatusTaskTable;
}
