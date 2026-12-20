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
	const { checks } = partialRelease(plan, parts);
	return planReleaseShards(checks, parts).flatMap(({ name, steps }) =>
		steps.flatMap((step) => (step.reported ? [`${name} ${step.check.command.join(' ')}`] : []))
	);
}

test('two computers sharing a release together run every check, and repeat only builds', () => {
	const mine = ['package', 'static-unit'];
	const theirs = names.filter((name) => !mine.includes(name));
	const both = [...reported(mine), ...reported(theirs)].map((line) => line.replace(/^\S+ /, ''));
	const whole = reported().map((line) => line.replace(/^\S+ /, ''));
	expect(new Set(both)).toEqual(new Set(whole));
	const repeated = both.filter((line, index) => both.indexOf(line) !== index);
	expect(repeated.every((line) => /^bun build(:kernel)?$/.test(line))).toBe(true);
});

test('a part runs only its own shards and is marked as partial', () => {
	const part = partialRelease(plan, ['static-unit']);
	expect(part.parts).toEqual(['static-unit']);
	expect(planReleaseShards(part.checks, part.parts).map(({ name }) => name)).toEqual([
		'static-unit'
	]);
	expect(part.checks.map(({ id }) => id)).not.toContain('test:e2e');
	expect(partialRelease(plan, undefined)).toBe(plan);
});

test('part names are checked before a request is queued', () => {
	expect(releasePartNames(undefined)).toBeUndefined();
	expect(releasePartNames('static-unit,package,package', true)).toEqual(['package', 'static-unit']);
	expect(() => releasePartNames('static-unit')).toThrow('--release');
	expect(() => releasePartNames('statc', true)).toThrow('Unknown: statc');
	expect(() => releasePartNames('', true)).toThrow('Unknown');
});
