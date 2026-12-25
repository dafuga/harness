import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
	missingValues,
	readJudgeCases
} from '../src/commands/development-tooling/factory-command/FactoryBuildFactory.values';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import {
	gateReplay,
	unvaluedSteps
} from '../src/commands/development-tooling/factory-command/FactoryBuildFactory.unvalued';
import listed from '../scripts/shared-checks/unvaluedSteps.json' with { type: 'json' };

const root = fileURLToPath(new URL('..', import.meta.url));
const file = 'scripts/shared-checks/unvaluedSteps.json';
/** The number of built steps without values when the list was made. Lower it, never raise it. */
const ceiling = 360;
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });

test('the list of steps without expected values only shrinks', () => {
	expect(listed.length).toBeLessThanOrEqual(ceiling);
	expect(listed).toEqual([...unvaluedSteps].sort());
	const added = git('log', '--diff-filter=A', '--format=%H', '--', file).trim().split('\n').pop();
	if (!added) return;
	const first = new Set(JSON.parse(git('show', `${added}:${file}`)) as string[]);
	expect(listed.filter((entry) => !first.has(entry))).toEqual([]);
});

test('each listed step is built and still lacks values', () => {
	const stale = listed.filter((entry) => {
		const [factory, stepId] = entry.split('/');
		const outDir = join(root, 'output/built-factories', factory);
		if (!existsSync(join(outDir, 'steps', stepId, `${stepId}.ts`))) return true;
		const plan = join(root, 'output/build-plans/factories', factory, 'plan.json');
		const { parts } = JSON.parse(readFileSync(plan, 'utf8')) as { parts: FactoryPlannedPart[] };
		const part = parts.find((item) => item.stepId === stepId);
		return !part || !missingValues(part, readJudgeCases(outDir, stepId));
	});
	expect(stale).toEqual([]);
});

test('only a listed step may land without values, and a wrong value never does', () => {
	const allowed = new Set(['Notes/read']);
	const gate = (stepId: string, status: string) =>
		gateReplay('Notes', [{ stepId, status }], allowed);
	expect(gate('read', 'no-expected-values')).toEqual({ blocking: [], unvalued: 1, notChecked: 0 });
	expect(gate('read', 'failed').blocking).toEqual(['read failed']);
	expect(gate('write', 'no-expected-values').blocking).toEqual(['write no-expected-values']);
	expect(gate('write', 'passed')).toEqual({ blocking: [], unvalued: 0, notChecked: 0 });
});
