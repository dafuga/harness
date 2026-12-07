import { expect, afterEach, beforeEach, onTestFinished, test, vi } from 'vitest';
import { rmSync } from 'node:fs';
import { createTempDirectory } from '../../support/temporary';
import { compatibilityFixture } from '../../support/trackerCliCompatibilityFixture';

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

test('tracker update sets, shows, caps and clears a per-item context limit', async () => {
	const { run } = await compatibilityFixture();
	const result = await run('update', 'taskfi', '--context-limit', '200000', '--json');
	expect(result).toMatchObject({ code: 0, err: '' });
	expect(JSON.parse(result.out)).toMatchObject({ context_limit: 200_000 });
	expect((await run('show', 'taskfi')).out).toContain('context limit 200,000 tokens');
	expect(JSON.parse((await run('show', 'taskfi', '--json')).out)).toMatchObject({
		context_limit: 200_000
	});
	expect(await run('update', 'taskfi', '--context-limit', '200001')).toMatchObject({
		code: 1,
		err: expect.stringContaining('from 1 to 200000')
	});
	const cleared = await run('update', 'taskfi', '--context-limit', 'default', '--json');
	expect(cleared).toMatchObject({ code: 0, err: '' });
	expect(JSON.parse(cleared.out)).toMatchObject({ context_limit: null });
	expect((await run('show', 'taskfi')).out).not.toContain('context limit');
});
