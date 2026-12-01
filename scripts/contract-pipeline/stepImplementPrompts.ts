// @harness-uid u_h2cj5iwl23
import { resolve } from 'node:path';
import { rowDataFields } from './rowDataFormats';
import { loadTaskDocs, readDetails } from './rowDataTasks';
import type { StepOutcome } from './stepCase';
import type {
	CheckRow,
	ContractPromptInput,
	FilePromptInput,
	ShownChecks
} from './stepImplementPrompts.types';

const dataFields: readonly string[] = [...rowDataFields, 'browser'];
/** One check may take this much of a prompt; tester data past it is cut and the text says so. */
export const checkCap = 6_000;
const diagnosticCap = 2_000;
const repairCap = 24_000;

const rules = [
	'You implement one module from its contract. The existing implementation is withheld: you write it from the contract alone.',
	'Each request names one file. Return the complete source of that file and nothing else.',
	'Export exactly what the contract provides, with those names, parameters and types. Each request lists the import lines that exist for that file: copy the ones you need exactly as written and never write another import path.',
	'Every state, default, error class and message, attribute, role, accessible name, label text and callback in the contract and in its checks must be exactly as written: independent checks run against your file with those exact values.',
	`Each contract check is listed as the row the independent judge runs. Its data (${dataFields.join(', ')}) is what the judge does: the file it mounts or calls, the props, arguments and stand-ins it passes in, and the exact values it then expects. Your code must give those values for exactly that input.`,
	'A .svelte file is Svelte 5: props with $props(), state with $state(), derived values with $derived(), callbacks as function props. A .ts file is strict TypeScript.',
	'Keep it small and direct. No placeholder, no TODO, no code the contract does not ask for.'
];

const cut = (text: string, cap: number, what: string) =>
	text.length <= cap
		? text
		: `${text.slice(0, cap)}\n[cut for size: the first ${cap} of ${text.length} characters of this ${what}]`;
const files = (list: { name: string; text: string }[]) =>
	list.map(({ name, text }) => `--- ${name}\n${text}`);

/**
 * The checks of one unit as the shared tester has them, by caseId: the rows of the unit's task in
 * the tester's tasks directory. Empty when there is no directory, no task for the unit or no
 * readable row, so the frozen rows are shown instead.
 */
export function judgeRows(cwd: string, tasks: string | undefined, unit: string) {
	const rows = new Map<string, CheckRow>();
	if (!tasks) return rows;
	try {
		const loaded = loadTaskDocs(resolve(cwd, tasks)).get(unit);
		for (const row of loaded ? readDetails(loaded.doc).exampleTests : [])
			if (typeof row.caseId === 'string') rows.set(row.caseId, { ...row, caseId: row.caseId });
	} catch {
		rows.clear();
	}
	return rows;
}

/** One check as JSON. Over the cap, the row stays whole and its tester data is cut, with a note. */
export function checkText(row: CheckRow, cap: number = checkCap): string {
	const whole = JSON.stringify(row);
	if (whole.length <= cap) return whole;
	const data = Object.entries(row).filter(([field, value]) => dataFields.includes(field) && value);
	const plain = Object.entries(row).filter(([field]) => !data.some(([name]) => name === field));
	const stated = cut(JSON.stringify(Object.fromEntries(plain)), cap, 'check');
	if (!data.length) return stated;
	const text = data.map(([field, value]) => `${field}: ${JSON.stringify(value)}`).join('\n');
	const room = Math.max(0, cap - stated.length);
	return `${stated}\nTESTER DATA [cut for size: the first ${room} of ${text.length} characters]:\n${text.slice(0, room)}`;
}

/** The shared prompt of one unit: rules, contract, every check as the judge has it, dependencies. */
export function contractPrompt(input: ContractPromptInput): string {
	const { exampleTests, ...details } = input.details;
	const contract = { unit: input.unit, files: input.files, contract: input.contract, details };
	const judged = exampleTests.filter((row) => input.judge.has(row.caseId)).length;
	return [
		...rules,
		'Contract (JSON):',
		JSON.stringify(contract),
		`Contract checks (${exampleTests.length}; ${judged} as the judge's own row, any other as the contract states it):`,
		...exampleTests.map((row) => {
			const shown = input.judge.get(row.caseId) ?? row;
			return `CHECK ${row.title ?? ''} #${row.caseId}\n${checkText(shown)}`;
		}),
		'Dependencies (read-only):',
		...files(input.dependencies),
		...(input.omitted.length
			? ['Dependencies left out for size (not shown): ' + input.omitted.join(', ')]
			: [])
	].join('\n');
}

/** The request for one file: its import lines, the module's other files, and what did not pass. */
export function filePrompt(input: FilePromptInput): string {
	const { file, imports, others, current } = input;
	return [
		'Write the file ' + file + '.',
		...(imports.length
			? ['The only import lines that exist for this file (copy the ones you need):', ...imports]
			: ['This file needs no import.']),
		...(others.length ? ['The other files of this module as you wrote them:'] : []),
		...files(others),
		...(current
			? ['Your current version of ' + file + ':', current]
			: ['Start from this shape for this kind of file:', input.template]),
		...(input.failures
			? [
					'These contract checks were run against your files and did not pass. The checks state the contract; correct your code where it differs from the contract, and return the complete file (unchanged if this file is not the cause).',
					input.failures
				]
			: [])
	].join('\n');
}

/**
 * What goes back to the model about the failed checks: each as its judge has it (the tester's row
 * with its data, or the frozen test that decided it) and the result. A check too long is cut with
 * a note; past the total, whole checks are left out and named.
 */
export function repairText(
	failed: Pick<StepOutcome, 'name' | 'body' | 'diagnostic'>[],
	shown: ShownChecks,
	assembly?: string
): string {
	const blocks: string[] = [];
	const left: string[] = [];
	let used = 0;
	for (const row of failed) {
		const caseId = row.name.slice(row.name.lastIndexOf('#') + 1);
		const judged = shown.fallback.includes(caseId) ? undefined : shown.judge.get(caseId);
		const check = judged
			? 'CHECK AS THE JUDGE RUNS IT (the row with its tester data):\n' + checkText(judged)
			: 'CHECK AS WRITTEN:\n' + cut(row.body, checkCap, 'check');
		const block = `CHECK ${row.name}\n${check}\nRESULT:\n${cut(row.diagnostic ?? '', diagnosticCap, 'result')}`;
		if (blocks.length && used + block.length > repairCap) left.push(row.name);
		else {
			blocks.push(block);
			used += block.length;
		}
	}
	if (left.length)
		blocks.push(`NOT SHOWN FOR SIZE: ${left.length} more failed checks: ${left.join('; ')}`);
	if (assembly) blocks.push('WHOLE TEST FILE RESULT:\n' + cut(assembly, 4_000, 'result'));
	return blocks.join('\n\n');
}
