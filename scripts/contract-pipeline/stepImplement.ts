// @harness-uid u_h2cj5iwl23
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { appendEvent } from './pipelineArtifacts';
import { hiddenTests, type HiddenTests } from './stepAcceptance';
import { askStep } from './stepAsk';
import { importLines, unresolvedImports } from './stepImports';
import { dependencySources } from './stepContext';
import { loadFrozen, runFrozen } from './stepFrozen';
import { judge, type Judged } from './stepTester';
import {
	meteredAsk,
	owned,
	runStepTask,
	type StepReceipts,
	type StepTaskOptions,
	type StepTaskResult
} from './stepTask';

const sourceReply = z.strictObject({ source: z.string().min(1).max(60_000) });
const code = (name: string) => /\.(svelte|[cm]?[jt]sx?)$/.test(name);
/** Types first, then error classes, then the rest, a component last: each file sees the earlier ones. */
const order = (name: string) =>
	name.endsWith('.types.ts') ? 0 : /Error\.ts$/.test(name) ? 1 : name.endsWith('.svelte') ? 3 : 2;

const rules = [
	'You implement one module from its contract. The existing implementation is withheld: you write it from the contract alone.',
	'Each request names one file. Return the complete source of that file and nothing else.',
	'Export exactly what the contract provides, with those names, parameters and types. Each request lists the import lines that exist for that file: copy the ones you need exactly as written and never write another import path.',
	'Every state, default, error class and message, attribute, role, accessible name, label text and callback in the contract and in its checks must be exactly as written: independent checks run against your file with those exact values.',
	'A .svelte file is Svelte 5: props with $props(), state with $state(), derived values with $derived(), callbacks as function props. A .ts file is strict TypeScript.',
	'Keep it small and direct. No placeholder, no TODO, no code the contract does not ask for.'
];

/** One starting shape per kind of file; the contract fills it in. */
const templates: Record<string, string> = {
	types:
		'// Types only: export type / export interface with every field, optional mark and literal union the contract names. No runtime code.',
	error:
		'export class NameError extends Error {\n\tconstructor(message: string) {\n\t\tsuper(message);\n\t\tthis.name = "NameError";\n\t}\n}',
	component:
		'<script lang="ts">\n\t// imports from the dependencies\n\tinterface Props {\n\t\t// every prop the contract names, with its type\n\t}\n\tlet { /* props with their defaults; $bindable() for a two-way prop */ }: Props = $props();\n\t// $state and $derived values, then one function per user action\n</script>\n\n<!-- markup: every role, label, class, attribute and text the contract checks read; handlers as onclick={...} -->',
	code: '// imports from the dependencies and from the other files of this module\nexport class Name {\n\tconstructor(/* what the contract inputs name */) {}\n\t// one public method per contract output: validate first, throw the contract error class with its exact message, then do the work\n}'
};
export const templateFor = (name: string) =>
	name.endsWith('.types.ts')
		? 'types'
		: /Error\.ts$/.test(name)
			? 'error'
			: name.endsWith('.svelte')
				? 'component'
				: 'code';

export interface Implemented {
	result: StepTaskResult;
	rounds: number;
	files: string[];
	/** The module's existing tests against the new code; the model never saw them or their result. */
	hidden?: HiddenTests;
	/** Who wrote the contract checks' tests: frozen ones proven on the existing code, or this model. */
	tests: 'shared tester' | 'frozen before implementation' | 'haiku';
	/** With the shared tester as judge: how many checks it decided, and which fell back or stayed open. */
	judged?: Judged;
	/** Contract checks with no frozen test: nothing decided them. */
	undecided: number;
	templates: string[];
	/** Put the withheld files back. Call it after the final check has run against the new code. */
	restore(): void;
}

/**
 * The build step when the model implements: the module's own code is taken away, Haiku writes it
 * from the contract, then writes one test per contract check, and the code is corrected from the
 * failing checks until they pass or the rounds end.
 */
export async function implementTask(options: StepTaskOptions): Promise<Implemented> {
	const { task, cwd, out, signal } = options;
	const files = owned(task)
		.filter(code)
		.sort((a, b) => order(a) - order(b));
	const originals = new Map(files.map((file) => [file, readFileSync(resolve(cwd, file), 'utf8')]));
	const dependencies = dependencySources(
		cwd,
		files.map((name) => ({ name, text: originals.get(name) ?? '' }))
	).filter(({ name }) => !files.includes(name));
	const restore = () => {
		for (const [file, text] of originals) writeFileSync(resolve(cwd, file), text);
	};
	appendFileSync(join(out, 'withheld.txt'), files.map((file) => file + '\n').join(''));
	const saved = join(out, 'implemented', task.module.id);
	const write = (file: string, text: string) => {
		writeFileSync(resolve(cwd, file), text);
		mkdirSync(dirname(join(saved, file)), { recursive: true });
		writeFileSync(join(saved, file), text);
	};
	try {
		for (const file of files) write(file, '');
		const details = JSON.parse(task.instructions!.slice(task.instructions!.indexOf('\n') + 1));
		const promptFile = join(out, 'step-prompts', task.module.id + '.implement.txt');
		mkdirSync(dirname(promptFile), { recursive: true });
		const contract = { unit: task.module.id, files, contract: task.wantedContract, details };
		writeFileSync(
			promptFile,
			[...rules, 'Contract (JSON):', JSON.stringify(contract), 'Dependencies (read-only):']
				.concat(dependencies.map(({ name, text }) => `--- ${name}\n${text}`))
				.join('\n')
		);
		const receipts: StepReceipts = { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 };
		const ask = meteredAsk({ ...options, callBudget: 0.6 }, promptFile, receipts);
		const record = (event: object) =>
			appendEvent(out, { ...event, unit: task.module.id, atMs: Date.now() });
		const author = async (round: number, failures?: string) => {
			for (const file of files) {
				const current = readFileSync(resolve(cwd, file), 'utf8');
				const others = files
					.filter((name) => name !== file)
					.map((name) => ({ name, text: readFileSync(resolve(cwd, name), 'utf8') }))
					.filter(({ text }) => text);
				const imports = importLines(originals.get(file) ?? '');
				const prompt = [
					'Write the file ' + file + '.',
					...(imports.length
						? [
								'The only import lines that exist for this file (copy the ones you need):',
								...imports
							]
						: ['This file needs no import.']),
					...(others.length ? ['The other files of this module as you wrote them:'] : []),
					...others.map(({ name, text }) => `--- ${name}\n${text}`),
					...(current
						? ['Your current version of ' + file + ':', current]
						: ['Start from this shape for this kind of file:', templates[templateFor(file)]]),
					...(failures
						? [
								'These contract checks were run against your files and did not pass. The checks state the contract; correct your code where it differs from the contract, and return the complete file (unchanged if this file is not the cause).',
								failures
							]
						: [])
				].join('\n');
				const step = 'implement-' + (files.indexOf(file) + 1);
				let reply = await askStep(ask, signal, { step, attempt: round, prompt }, sourceReply);
				for (let again = 0; again < 2 && 'data' in reply; again++) {
					const missing = unresolvedImports(cwd, file, reply.data.source);
					if (!missing.length) break;
					record({ event: 'implement-import', step, round, file, missing });
					const fix = `${prompt}\nYour last answer imported paths that do not exist: ${missing.join(', ')}. Use only the import lines listed above. Your last answer:\n${reply.data.source}`;
					reply = await askStep(ask, signal, { step, attempt: round, prompt: fix }, sourceReply);
				}
				record({ event: 'implement-result', step, round, file, ok: 'data' in reply });
				if ('data' in reply) write(file, reply.data.source);
			}
		};
		await author(0);
		const total = (result: StepTaskResult): StepTaskResult => ({
			...result,
			calls: result.calls + receipts.calls,
			costUsd: result.costUsd + receipts.costUsd
		});
		const testing = { ...options, rowRepair: false, hideReferences: true };
		const frozen = loadFrozen(process.env.HARNESS_STEP_FROZEN_TESTS, task.module.id);
		const tasks = process.env.HARNESS_STEP_TESTER_TASKS;
		let judged: Judged | undefined;
		const test = async (kept?: StepTaskResult['draft']) => {
			if (!tasks) return frozen ? runFrozen(testing, frozen) : runStepTask({ ...testing, kept });
			const run = judge(testing, tasks, details.exampleTests, frozen);
			judged = run.judged;
			return run.result;
		};
		let result = await test();
		let spent = { calls: result.calls, costUsd: result.costUsd };
		const limit = Number(process.env.HARNESS_IMPLEMENT_ROUNDS ?? 2);
		let rounds = 0;
		while ((result.failed.length || result.assembly) && rounds < limit) {
			rounds++;
			const failures = result.failed
				.map(
					(row) => `CHECK ${row.name}\nCHECK AS WRITTEN:\n${row.body}\nRESULT:\n${row.diagnostic}`
				)
				.concat(result.assembly ? ['WHOLE TEST FILE RESULT:\n' + result.assembly] : [])
				.join('\n\n')
				.slice(0, 14_000);
			await author(rounds, failures);
			result = await test(result.draft);
			spent = { calls: spent.calls + result.calls, costUsd: spent.costUsd + result.costUsd };
			record({ event: 'implement-round', round: rounds, failed: result.failed.length });
		}
		const existing = task.verificationFiles.filter((name) => !task.module.files.includes(name));
		const hidden = hiddenTests(cwd, existing);
		record({ event: 'hidden-tests', ok: hidden?.ok, passed: hidden?.passed, total: hidden?.total });
		return {
			result: total({ ...result, ...spent }),
			rounds,
			files,
			hidden,
			tests: tasks ? 'shared tester' : frozen ? 'frozen before implementation' : 'haiku',
			undecided:
				judged?.undecided.length ??
				(frozen ? details.exampleTests.length - frozen.proven.length : 0),
			judged,
			templates: [...new Set(files.map(templateFor))],
			restore
		};
	} catch (error) {
		restore();
		throw error;
	}
}
