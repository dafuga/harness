// @harness-uid u_kw7hf3onif
import type { ContractRow } from './buildPartRows.types';
import type { ReadyModule } from './buildPartLadder.types';

export interface WireBriefInput {
	crop?: string;
	rows: ContractRow[];
	shortlist: ReadyModule[];
	refusal?: string;
}

function rowLine(row: ContractRow): string {
	return row.kind === 'text'
		? `- ${row.id} text "${row.value}"`
		: `- ${row.id} ${row.role ?? 'control'} "${row.value}"`;
}

function moduleLines(module: ReadyModule): string {
	const spec = module.import || module.source;
	const inputs = module.inputs
		.map((input) => `${input.name}: ${input.type}${input.required ? ' (required)' : ''}`)
		.join(', ');
	return `- ${module.name} (${spec}): ${module.purpose}${inputs ? ` | inputs: ${inputs}` : ''}`;
}

/** Pure: inline wire-only attempt brief with crop, contract rows, shortlisted typed inputs and retry refusal. */
export function wireBrief({ crop, rows, shortlist, refusal }: WireBriefInput): string {
	const sections = [
		'Wire this part by composing the shortlisted ready modules below; do not re-implement them inline.',
		crop ? `Design crop: ${crop}` : '',
		rows.length ? `Contract rows:\n${rows.map(rowLine).join('\n')}` : '',
		shortlist.length ? `Shortlisted modules:\n${shortlist.map(moduleLines).join('\n')}` : '',
		refusal
			? `Previous attempt refused: ${refusal}\nFix that refusal while staying wire-only.`
			: '',
		'Stay fast and scoped: edit only the allowed part files and exit—do not run `harness` CLI commands, repo-wide typecheck/svelte-check/audit, or `/tmp` scripts; the build tester judges your edits right after your turn.'
	];
	return sections.filter(Boolean).join('\n\n');
}
