// @harness-uid u_sbz3zzk4fx
import { rootUnitTimeoutMs } from './shared-checks/checkTimeouts';
import { readFileSync } from 'node:fs';
import type { CheckPlan, SharedCheck } from './shared-checks/sharedCheck.types';
export const unitTestCommand = [
	'bun',
	'x',
	'--no-install',
	'vitest',
	'run',
	'--exclude',
	'test/**/*.e2e.test.ts'
];

import type { CheckPart } from './run-checks.types';

/** The release check order. The shared service runs these steps one at a time. */
export const checkSteps = [
	'check:verification-forwards',
	'check:debt-ratchets',
	'check:e2e-list',
	'check:doc-links',
	'check:feature-status',
	'format:check',
	'typecheck',
	'lint',
	'check:kernel',
	'build:kernel',
	'test:unit',
	'test:e2e',
	'build',
	'test:package',
	'audit:root',
	'units:check',
	'check:reports-source',
	'check:planning',
	'check:desktop',
	'check:collaboration',
	'check:hub',
	'check:remote',
	'check:relay',
	'check:factory-runtime',
	'check:e2e-gate',
	'check:game'
];

/** Print elapsed time for each step and stop immediately at the first failure. */
export async function runSteps(
	steps: readonly string[],
	run: (name: string) => Promise<number>,
	report: (line: string) => void = console.log
): Promise<number> {
	for (const [index, name] of steps.entries()) {
		report(`[check ${index + 1}/${steps.length}] ${name}`);
		const started = performance.now();
		let code: number;
		try {
			code = await run(name);
		} catch {
			code = 1;
		}
		report(
			`[check] ${name}: ${code === 0 ? 'passed' : `failed (${code})`} in ${(performance.now() - started).toFixed(1)} ms`
		);
		if (code !== 0) return code;
	}
	return 0;
}

/**
 * CI runs each part on its own runner (the matrix in harness-verify.yml). A part starts from a
 * clean checkout, so it repeats the builds it reads. Every step above must be in a part.
 */
export const checkParts: Record<string, CheckPart> = {
	'static-unit': { steps: checkSteps.slice(0, checkSteps.indexOf('test:unit') + 1) },
	'e2e-1': { steps: ['build:kernel', 'test:e2e'], vitestShard: '1/2' },
	'e2e-2': { steps: ['build:kernel', 'test:e2e'], vitestShard: '2/2' },
	package: { steps: ['build:kernel', 'build', 'test:package'] },
	desktop: { steps: ['build:kernel', 'build', 'check:desktop'] },
	apps: {
		steps: [
			'build:kernel',
			'build',
			'audit:root',
			'units:check',
			'check:reports-source',
			'check:planning',
			'check:collaboration',
			'check:hub',
			'check:remote',
			'check:relay',
			'check:factory-runtime',
			'check:e2e-gate',
			'check:game'
		]
	}
};

const aliases: Record<string, string[]> = {
	'audit:root': ['src/cli/index.ts', 'audit', '.'],
	'units:check': ['src/cli/index.ts', 'units', 'check'],
	'check:reports-source': ['run', '--cwd', 'packages/reports', 'check']
};

/** Choose the whole check or one CI part. Other arguments are forwarded to check:game. */
export function planCheck(args: readonly string[]) {
	const selected = args[0] === '--part';
	const name = selected ? (args[1] ?? '') : '';
	if (selected && !Object.hasOwn(checkParts, name))
		throw new Error(`Unknown check part "${name}". Parts: ${Object.keys(checkParts).join(', ')}.`);
	const part: CheckPart = selected ? checkParts[name] : { steps: checkSteps };
	const forwarded = args.slice(selected ? 2 : 0);
	return {
		steps: part.steps,
		command(step: string): string[] {
			const command = [...(aliases[step] ?? ['run', step])];
			if (step === 'check:game') command.push(...forwarded);
			if (step === 'test:e2e' && part.vitestShard) command.push(`--shard=${part.vitestShard}`);
			return command;
		}
	};
}

if (import.meta.main) {
	if (process.env.GITHUB_ACTIONS !== 'true' || process.argv[2] !== '--part') {
		console.error('Submit the combined release with bun run check --release.');
		process.exit(1);
	}
	const plan = planCheck(process.argv.slice(2));
	process.exitCode = await runSteps(plan.steps, async (name) => {
		return await Bun.spawn(['bun', ...plan.command(name)], {
			stdin: 'inherit',
			stdout: 'inherit',
			stderr: 'inherit'
		}).exited;
	});
}

// The installed runner defines the trusted commands, never the candidate's shell templates.
const macSpotChecks = new Set(
	[
		'project-overview-electron',
		'native-desktop',
		'mac-tracker-inbox',
		'mac-tracker-realtime',
		'project-overview-publisher'
	].map((name) => 'packages/desktop/tests/e2e/' + name + '.spec.ts')
);

export function isMacSpot({ id, cwd, command }: SharedCheck) {
	return (
		macSpotChecks.has(id) ||
		(cwd === 'packages/desktop' &&
			command.some((arg) => arg.split(' ').some((word) => macSpotChecks.has(cwd + '/' + word))))
	);
}

// Scenario IDs are not filenames. Only accept the installed scenario's exact runner and target.
export function linuxScenario({ id, cwd, command, timeoutMs, browser }: SharedCheck) {
	const [scenario, name, ...rest] = id.split(':');
	if (!name || rest.length || !/^[a-zA-Z0-9_-]+(?:[.][a-zA-Z0-9_-]+)*$/.test(scenario))
		return false;
	try {
		const path = new URL('../specification/scenarios/' + scenario + '.json', import.meta.url);
		const installed = JSON.parse(readFileSync(path, 'utf8'));
		if (installed.id !== scenario) return false;
		const test = installed.tests.find((step: { id: string }) => step.id === name);
		if (!test || (test.cwd ?? '.') !== cwd || (test.timeoutMs ?? 600000) !== timeoutMs)
			return false;
		const expected = scenarioCommand(test.runner, test.target);
		if (
			!expected ||
			Boolean(browser) !==
				(test.kind === 'e2e' || test.fullOnly === true || expected.includes('playwright'))
		)
			return false;
		return JSON.stringify(command) === JSON.stringify(['/bin/sh', '-c', expected]);
	} catch {
		return false;
	}
}

function scenarioCommand(runner: string, target: string) {
	if (
		runner === 'command' &&
		[
			'bun run check:kernel',
			'bun run src/index.ts kernel bench --boundary',
			'bun packages/reports/tests/e2e/record-video-pilot.ts platform-search-video-pilot --focused-platform-check',
			'bun packages/reports/tests/e2e/record-video-pilot.ts platform-interaction-video-pilot --focused-platform-check'
		].includes(target)
	)
		return target;
	if (runner === 'vitest') return 'bun x vitest run ' + target;
	if (runner === 'playwright') return 'bun x playwright test ' + target;
	if (
		runner === 'command' &&
		/^(?:bun (?:x |(?:[.][.]\/){0,2}test\/verification-output\.ts )(?:vitest|playwright) |node |ENTITY_PREVIEW_HOME=output\/entity-preview bun x playwright )/.test(
			target
		)
	)
		return target;
}

// Only the installed release matrix may select aggregate commands.
export function releaseSelection(plan: CheckPlan) {
	const release = planCheck([]);
	if (plan.setup?.length || plan.checks.length !== release.steps.length) return;
	const valid = plan.checks.every(({ id, command, cwd, timeoutMs }, index) => {
		const expected = id === 'test:unit' ? unitTestCommand : ['bun', ...release.command(id)];
		return (
			id === release.steps[index] &&
			cwd === undefined &&
			(timeoutMs === 3600000 || (id === 'test:unit' && timeoutMs === rootUnitTimeoutMs)) &&
			JSON.stringify(command) === JSON.stringify(expected)
		);
	});
	if (!valid) return;
	if (plan.checks.find((c) => c.id === 'test:unit')?.timeoutMs !== rootUnitTimeoutMs) return plan;
	// Static checks before the kernel build and root unit tests can run on the Mac.
	const local = new Set(release.steps.slice(0, release.steps.indexOf('build:kernel')));
	local.delete('check:e2e-list');
	local.add('test:unit');
	if (plan.checks.some((step) => local.has(step.id) && (step.browser || step.e2eContainer))) return;
	return { ...plan, checks: plan.checks.filter((step) => !local.has(step.id)) };
}
