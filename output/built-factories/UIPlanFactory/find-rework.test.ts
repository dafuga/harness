import { expect, test } from 'vitest';
import { formatNativeTrackerInspection } from '../../../src/commands/projects-sessions/tracker-command/formatNativeTrackerInspection';
import { executeFindRework } from './steps/find-rework/find-rework';
import samples from './steps/find-rework/samples.json';

const item = 'abc123';
const at = '2026-12-11T12:00:00.000Z';
const node = 'test-host';
const instruction = 'Identify the requesting agent.\n  Keep the service and task together;\n';
const correction = instruction.padEnd(732, 'x') + ';';

function detail(texts: string[]) {
	return {
		id: item + 'defg',
		title: 'Review plan: Example',
		kind: 'task',
		status: 'open',
		notes: 'Original brief mentions Rework feedback: do not copy this.',
		notes_log: texts.map((text, index) => ({
			at: new Date(Date.parse(at) + index * 1000).toISOString(),
			node,
			text
		})),
		created_at: at,
		created_by: node,
		updated_at: at
	};
}

function show(texts: string[], withRun = false) {
	const record = detail(texts);
	const run = {
		id: 42,
		node,
		item_id: record.id,
		model: 'test',
		cli: 'test',
		rung: 'test',
		state: 'finished' as const,
		queued_at: null,
		failure_reason: 'Unrelated run'
	};
	return formatNativeTrackerInspection('show', { ...record, runs: withRun ? [run] : [] })!;
}

async function read(content: unknown) {
	return executeFindRework(
		{ 'validated target name': 'Example', item },
		{
			'tracker.read-review': async (action, request) => {
				expect([action, request]).toEqual(['read-review', { item }]);
				return { content };
			}
		}
	);
}

const output = (feedback: string, latest = item) => ({
	'latest plan review item': latest,
	'rework feedback': feedback
});

test('native show selects only the latest explicit note from a paged transcript', async () => {
	const text = show(
		[
			'older context'.repeat(1024),
			'Rework feedback: obsolete',
			'Rework feedback: ' + correction,
			'Unrelated approval or status',
			'Reminder: Rework feedback: quoted only',
			'Status update\nRework feedback: quoted line'
		],
		true
	);
	expect(text).toContain('  notes: showing ');
	expect(text).toContain('  run #42 ');
	const result = await read(text);
	expect(result['rework feedback'], 'only the latest coordinator note').toBe(correction);
	expect(result).toEqual(output(correction));
});

test.each([
	['the creation footer', show(['Rework feedback: ' + correction])],
	['a run', show(['Rework feedback: ' + correction], true)],
	[
		'the launch details',
		formatNativeTrackerInspection('show', {
			...detail(['Rework feedback: ' + correction]),
			project: 'example',
			schedule_status: 'private'
		})
	],
	[
		'a callback and recurrence',
		formatNativeTrackerInspection('show', {
			...detail(['Rework feedback: ' + correction]),
			callback: { target: 'private', node },
			every: 'day'
		})
	],
	[
		'CRLF and a later note',
		show(['rework FEEDBACK:\n' + correction, 'later']).replaceAll('\n', '\r\n')
	]
])('native multiline feedback ends before %s', async (_label, text) => {
	expect(await read(text)).toEqual(output(correction));
});

test.each([
	['no notes', show([])],
	['unrelated approval', show(['Approved. Latest plan review item: approved', 'ordinary note'])],
	['empty correction', show(['Rework feedback: obsolete', 'Rework feedback: '])],
	[
		'truncated correction',
		show(['Rework feedback: obsolete', 'Rework feedback: ' + 'x'.repeat(13000)])
	]
])('native show with %s forwards no transcript or approval', async (_label, text) => {
	expect(await read(text)).toEqual(output(''));
});

test('native JSON envelopes keep unrelated notes and decisions out of both outputs', async () => {
	const data = detail(['Rework feedback: obsolete', 'Rework feedback: ' + correction, 'Approved']);
	for (const content of [data, JSON.stringify(data)]) {
		expect(await read(content)).toEqual(output(correction));
	}
	expect(await read(detail(['private']))).toEqual(output(''));
});

test('dedicated plain and structured reviews remain supported', async () => {
	expect(await read('Keep the original plain review.')).toEqual(
		output('Keep the original plain review.')
	);
	const review = { latestPlanReviewItem: 'review-2', reworkFeedback: 'Use the new label.' };
	for (const content of [review, JSON.stringify(review), [review]]) {
		expect(await read(content)).toEqual(output('Use the new label.', 'review-2'));
	}
});

test('all recorded find-rework samples keep their review source, feedback and read failure', async () => {
	for (const sample of Object.values(samples)) {
		const action = sample.$actions['tracker.read-review:read-review'];
		const result = executeFindRework(sample, {
			'tracker.read-review': async (_action, request) => {
				expect(request.item).toBe('review-002');
				return 'reply' in action ? action.reply : action;
			}
		});
		if ('error' in action) await expect(result).rejects.toMatchObject({ code: 'CAPTURE_FAILED' });
		else
			expect(await result).toEqual(
				output(
					'Please revise the onboarding plan to clarify empty-state handling and add acceptance criteria for the signup flow.',
					'review-002'
				)
			);
	}
});
