// @harness-uid u_h2cj5iwl23
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { generatedContractTest, pendingContractCase } from './contractAssertionCases';
import { storeRevisions, unbuilt } from './stepRevisions';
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
			const result = await buildUnit(inputs.get(unit), unit, out).catch((error: unknown) =>
				unbuilt(unit, error instanceof Error ? error.message : 'unknown failure')
			);
			await writeFile(join(out, unit + '.result.json'), JSON.stringify(result, null, 1));
			console.log(JSON.stringify({ ...result, failed: result.failed.length }));
		}
	};
	await Promise.all(Array.from({ length: Math.max(1, width) }, lane));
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
	const built = await runStepTask({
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
	});
	const revised = await storeRevisions(loaded, built.outcomes);
	const buildMs = Date.now() - started;
	const check = built.failed.length || built.assembly ? undefined : declaredCheck(input, out);
	const proof =
		check && check.exitCode !== 0
			? compileProof({ cwd, ...rule, test: generated, report: reportPath(out, input.module) })
			: undefined;
	return {
		unit: input.module,
		proof: proof?.ok ? 'compile' : undefined,
		proofRefused: proof?.ok === false ? proof.reason : undefined,
		rows: built.outcomes.length,
		stepPassed: built.outcomes.length - built.failed.length,
		attempts: built.outcomes.map((outcome) => outcome.attempts),
		failed: built.failed.map(({ name, diagnostic, body }) => ({ name, diagnostic, body })),
		revised,
		assembly: built.assembly,
		calls: built.calls,
		costUsd: Number(built.costUsd.toFixed(4)),
		buildSeconds: Math.round(buildMs / 100) / 10,
		nativePass: check?.exitCode === 0 || proof?.ok === true,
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
