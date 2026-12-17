import { defineConfig } from 'vitest/config';
import { profilingPlugins, testWorkers } from '../../vitest.config';

/** Tests run the Tracker Hub Worker in workerd via Miniflare over real loopback sockets. */
export default defineConfig(async () => ({
	plugins: await profilingPlugins(),
	test: {
		...testWorkers,
		include: ['test/**/*.test.ts'],
		testTimeout: 30_000,
		hookTimeout: 60_000
	}
}));
