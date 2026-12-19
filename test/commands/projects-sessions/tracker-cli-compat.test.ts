import { afterEach, expect, test, vi } from 'vitest';
import { compatibilityFixture, fixtureTitle } from '../../support/trackerCliCompatibilityFixture';
import { measureWorkload } from '../../support/measureWorkload';

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

test('block accepts --no-needs-daniel and points --needs-daniel at flag', async () => {
	const { run } = await compatibilityFixture();
	const refused = await run('block', 'taskfi', 'waiting on CI', '--needs-daniel');
	expect(refused).toMatchObject({ code: 1, err: expect.stringContaining('tracker flag') });
	expect(JSON.parse((await run('show', 'taskfi', '--json')).out)).toMatchObject({
		status: 'open'
	});
	const blocked = await run('block', 'taskfi', 'waiting on CI', '--no-needs-daniel', '--json');
	expect(blocked).toMatchObject({ code: 0, err: '' });
	expect(JSON.parse(blocked.out)).toMatchObject({
		status: 'blocked',
		blocked_reason: 'waiting on CI',
		needs_daniel: false
	});
	const parked = await run(
		'block',
		'taskfi',
		'parked: waits on Hub rebuild',
		'--on',
		'2dc1pv',
		'--owner',
		'Chief of Staff',
		'--recheck',
		'2026-12-20T12:00:00Z',
		'--gate',
		'yv3x73',
		'--park'
	);
	expect(parked).toMatchObject({ code: 0, err: '' });
	expect(parked.out).toContain('on 2dc1pv');
	expect(parked.out).toContain('gates yv3x73');
	expect(parked.out).toContain('parked');
});

test('add prints the model pick and how to launch a task', () =>
	measureWorkload('command.projects-sessions-tracker', 'add-model-pick-cli', async () => {
		const { run } = await compatibilityFixture();
		const added = await run('add', 'Rename the zebra enclosure label');
		expect(added).toMatchObject({ code: 0, err: '' });
		expect(added.out).toMatch(
			/^added \[\w{6}\] Rename the zebra.*\n {2}model: \S+ \(.+\) - .+\n {2}to have the tracker run it on the right computer: tracker launch \w{6}$/
		);
		for (const args of [
			['add', 'Paint the walrus gate', '--quiet'],
			['plan', 'Quarterly otter habitat survey']
		]) {
			expect((await run(...args)).out).not.toContain('model:');
		}
		const title =
			'Order penguin feeding buckets, and include the preferred supplier and shipping instructions';
		const json = await run('add', title, '--json');
		expect(json).toMatchObject({
			code: 0,
			err: expect.stringContaining('Original title saved in the notes')
		});
		const item = JSON.parse(json.out);
		expect(item).toMatchObject({
			title: 'Order penguin feeding buckets',
			notes_log: [{ text: 'Original title: ' + title }]
		});
		const renamed = await run('update', item.id, '--title', title, '--json');
		expect(renamed).toMatchObject({
			code: 0,
			err: expect.stringContaining('Original title saved in the notes')
		});
	}));

test('add still succeeds when the model pick cannot be read', async () => {
	const { run, route } = await compatibilityFixture();
	const serve = route.getMockImplementation()!;
	route.mockImplementation(async (url, init) => {
		if (url.endsWith('/pick')) throw new Error('fixture pick unavailable');
		return serve(url, init);
	});
	const added = await run('add', 'Repair the flamingo pond pump');
	expect(added).toMatchObject({ code: 0, err: '' });
	expect(added.out).toMatch(/^added \[\w{6}\] Repair the flamingo pond pump.*$/);
});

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

test('check and a refused duplicate explain each match and what to do', async () => {
	const { run, runtime } = await compatibilityFixture();
	const open = await run('check', fixtureTitle);
	expect(open.code).toBe(5);
	expect(open.out.split('\n')).toEqual([
		'a similar item is already open:',
		`  [taskfi] ${fixtureTitle}  (open)`,
		'  Use tracker note taskfi "...", --parent taskfi for a subtask, or --new "<why different>".'
	]);
	const refused = await run('add', fixtureTitle);
	expect(refused.code).toBe(5);
	expect(refused.err).toContain('tracker: not done - a similar item is already open:');
	expect(refused.err).toContain('Use tracker note taskfi');
	runtime.store.appendLocal({
		itemId: 'taskfixture',
		fields: {
			status: 'ignored',
			agent: 'harness',
			ignored_reason: 'not worth it',
			ignored_by: 'Daniel',
			ignored_at: '2026-11-20T08:00:00.000Z',
			ignored_until: '2026-12-01'
		}
	});
	const ignored = await run('check', fixtureTitle);
	expect(ignored.code).toBe(4);
	expect(ignored.out.split('\n')).toEqual([
		'already reported, and Daniel decided to IGNORE it:',
		`  [taskfi] ${fixtureTitle} (agent harness)`,
		'      ignored 2026-11-20 by Daniel: not worth it (until 2026-12-01)',
		'  Use --new "<why different>" for genuinely separate work.'
	]);
	const again = await run('add', fixtureTitle);
	expect(again.code).toBe(4);
	expect(again.err).toContain('tracker: not done - already reported');
	const separate = await run('add', fixtureTitle, '--new', 'Separate billing project', '--json');
	expect(separate.code).toBe(0);
	expect(JSON.parse(separate.out)).toMatchObject({
		notes: 'Tracker add override: Separate billing project'
	});
	expect((await run('check', 'unrelated giraffe ladder')).out).toBe(
		'no similar items (not ignored, not already open)'
	);
});

test('show keeps a long note history bounded and pages through every note', async () => {
	const { run } = await compatibilityFixture();
	await run('note', 'taskfi', 'short first note');
	expect((await run('show', 'taskfi')).out).toContain('short first note');
	expect((await run('show', 'taskfi')).out).not.toContain('--notes-page');
	const handoff =
		'stopped: watchdog context handoff; resume from: branch fixture ' + 'h'.repeat(900);
	await run('note', 'taskfi', handoff);
	const marks = Array.from({ length: 60 }, (_, index) => `milestone-${index + 100} `);
	for (const mark of marks) await run('note', 'taskfi', mark + 'x'.repeat(1500));

	const shown = (await run('show', 'taskfi')).out;
	expect(shown.length).toBeLessThan(16_000);
	expect(shown).toContain(marks.at(-1));
	expect(shown).toContain(handoff);
	expect(shown).not.toContain(marks[0]);
	const pages = Number(/--notes-page 1 \(to (\d+)\)/.exec(shown)?.[1]);
	expect(pages).toBeGreaterThan(1);

	let all = '';
	for (let page = 1; page <= pages; page++) {
		const result = await run('show', 'taskfi', '--notes-page', String(page));
		expect(result).toMatchObject({ code: 0, err: '' });
		expect(result.out.length).toBeLessThan(13_000);
		all += result.out + '\n';
	}
	for (const text of ['short first note', handoff, ...marks.map((mark) => mark + 'x'.repeat(1500))])
		expect(all.split(text)).toHaveLength(2);
	for (const page of ['0', 'two', String(pages + 1)])
		expect((await run('show', 'taskfi', '--notes-page', page)).code).not.toBe(0);
	const json = JSON.parse((await run('show', 'taskfi', '--json')).out);
	expect(json.notes_log).toHaveLength(62);
});

test('update --map links a GitHub issue map, shows it and clears it with none', () =>
	measureWorkload('command.projects-sessions-tracker', 'update-map-cli', async () => {
		const { run } = await compatibilityFixture();
		const map = 'https://github.com/example/widgets/issues/900';
		const linked = await run('update', 'taskfi', '--map', `${map}/`, '--json');
		expect(linked).toMatchObject({ code: 0, err: '' });
		expect(JSON.parse(linked.out)).toMatchObject({ map, mapProgress: null });
		const shown = await run('show', 'taskfi');
		expect(shown.out).toContain(`  map: ${map}\n  map tickets: not read yet`);
		for (const bad of ['https://github.com/example/widgets/pull/12', 'example/widgets#900']) {
			const refused = await run('update', 'taskfi', '--map', bad);
			expect(refused).toMatchObject({
				code: 1,
				err: expect.stringContaining('map must be a GitHub issue URL')
			});
		}
		expect(JSON.parse((await run('show', 'taskfi', '--json')).out).map).toBe(map);
		const cleared = await run('update', 'taskfi', '--map', 'none', '--json');
		expect(JSON.parse(cleared.out)).toMatchObject({ map: null, mapProgress: null });
		expect((await run('show', 'taskfi')).out).not.toContain('map:');
	}));
