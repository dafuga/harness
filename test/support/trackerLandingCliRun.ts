import { spawnSync } from 'node:child_process';
import { trackerFixtureEnv } from './trackerNodeProcess';

export function runLanding(
	spoke: Parameters<typeof trackerFixtureEnv>[0],
	{
		root,
		checkout,
		id,
		isDraft,
		base
	}: {
		root: string;
		checkout: { cwd: string; bin: string };
		id: string;
		isDraft: boolean;
		base: string;
	},
	extra: string[] = [],
	exitCode = 0
) {
	const env = trackerFixtureEnv(spoke);
	return spawnSync(env.HARNESS_EXECUTABLE, ['tracker', 'land', id, '7', ...extra], {
		cwd: checkout.cwd,
		env: {
			...env,
			PATH: checkout.bin + ':' + env.PATH,
			FIXTURE_REPO: root,
			FIXTURE_BASE: base,
			FIXTURE_DRAFT: String(isDraft),
			FIXTURE_EXIT: String(exitCode)
		},
		encoding: 'utf8',
		timeout: 30000,
		stdio: ['ignore', 'pipe', 'pipe']
	});
}
