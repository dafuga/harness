import { expect, test } from 'vitest';
import { formatNativeTrackerInspection } from '../../../src/commands/projects-sessions/tracker-command/formatNativeTrackerInspection';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';

test('flag and answer carry multiple-choice options', () => {
	const flagged = nativeTrackerArgs([
		'flag',
		'abc123',
		'Deploy now?',
		'--option',
		'Deploy=Ship to production',
		'--option',
		'Hold=Wait a day',
		'--recommend',
		'2',
		'--confirm',
		'deploy',
		'--command',
		"  printf '%s\\n' 'release candidate'  ",
		'--on',
		'primary-mac'
	]).request;
	expect(flagged).toEqual({
		method: 'POST',
		path: '/items/abc123/flag',
		body: {
			question: 'Deploy now?',
			force: undefined,
			options: [
				{ label: 'Deploy', effect: 'Ship to production' },
				{ label: 'Hold', effect: 'Wait a day', recommended: true }
			],
			confirm: 'deploy',
			ask_command: "  printf '%s\\n' 'release candidate'  ",
			ask_host: 'primary-mac'
		}
	});
	expect(() => nativeTrackerArgs(['flag', 'abc123', 'Q?', '--option', 'Only'])).toThrow('2 to 4');
	expect(() => nativeTrackerArgs(['flag', 'abc123', 'Q?', '--recommend', '1'])).toThrow(
		'needs --option'
	);
	expect(() => nativeTrackerArgs(['flag', 'abc123', 'Q?', '--on', 'primary-mac'])).toThrow(
		'--on requires --command'
	);
	expect(
		nativeTrackerArgs(['answer', 'abc123', '--option', '2', '--confirmed', '--by', 'Daniel'])
			.request.body
	).toMatchObject({ option: '2', confirmed: true, by: 'Daniel' });
});

test('show points a session to the private Chief of Staff answer', () => {
	const item = { id: 'abc123def4', title: 'Fixture', status: 'in_progress', chief_answered: true };
	expect(formatNativeTrackerInspection('show', item as never)).toContain(
		'Chief of Staff answered; read it with: tracker review abc123'
	);
	expect(
		formatNativeTrackerInspection('show', { ...item, chief_answered: false } as never)
	).not.toContain('tracker review');
});

test('reject sends its words as the reason and works without one', () => {
	expect(nativeTrackerArgs(['reject', 'abc123', 'wrong', 'approach']).request).toEqual({
		method: 'POST',
		path: '/items/abc123/reject',
		body: { reason: 'wrong approach' }
	});
	expect(nativeTrackerArgs(['reject', 'abc123']).request.body).toEqual({ reason: '' });
});

test('release carries reviewed choices and review reads one item or the queue', () => {
	const release = nativeTrackerArgs([
		'release',
		'abc123',
		'Which fixture should we use?',
		'--option',
		'First=Use the current fixture',
		'--option',
		'Second=Create a fixture',
		'--recommend',
		'1',
		'--command',
		'git status --short',
		'--by',
		'Chief of Staff'
	]);
	expect(release.values.by).toBe('Chief of Staff');
	expect(release.request).toMatchObject({
		method: 'POST',
		path: '/items/abc123/release',
		body: {
			options: [{ label: 'First', recommended: true }, { label: 'Second' }],
			ask_command: 'git status --short'
		}
	});
	expect(nativeTrackerArgs(['review']).request).toEqual({ method: 'GET', path: '/review' });
	expect(nativeTrackerArgs(['review', 'abc123']).request.path).toBe('/review/abc123');
});
