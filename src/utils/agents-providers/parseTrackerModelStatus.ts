// @harness-uid u_gs5pnxnxt4
import type { TrackerTaskTable } from './parseTrackerModelStatus.types';

const heading = /^#{1,4}[ \t]*Task-type rules.*$/im;
const policyHeading = /^#{1,4}[ \t]+(.+)$/gm;
const emberDefault = /^EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY\b/i;
const mapPolicy = /^\s*- Map escape keywords:[ \t]*(.+)$/im;
const currentPolicy = /[(;,][ \t]*CURRENT[ \t]*(?=[,)]|$)/i;
const neonDefault = /^#{1,4}[ \t]+DEFAULT[ \t]*=[ \t]*GEMINI 4 NEON(?:[ \t(]|$)/im;
const antigravityDefault =
	/^#{1,4}[ \t]+DEFAULT[ \t]*=[ \t]*ANTIGRAVITY CLAUDE AND GPT(?:[ \t(]|$)/im;
const effort = '(low|medium|high|xhigh|max)';
// A model cell names a model id in backticks, or a family and version, then its effort.
const modelId = new RegExp(`\`(claude-[a-z0-9.-]+)\`\\)?,?\\s+${effort}\\b`, 'i');
const family = `(Opus|Sonnet|Fable|Haiku)\\s+[\\d.]+,?\\s+${effort}\\b`;

const spec = (found: RegExpExecArray | null) =>
	found ? `${found[1].toLowerCase()}:${found[2].toLowerCase()}` : undefined;
const named = (cell: string) =>
	spec(modelId.exec(cell)) ?? spec(new RegExp(family, 'i').exec(cell));
const labelled = (cell: string, label: string) =>
	spec(new RegExp(`\\b${label}:\\s*(?:Claude\\s+)?${family}`, 'i').exec(cell));

/**
 * The current Gemini default and the fixed routes in the "Task-type rules" table.
 * Rows it cannot read are left out, so those task types keep the built-in model.
 */
export function parseTrackerModelStatus(text: string): TrackerTaskTable {
	// Older sections still say CURRENT, including a superseded task table.
	const first = text.matchAll(policyHeading).next().value?.[1] ?? '';
	if (/^EVERY SESSION ON ASTRA MEDIUM, EXCEPT CHIEF OF STAFF\b/i.test(first))
		return { defaultAstra: true };
	const table = defaultRoute(text);
	for (const [task, cell] of ruleRows(text)) {
		if (/coordinator|orchestrator/i.test(task)) table.coordinator = named(cell);
		else if (/^design\b/i.test(task)) table.design = named(cell);
		else if (/^deploys?\b/i.test(task)) {
			table.deployBuildflexity = labelled(cell, 'BuildFlexity');
			table.deploy = labelled(cell, 'Others');
		}
	}
	return Object.fromEntries(Object.entries(table).filter(([, value]) => value));
}

function ruleRows(text: string) {
	const start = heading.exec(text);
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

function defaultRoute(text: string): TrackerTaskTable {
	const headings = [...text.matchAll(policyHeading)];
	const active = headings.findIndex(
		([, title], index) => emberDefault.test(title) && (index === 0 || currentPolicy.test(title))
	);
	if (active >= 0) {
		const section = text.slice(headings[active].index, headings[active + 1]?.index);
		const keywords = mapPolicy
			.exec(section)?.[1]
			.split(',')
			.map((word) => word.trim());
		return { defaultEmber: true, ...(keywords && { mapEmberEscapes: keywords.filter(Boolean) }) };
	}
	if (antigravityDefault.test(text)) return { defaultAntigravity: true };
	return neonDefault.test(text) ? { defaultGemini: 'neon' } : {};
}
