import { expect, test } from 'vitest';
import { planCheck } from '../scripts/run-checks';
import {
	partialRelease,
	planReleaseShards,
	releasePartNames
} from '../scripts/shared-checks/checkReleasePlan';
import type { CheckPlan } from '../scripts/shared-checks/sharedCheck.types';

const matrix = planCheck([]);
const plan: CheckPlan = {
	mode: 'release',
	checks: ['test-factory:Tasks:mock', ...matrix.steps].map((id) => ({ id, command: ['bun', id] }))
};
const names = planReleaseShards(plan.checks).map(({ name }) => name);

function reported(parts?: string[]): string[] {
	const { checks } = partialRelease(plan, { parts });
	return planReleaseShards(checks, parts).flatMap(({ name, steps }) =>
		steps.flatMap((step) => (step.reported ? [`${name} ${step.check.command.join(' ')}`] : []))
	);
}

test('two computers sharing a release together run every check, and repeat only builds', () => {
	const mine = ['static', 'unit-1', 'unit-2'];
	const theirs = names.filter((name) => !mine.includes(name));
	const both = [...reported(mine), ...reported(theirs)].map((line) => line.replace(/^\S+ /, ''));
	const whole = reported().map((line) => line.replace(/^\S+ /, ''));
	expect(new Set(both)).toEqual(new Set(whole));
	const repeated = both.filter((line, index) => both.indexOf(line) !== index);
	expect(repeated.every((line) => /^bun build(:kernel)?$/.test(line))).toBe(true);
});

test('a part runs only its own shards and is marked as partial', () => {
	const part = partialRelease(plan, { parts: ['static'] });
	expect(part.parts).toEqual(['static']);
	expect(planReleaseShards(part.checks, part.parts).map(({ name }) => name)).toEqual(['static']);
	expect(part.checks.map(({ id }) => id)).not.toContain('test:e2e');
	expect(partialRelease(plan, {})).toBe(plan);
});

test('part names are checked before a request is queued', () => {
	expect(releasePartNames(undefined)).toBeUndefined();
	expect(releasePartNames('static,package,package', true)).toEqual(['package', 'static']);
	expect(() => releasePartNames('static')).toThrow('--release');
	expect(() => releasePartNames('statc', true)).toThrow('Unknown: statc');
	expect(() => releasePartNames('', true)).toThrow('Unknown');
});
