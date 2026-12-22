import { expect, test } from 'vitest';
import { judgeFactoryStep } from '../src/commands/development-tooling/factory-command/factoryBuildRows';
import {
	gateReplay,
	uncheckedRequestSteps
} from '../src/commands/development-tooling/factory-command/FactoryBuildFactory.unvalued';
import type {
	FactoryJudgeRow,
	FactoryPlannedPart
} from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import listed from '../scripts/shared-checks/uncheckedRequestSteps.json' with { type: 'json' };

const merge = { action: 'git:push', input: { ref: 'main', remote: 'origin' } };
const note = { action: 'tracker:comment', input: { item: 'abc123', body: 'merged' } };

const row: FactoryJudgeRow = {
	id: 'land:call',
	lane: 'call',
	scenario: 'success',
	description: 'Pushes then notes.',
	checkMode: 'contract',
	input: {
		item: 'abc123',
		$actions: {
			'git:push': { reply: { ok: true, ref: 'main' } },
			'tracker:comment': { reply: { ok: true, item: 'abc123' } }
		}
	},
	expect: { output: { landed: true }, requests: [merge, note] }
};

const part = {
	stepId: 'land',
	unitKind: 'function',
	unitId: 'factory.step.land',
	name: 'Land',
	contract: {
		responsibility: 'Land.',
		inputs: ['item'],
		outputs: ['landed'],
		errors: ['REFUSED']
	},
	designRowsCovered: ['permission:git:push', 'permission:tracker:comment'],
	judgeRows: [row]
} as unknown as FactoryPlannedPart;

const step = (body: string) =>
	`export async function executeLand(input, deps) {
	const push = (ref) => deps.git('push', { ref, remote: 'origin' });
	const note = () => deps.tracker('comment', { item: input.item, body: 'merged' });
	${body}
	return { landed: true };
}`;

const judge = async (body: string, judged: FactoryJudgeRow = row) =>
	(await judgeFactoryStep({ ...part, judgeRows: [judged] }, step(body))).verdicts[0];

test('only exactly the stated calls, in order, with their payloads, pass', async () => {
	expect(await judge("await push('main'); await note();")).toMatchObject({ passed: true });
	for (const wrong of [
		"await push('dev'); await note();",
		"await push('main'); await push('main'); await note();",
		"await push('main');",
		"await note(); await push('main');",
		"await push('main'); await note(); await deps.git('commit', { paths: [] });"
	])
		expect(await judge(wrong), wrong).toMatchObject({ passed: false });
});

test('a refused row compares the calls made before the error', async () => {
	const refused = { ...row, expect: { error: 'REFUSED', requests: [merge] } };
	const fail = "throw Object.assign(new Error('no'), { code: 'REFUSED' });";
	expect(await judge(`await push('main'); ${fail}`, refused)).toMatchObject({ passed: true });
	for (const wrong of [
		fail,
		`await push('dev'); ${fail}`,
		`await push('main'); await note(); ${fail}`
	])
		expect(await judge(wrong, refused), wrong).toMatchObject({ passed: false });
});

test('calls a row does not state are flagged, never a full pass', async () => {
	const unstated = { ...row, expect: { output: { landed: true } } };
	const verdict = await judge("await push('dev');", unstated);
	expect(verdict).toMatchObject({ passed: true, requestsUnchecked: true });
	expect(await judge('', unstated)).not.toHaveProperty('requestsUnchecked');
});

test('only a listed step lands unchecked, and it leaves the list once checked', () => {
	const unread = new Set(['Land/push']);
	const gate = (stepId: string, status: string, requestsUnchecked: boolean) =>
		gateReplay('Land', [{ stepId, status, requestsUnchecked }], new Set(), unread);
	expect(gate('push', 'requests-not-checked', true)).toMatchObject({ blocking: [], notChecked: 1 });
	expect(gate('other', 'requests-not-checked', true).blocking).toEqual([
		'other requests-not-checked'
	]);
	expect(gate('push', 'failed', true).blocking).toEqual(['push failed']);
	expect(gate('push', 'passed', false).blocking).toHaveLength(1);
});

test('the list of steps with unchecked requests only shrinks', () => {
	// The number when the judge began to compare requests. Lower it, never raise it.
	expect(listed.length).toBeLessThanOrEqual(60);
	expect(listed).toEqual([...uncheckedRequestSteps].sort());
});
