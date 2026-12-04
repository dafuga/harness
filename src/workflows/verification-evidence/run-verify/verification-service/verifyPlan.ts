// @harness-uid u_sp2yvnpnml
import type { PlanInput, PlannedCheck } from '../../../../utils/verification-evidence/verifyPlan';
import { posix } from 'node:path';
import { defaultVerifyConfig } from '../../../../core/verification-evidence/verifyTypes';
import { classifyPath } from '../../../../utils/accounts-access/classify-path/classifyPath';

type CheckDefaults = {
	command: (runner: PlannedCheck['runner'], target: string) => string;
	timeoutMs: number;
};

/** Every check a verification runs: selected test files, then the checks of each scenario. */
export function verifyPlan(input: PlanInput): PlannedCheck[] {
	const timeoutMs = input.testTimeoutMs ?? input.config.timeouts.test;
	const command = (runner: PlannedCheck['runner'], target: string) =>
		runnerCommand(input.config, runner, target);
	const scenarioChecks = input.scenarios.flatMap(({ id, tests }) =>
		tests.map((test) => scenarioCheck(id, test, input, { command, timeoutMs }))
	);
	const covered = new Set(scenarioChecks.map((check) => posix.join(check.cwd, check.target)));
	if (input.focused)
		for (const { tests } of input.scenarios)
			for (const { focusedTarget } of tests) if (focusedTarget) covered.add(focusedTarget);
	const fileChecks = input.selectedTests
		.filter((path) => !covered.has(path))
		.sort()
		.map((path) => fileCheck(path, input, { command, timeoutMs }));
	const byTarget = (left: PlannedCheck, right: PlannedCheck) =>
		left.target < right.target ? -1 : 1;
	return [...fileChecks, ...scenarioChecks.sort(byTarget)];
}

function scenarioCheck(
	scenario: string,
	test: PlanInput['scenarios'][number]['tests'][number],
	input: PlanInput,
	defaults: CheckDefaults
): PlannedCheck {
	const identity = { id: `${scenario}:${test.id}`, scenario, name: test.id };
	if (input.focused && test.focusedTarget)
		return { ...fileCheck(test.focusedTarget, input, defaults), ...identity };
	return {
		...identity,
		kind: test.kind,
		runner: test.runner,
		...(test.fullOnly ? { fullOnly: true } : {}),
		target: test.target,
		cwd: test.cwd ?? '.',
		command: defaults.command(test.runner, test.target),
		timeoutMs: test.timeoutMs ?? defaults.timeoutMs,
		...(test.memoryMiB ? { memoryMiB: test.memoryMiB } : {})
	};
}

function runnerCommand(
	config: PlanInput['config'],
	runner: PlannedCheck['runner'],
	target: string
) {
	if (runner === 'command') return target;
	const template = config.runners[runner] ?? defaultVerifyConfig.runners[runner];
	return template.replace('{target}', runner === 'godot' ? godotTarget(target) : target);
}

function godotTarget(target: string): string {
	const flag = target.endsWith('.tscn') ? '--scene' : '--script';
	return `${flag} '${target.replaceAll("'", "'\\''")}'`;
}

/** The check of one selected test file: its own declared command, or the runner its name implies. */
function fileCheck(path: string, input: PlanInput, defaults: CheckDefaults): PlannedCheck {
	const placed = classifyPath(path, input.unitsConfig);
	const runner = /\.spec\.[cm]?[jt]sx?$/.test(path) ? 'playwright' : 'vitest';
	// A file may declare its own command, such as another configuration of its runner.
	const own = input.config.checks.find((check) => check.path === path);
	return {
		id: path,
		name: path,
		kind: /\.e2e\.|tests\/e2e\//.test(path) ? 'e2e' : 'unit',
		runner,
		...(own?.fullOnly ? { fullOnly: true } : {}),
		target: path,
		cwd: placed.workspaceRoot,
		command: own
			? own.command.replace('{target}', placed.relative)
			: defaults.command(runner, placed.relative),
		timeoutMs: own?.timeoutMs ?? defaults.timeoutMs
	};
}

/** Ordinary project scripts that hide a renderer declare fullOnly at their command boundary. */
export function deferredInLite(check: { command: string; fullOnly?: true }): boolean {
	return (
		check.fullOnly === true ||
		/(?:^|[\s/])(?:playwright|cypress|puppeteer|chromium|chrome(?:-headless-shell)?|lightpanda)(?=\s|$)/.test(
			check.command
		)
	);
}

export function deferredLiteCheck(check: PlannedCheck): boolean {
	return check.kind === 'e2e' || check.runner === 'playwright' || deferredInLite(check);
}
