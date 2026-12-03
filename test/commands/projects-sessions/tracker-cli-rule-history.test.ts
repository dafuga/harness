import { expect, test } from 'vitest';
import { compatibilityFixture, fixtureTime } from '../../support/trackerCliCompatibilityFixture';
import { measureWorkload } from '../../support/measureWorkload';

test('adds a versioned session rule to the incident and lists it without a restart', () =>
	measureWorkload('command.projects-sessions-tracker', 'append-session-rule-cli', async () => {
		const { run, runtime } = await compatibilityFixture();
		const text = 'Keep the fixture report in its assigned directory.';
		const add = () =>
			run('rule', 'add', text, '--from', 'taskfi', '--skill', 'computer-hygiene', '--json');
		expect(JSON.parse((await run('rule', 'list', '--json')).out)).not.toEqual(
			expect.arrayContaining([expect.objectContaining({ text })])
		);
		const added = await add();
		expect(added).toMatchObject({ code: 0, err: '' });
		const rule = JSON.parse(added.out);
		expect(rule).toMatchObject({
			text,
			skill: 'computer-hygiene',
			incident: 'taskfixture',
			at: fixtureTime
		});
		expect(JSON.parse((await add()).out)).toEqual(rule);
		expect(JSON.parse((await run('rule', 'list', '--json')).out)).toContainEqual(rule);
		expect(JSON.parse((await run('show', 'taskfi', '--json')).out).notes_log).toEqual([
			expect.objectContaining({ text: expect.stringContaining(text) })
		]);
		const invalid = await run(
			'rule',
			'add',
			'A rule.',
			'--from',
			'taskfi',
			'--skill',
			'../elsewhere'
		);
		expect(invalid.code).toBe(1);
		const missing = await run(
			'rule',
			'add',
			'Another rule.',
			'--from',
			'absent',
			'--skill',
			'computer-hygiene'
		);
		expect(missing.code).toBe(1);
		expect(
			runtime.store
				.opsSince(0, 100)
				.filter(({ fields }) => Object.hasOwn(fields, 'session_rule_v1'))
		).toHaveLength(1);
	}));

test('history prints one line for each occurrence unless JSON is asked for', async () => {
	const { run, route } = await compatibilityFixture();
	const rows = [
		{
			occurrence: '2026-11-21T09:00:00.000Z',
			status: 'ok',
			fired_at: null,
			result_at: '2026-11-21T09:05:00.000Z',
			by: 'fixture-bot',
			note: 'checked'
		},
		{
			occurrence: '2026-11-20T09:00:00.000Z',
			status: 'missed',
			fired_at: null,
			result_at: null,
			by: null,
			note: null
		}
	];
	route.mockResolvedValueOnce(Response.json(rows));
	expect((await run('history', 'taskfi')).out).toBe(
		'2026-11-21T09:00:00.000Z  ok  (2026-11-21T09:05:00.000Z by fixture-bot)  checked\n' +
			'2026-11-20T09:00:00.000Z  missed'
	);
	route.mockResolvedValueOnce(Response.json([]));
	expect((await run('history', 'taskfi')).out).toBe('(no occurrences yet)');
	route.mockResolvedValueOnce(Response.json(rows));
	expect(JSON.parse((await run('history', 'taskfi', '--json')).out)).toEqual(rows);
});
