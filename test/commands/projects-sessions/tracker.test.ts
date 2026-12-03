import { expect, afterEach, beforeEach, onTestFinished, test, vi } from 'vitest';
import { rmSync } from 'node:fs';
import { verifyArtifactCommand } from '../../support/trackerPlanningAssertions';
import { createTempDirectory } from '../../support/temporary';
import { measureWorkload } from '../../support/measureWorkload';
import { TrackerCommand } from '../../../src/commands/projects-sessions/TrackerCommand';
import { formatNativeTrackerRunRead } from '../../../src/commands/projects-sessions/tracker-command/formatNativeTrackerItem';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import {
	compatibilityFixture,
	fixtureTime,
	fixtureItem,
	verifyNativeLaunchReceipts,
	verifyTrackerReminderScheduling,
	verifyTrackerContextLimit
} from '../../support/trackerCliCompatibilityFixture';

beforeEach(async () => {
	const configHome = await createTempDirectory('tracker-cli-config-');
	onTestFinished(() => rmSync(configHome, { recursive: true, force: true }));
	vi.stubEnv('HARNESS_TRACKER_CONFIG', undefined);
	vi.stubEnv('XDG_CONFIG_HOME', configHome);
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

test('Tracker reports a missing retained client', () => {
	vi.stubEnv('HARNESS_TRACKER_FORWARD_PARENT', '');
	vi.stubEnv('HARNESS_TRACKER_LEGACY_BIN', '/dev/null/tracker');
	const error = vi.spyOn(console, 'error').mockImplementation(() => {});
	expect(new TrackerCommand().run(['status'])).toBe(126);
	expect(error).toHaveBeenCalledWith(expect.stringContaining('could not start the legacy client'));
});

test('Tracker rejects a shim that points back at Harness', () => {
	vi.stubEnv('HARNESS_TRACKER_FORWARD_PARENT', String(process.ppid));
	const error = vi.spyOn(console, 'error').mockImplementation(() => {});
	expect(new TrackerCommand().run(['status'])).toBe(126);
	expect(error).toHaveBeenCalledWith('tracker: the shim needs a retained legacy client.');
});

test('native Tracker forwards existing run, report and model selection commands', () =>
	measureWorkload('command.projects-sessions-tracker', 'run-report-cli', async () => {
		expect(
			nativeTrackerArgs(['runs', '--item', 'abc123', '--limit', '4', '--json']).request
		).toEqual({
			method: 'GET',
			path: '/runs?item=abc123&limit=4'
		});
		expect(nativeTrackerArgs(['models', 'report']).request).toEqual({
			method: 'GET',
			path: '/models/report'
		});
		expect(nativeTrackerArgs(['pick', 'abc123']).request).toEqual({
			method: 'GET',
			path: '/items/abc123/pick'
		});
		expect(() => nativeTrackerArgs(['models', 'delete'])).toThrow('usage: tracker models report');
		expect(formatNativeTrackerRunRead('runs', [])).toBe('(no runs)');
		expect(formatNativeTrackerRunRead('models', { ladder: ['sol'], rows: [] })).toBe(
			'(no finished runs yet)'
		);
		expect(
			formatNativeTrackerRunRead('pick', {
				rung: 'sol',
				model: 'gpt-6.2-sol',
				effort: 'medium',
				cli: 'codex',
				pinned: true,
				reason: 'named on the item',
				computer: 'fixture-mac'
			})
		).toBe(
			'sol (gpt-6.2-sol medium, codex) - named on the item\n  named on the item\n  computer: fixture-mac'
		);
		await verifyCodexReportRange();
	}));

async function verifyCodexReportRange() {
	const fixture = await compatibilityFixture();
	const { database, run } = fixture;
	database
		.prepare(
			`INSERT INTO runs (item_id, model, rung, cli, state, outcome, queued_at,
			input_tokens, output_tokens, cache_read_tokens, cache_write_tokens)
		VALUES (?, 'gpt-6.2-sol', 'sol', 'codex', 'finished', 'done', ?, 300000, 10000, 100000, 0)`
		)
		.run(fixtureItem, Date.parse(fixtureTime));
	const { code, out } = await run('models', 'report');
	expect(code).toBe(0);
	expect(out).toContain('$0.71–$1.37');
	expect(out).toContain('1/1');
	expect(out).toContain('API-equivalent estimate');
	await verifyNativeLaunchReceipts(fixture);
}

test('native show prints recent runs and returns the enriched JSON for a prefix', async () => {
	const { database, runtime, run } = await compatibilityFixture();
	runtime.store.appendLocal({ itemId: fixtureItem, fields: { notes: 'Fixture details' } });
	const insertRun = database.prepare(
		"INSERT INTO runs (item_id, model, rung, cli, state, outcome, queued_at, started_at) VALUES (?, ?, 'sol', 'codex', 'finished', 'done', ?, ?)"
	);
	for (let index = 0; index < 8; index++) {
		const at = Date.parse(fixtureTime) + index * 1000;
		insertRun.run(fixtureItem, 'fixture-model', at, at);
	}
	const human = await run('show', 'taskfi');
	expect(human).toMatchObject({ code: 0, err: '' });
	expect(human.out.split('\n')).toEqual(
		expect.arrayContaining([
			`  id: ${fixtureItem}`,
			'  notes: Fixture details',
			'  due scheduler: would launch on daniel-primary-mbp (claude-haiku-5-5:high)',
			expect.stringContaining('run #8 [taskfi]')
		])
	);
	expect(human.out.match(/^ {2}run #/gm)).toHaveLength(5);
	expect(human.out).toContain('tracker runs --item taskfixture');
	const json = await run('show', 'taskfi', '--json');
	expect(JSON.parse(json.out)).toMatchObject({
		id: fixtureItem,
		notes: 'Fixture details',
		schedule_preview: 'would launch on daniel-primary-mbp (claude-haiku-5-5:high)',
		runs: Array.from({ length: 8 }, (_, index) => ({
			id: index + 1,
			model: 'fixture-model',
			outcome: 'done'
		})),
		launch_status: null
	});
	const limited = await run('runs', '--item', 'taskfi', '--limit', '2', '--json');
	expect(JSON.parse(limited.out).map(({ id }: { id: number }) => id)).toEqual([7, 8]);
	await verifyArtifactCommand(run);
	await verifyTrackerContextLimit(run);
	vi.stubEnv('TRACKER_RUN_ID', '42');
	const started = await run('start', 'taskfi', '--json');
	expect(started.code).toBe(0);
	expect(JSON.parse(started.out)).toMatchObject({ id: fixtureItem, status: 'in_progress' });
	expect((vi.mocked(fetch).mock.lastCall?.[1] as RequestInit).body).toBe(
		JSON.stringify({ session_run: '42' })
	);
	expect(await run('show', 'absent')).toMatchObject({
		code: 1,
		out: '',
		err: 'tracker: no item "absent"'
	});
});

test('native remind holds delivery and keeps the ask visible in the digest', async () => {
	const { runtime, run } = await compatibilityFixture();
	runtime.store.appendLocal({
		itemId: fixtureItem,
		actor: 'Chief of Staff',
		fields: { status: 'blocked', needs_daniel: 1, question: 'Approve the fixture?' }
	});
	const at = await verifyTrackerReminderScheduling(run);
	expect(JSON.parse((await run('list', '--flagged', '--json')).out)).toEqual([]);
	expect(JSON.parse((await run('digest', '--json')).out)).toMatchObject({
		blocked: [],
		needs_daniel: [{ id: 'taskfixture', remind_at: at, waiting_minutes: 0 }]
	});
	expect(JSON.parse((await run('list', '--status', 'all', '--json')).out)).toEqual(
		expect.arrayContaining([expect.objectContaining({ id: fixtureItem, remind_at: at })])
	);
	const answered = await run('answer', 'taskfi', 'Approved', '--json');
	expect(JSON.parse(answered.out)).toMatchObject({
		id: fixtureItem,
		resolved: true,
		remind_at: null
	});
});
