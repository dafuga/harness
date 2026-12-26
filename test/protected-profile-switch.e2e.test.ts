import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';
import { withTempDir } from './support/temporary';

const browsers = process.env.HARNESS_TEST_PROFILE_BROWSERS?.split(':') ?? [];

test.skipIf(browsers.length !== 4)(
	'one encrypted profile moves safely between full Chrome and the light browser',
	{ timeout: 170_000 },
	async () => {
		await withTempDir('profile-switch-', async (work) => {
			const script = 'test/support/protectedProfileSwitch.py';
			const keeper = `${process.cwd()}/deploy/container-browser/protected-profile.py`;
			const args = ['-n', 'python3', '-I', script, keeper, work, ...browsers];
			// The script checks every step itself and exits with an error when one differs.
			const { stdout } = await promisify(execFile)('unshare', args);
			expect(Object.keys(JSON.parse(stdout))).toHaveLength(19);
		});
	}
);
