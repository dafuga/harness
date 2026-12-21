import { defineConfig } from '@playwright/test';
import hub from './playwright.config';

export default defineConfig({
	...hub,
	webServer: process.env.HUB_COMPONENTS_ONLY === '1' ? undefined : hub.webServer,
	testDir: 'tests/units',
	workers: 1,
	snapshotPathTemplate:
		process.env.HUB_TRIAL === '1'
			? '{testDir}/../../.cache/unit-candidates/{arg}{ext}'
			: '{testDir}/baselines/{arg}{ext}',
	updateSnapshots: 'none',
	retries: 0,
	timeout: 120_000,
	reporter: 'line'
});
