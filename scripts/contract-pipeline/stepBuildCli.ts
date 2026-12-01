// @harness-uid u_h2cj5iwl23
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { generatedContractTest, pendingContractCase } from './contractAssertionCases';
import { storeRevisions, unbuilt } from './stepRevisions';
import { saveFrozen } from './stepFrozen';
import { implementTask, type Implemented } from './stepImplement';
import { checkScore, failedCheck } from './stepScore';
import { runStepTask } from './stepTask';
import { compileProof, reportPath } from './stepTypeOnly';
import map from '../h12bs4-pilot-test-map.json';

type TaskInput = {
	module: string;
	verificationFiles: string[];
	instructions: string;
	wantedContract: ModuleTask['wantedContract'] & { check?: { argv: string[] } };
	check?: { argv: string[] };
};
type Rule = { workspace: string; sources: string[]; generated?: string };
type Loaded = { input: TaskInput; file: string };

/**
 * Rig: build the named units from locked task inputs in this checkout, one step at a time, then
 * run each unit's unchanged declared check. Usage:
 * bun scripts/contract-pipeline/stepBuildCli.ts <tasks-directory> <output-directory> <unit...>
 */
export async function runStepBuildCommand(argv: string[] = process.argv.slice(2)): Promise<void> {
	const [tasksDirectory, outDirectory, ...units] = argv;
	if (!tasksDirectory || !outDirectory || !units.length)
		throw new Error('Usage: stepBuildCli.ts <tasks-directory> <output-directory> <unit...>');
	const out = resolve(outDirectory);
	await mkdir(out, { recursive: true, mode: 0o700 });
	const inputs = await loadInputs(resolve(tasksDirectory));
	const width = Number(process.env.HARNESS_STEP_MODULES ?? 2);
	const queue = [...units];
	const lane = async () => {
		for (let unit = queue.shift(); unit; unit = queue.shift()) {
			// One module without a contract, or one that throws, is reported and the set goes on.
			const current = unit;
			const result = await oneAtATime(current, () =>
				buildUnit(inputs.get(current), current, out).catch((error: unknown) =>
					unbuilt(current, error instanceof Error ? error.message : 'unknown failure')
				)
			);
			await writeFile(join(out, unit + '.result.json'), JSON.stringify(result, null, 1));
			console.log(JSON.stringify({ ...result, failed: result.failed.length }));
		}
	};
	await Promise.all(Array.from({ length: Math.max(1, width) }, lane));
}

let serialTurn: Promise<unknown> = Promise.resolve();
/**
 * HARNESS_STEP_SERIAL lists units that must never be in flight together: in implement mode a unit's
 * code is replaced in place, so a unit that renders another listed unit waits for it.
 */
function oneAtATime<T>(unit: string, job: () => Promise<T>): Promise<T> {
	if (!(process.env.HARNESS_STEP_SERIAL ?? '').split(',').includes(unit)) return job();
	const turn = serialTurn.then(job);
	serialTurn = turn.catch(() => undefined);
	return turn;
}

async function loadInputs(directory: string): Promise<Map<string, Loaded>> {
	const inputs = new Map<string, Loaded>();
	for (const name of await readdir(directory)) {
		if (!name.endsWith('.json')) continue;
		const file = join(directory, name);
		const input = JSON.parse(await readFile(file, 'utf8')) as TaskInput;
		inputs.set(input.module, { input, file });
	}
	return inputs;
}

async function buildUnit(loaded: Loaded | undefined, unit: string, out: string) {
	if (!loaded)
		throw new Error('No locked task input for ' + unit + ' (its contract was not published).');
	const { input } = loaded;
	const cwd = process.cwd();
	const started = Date.now();
	const generated = generatedContractTest(input.verificationFiles);
	const rule = (map as Record<string, Rule>)[input.verificationFiles[0]];
	if (!generated || !rule)
		throw new Error('No generated test or test-map rule for ' + input.module);
	if (process.env.HARNESS_STEP_FRESH !== '0' || !existsSync(generated)) {
		await mkdir(dirname(generated), { recursive: true });
		await writeFile(generated, '// ' + pendingContractCase + '\n');
	}
	const stop = new AbortController();
	const stepOptions: Parameters<typeof runStepTask>[0] = {
		task: {
			module: { id: input.module, files: [...new Set([...rule.sources, generated])] },
			verificationFiles: input.verificationFiles,
			instructions: input.instructions,
			wantedContract: input.wantedContract
		} as Parameters<typeof runStepTask>[0]['task'],
		cwd,
		out,
		signal: stop.signal,
		parallel: Number(process.env.HARNESS_STEP_PARALLEL ?? 3),
		attempts: Number(process.env.HARNESS_STEP_ATTEMPTS ?? 4),
		rowRepair: process.env.HARNESS_STEP_ROW_REPAIR !== '0'
	};
	// HARNESS_STEP_IMPLEMENT=1: the module's code is withheld and the model writes it from the contract.
	const implemented =
		process.env.HARNESS_STEP_IMPLEMENT === '1' ? await implementTask(stepOptions) : undefined;
	try {
		return await finishUnit(loaded, implemented?.result ?? (await runStepTask(stepOptions)), {
			started,
			out,
			generated,
			rule,
			implemented
		});
	} finally {
		implemented?.restore();
	}
}

async function finishUnit(
	loaded: Loaded,
	built: Awaited<ReturnType<typeof runStepTask>>,
	run: { started: number; out: string; generated: string; rule: Rule; implemented?: Implemented }
) {
	const { input } = loaded;
	const { started, out, generated, rule } = run;
	const cwd = process.cwd();
	const revised = await storeRevisions(loaded, built.outcomes);
	// A build against the existing code leaves its proven tests behind for a later implement run.
	if (!run.implemented)
		saveFrozen(out, input.module, {
			source: built.source,
			proven: built.outcomes.filter((outcome) => outcome.ok).map((outcome) => outcome.name)
		});
	const buildMs = Date.now() - started;
	const check = built.failed.length || built.assembly ? undefined : declaredCheck(input, out);
	const proof =
		check && check.exitCode !== 0
			? compileProof({ cwd, ...rule, test: generated, report: reportPath(out, input.module) })
			: undefined;
	return {
		unit: input.module,
		implementedBy: run.implemented
			? 'haiku, from the contract, existing code withheld'
			: 'existing code',
		implementRounds: run.implemented?.rounds,
		implementedFiles: run.implemented?.files,
		hiddenTests: run.implemented?.hidden,
		testsWrittenBy: run.implemented?.tests ?? 'haiku, reading the existing code',
		undecided: run.implemented?.undecided,
		judged: run.implemented?.judged,
		templates: run.implemented?.templates,
		proof: proof?.ok ? 'compile' : undefined,
		proofRefused: proof?.ok === false ? proof.reason : undefined,
		rows: built.outcomes.length,
		stepPassed: built.outcomes.length - built.failed.length,
		attempts: built.outcomes.map((outcome) => outcome.attempts),
		failed: built.failed.map(failedCheck),
		// The implementer's own score: only the checks a judge decided count.
		...(run.implemented ? checkScore(built.outcomes, built.assembly) : {}),
		revised,
		assembly: built.assembly,
		calls: built.calls,
		costUsd: Number(built.costUsd.toFixed(4)),
		buildSeconds: Math.round(buildMs / 100) / 10,
		nativePass: check?.exitCode === 0 || proof?.ok === true,
		// When the model implements, the contract checks decide: all passed, none left undecided.
		contractPass: !built.failed.length && !built.assembly && !run.implemented?.undecided,
		checkSeconds: check?.seconds,
		checkTail: check && check.exitCode !== 0 && !proof?.ok ? check.tail : undefined
	};
}

function declaredCheck(input: TaskInput, out: string) {
	const argv = (input.wantedContract.check ?? input.check)?.argv;
	if (!argv) throw new Error('The task input declares no check for ' + input.module);
	const started = Date.now();
	const child = Bun.spawnSync(argv, {
		env: {
			...process.env,
			HARNESS_COMPLETION_LCOV: join(out, 'coverage', input.module, 'lcov.info')
		},
		stdout: 'pipe',
		stderr: 'pipe'
	});
	const tail = (child.stdout.toString() + '\n' + child.stderr.toString()).slice(-2_500);
	return { exitCode: child.exitCode, seconds: Math.round((Date.now() - started) / 100) / 10, tail };
}

if (import.meta.main)
	void runStepBuildCommand().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Step build failed.');
		process.exitCode = 1;
	});
