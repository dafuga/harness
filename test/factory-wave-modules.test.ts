import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { planWaves } from '@dafuga01/factory-runtime/modules/planWaves';
import { computeDependencyWaves } from '../src/commands/development-tooling/factory-command/factoryBuildJudge';
import type { FactoryPlannedPart } from '../src/commands/development-tooling/factory-command/factoryPlan.types';

const folder = 'output/build-plans/factories/';
const plans = readdirSync(folder).filter((name) => existsSync(`${folder}${name}/plan.json`));
const plan = planWaves({ maxItems: 100, outside: 'done' });

it('orders every saved factory plan exactly as the builder does today', () => {
	expect(plans.length).toBeGreaterThan(5);
	for (const name of plans) {
		const file = readFileSync(`${folder}${name}/plan.json`, 'utf8');
		const { parts } = JSON.parse(file) as { parts: FactoryPlannedPart[] };
		const today = computeDependencyWaves(parts).map((wave) => wave.map((part) => part.stepId));
		const items = parts.map((part) => ({ id: part.stepId, dependsOn: part.dependsOn }));
		expect(plan(items), name).toEqual({ ok: true, waves: today, takenAsDone: [] });
	}
});
