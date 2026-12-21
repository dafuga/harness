import { defineConfig } from '@playwright/test';
import hub from './playwright.config';

export default defineConfig({
	...hub,
	webServer: process.env.HUB_COMPONENTS_ONLY === '1' ? undefined : hub.webServer,
	testDir: 'tests/units',
	workers: 1,
	updateSnapshots: 'none',
	retries: 0,
	timeout: 120_000,
	reporter: 'line'
});
