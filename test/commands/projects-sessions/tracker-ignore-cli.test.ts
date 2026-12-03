import { expect, afterEach, beforeEach, onTestFinished, test, vi } from 'vitest';
import { rmSync } from 'node:fs';
import { createTempDirectory } from '../../support/temporary';
import {
	compatibilityFixture,
	fixtureItem,
	fixtureTitle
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

test('native ignore and unignore restore item state and record the legacy actor and notes', async () => {
	const { runtime, route, run } = await compatibilityFixture();
	runtime.store.appendLocal({
		itemId: fixtureItem,
		actor: 'Chief of Staff',
		fields: { status: 'in_progress', needs_daniel: 1 }
	});
	const invalid = await run('ignore', 'taskfi');
	expect(invalid).toEqual({
		code: 1,
		out: '',
		err: 'tracker: usage: tracker ignore <id> --reason "<why>" [--until DATE] [--by NAME]'
	});
	expect(route).not.toHaveBeenCalled();
	const ignored = await run(
		'ignore',
		'taskfi',
		'duplicate',
		'work',
		'--until',
		'tomorrow',
		'--by',
		'Fixture Reviewer'
	);
	expect(ignored).toMatchObject({ code: 0, err: '' });
	expect(ignored.out).toContain(
		'ignored: [taskfi] Verify fixture CLI release  (IGNORED: duplicate work (until 2026-11-22)'
	);
	expect(await run('ignore', 'taskfi', '--reason', 'again')).toMatchObject({
		code: 1,
		err: 'tracker: item taskfi is already ignored'
	});
	expect(await run('check', fixtureTitle, '--json')).toMatchObject({ code: 4 });
	const restored = await run('unignore', 'taskfi', '--note', 'revisit', '--json');
	expect(restored).toMatchObject({ code: 0, err: '' });
	expect(JSON.parse(restored.out)).toMatchObject({
		status: 'in_progress',
		needs_daniel: true,
		notes_log: [
			{ text: 'ignored by Fixture Reviewer: duplicate work; until 2026-11-22' },
			{ text: 'unignored by fixture-default: revisit; back to in_progress' }
		]
	});
	expect(
		runtime.store
			.opsSince(0, 10)
			.slice(-2)
			.map(({ actor }) => actor)
	).toEqual(['Fixture Reviewer', 'fixture-default']);
	expect(await run('unignore', 'taskfi')).toMatchObject({
		code: 1,
		err: 'tracker: item taskfi is not ignored (status in_progress)'
	});
});
