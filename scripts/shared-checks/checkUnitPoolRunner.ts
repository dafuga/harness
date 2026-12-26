import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { ensureDiskTmpEnvironment } from './TestFactory/checkScratchEnv';

export function launchPoolRunner(
	root: string,
	slots: number,
	trial: boolean,
	address: string,
	liveDev = false
) {
	// Signal the Playwright runner directly so its detached webServer tears down on SIGINT.
	const child = Bun.spawn(
		[
			'node',
			createRequire(resolve(root, 'packages/hub/package.json')).resolve('@playwright/test/cli'),
			'test',
			'--config',
			'playwright.units.config.ts',
			'--workers=1'
		],
		{
			cwd: resolve(root, 'packages/hub'),
			stdout: 'inherit',
			stderr: 'inherit',
			env: {
				...ensureDiskTmpEnvironment(process.env),
				CI: '1',
				HARNESS_VERIFY: liveDev ? '0' : '1',
				HUB_TRIAL: trial ? '1' : '0',
				HUB_SLOTS: String(slots),
				HUB_UNIT_BROKER: 'http://127.0.0.1:' + address
			}
		}
	);
	let stopping = false;
	return {
		exited: child.exited,
		stop: () => {
			if (stopping) return;
			stopping = true;
			child.kill('SIGINT');
		}
	};
}
