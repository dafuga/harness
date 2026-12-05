import { defineConfig } from '@playwright/test';
import shellConfig from '../../src/configs/development-tooling/shellPlaywrightConfig';

// This entry point runs the catalog in its own Playwright invocation with one shared build.
export default defineConfig(shellConfig, {
	testDir: '.',
	testMatch: 'explorer-shell-component-catalog.spec.ts',
	outputDir: '../../test-results/explorer-shell',
	globalSetup: './support/shellFixture.ts',
	fullyParallel: true,
	workers: 4
});
