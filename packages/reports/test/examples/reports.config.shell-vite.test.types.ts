import type { UserConfig } from 'vite';

/**
 * The config reads SHELL_FIXTURE_PAGE when its module loads, so each case loads it again with its
 * own environment. The catalog page runs buildData through bun, so its one case swaps that child
 * for a stand-in that never finishes and checks the deadline.
 */
export type ShellConfigModule = { default: () => Promise<UserConfig> };

export type FixtureVariable =
	| 'SHELL_FIXTURE_PAGE'
	| 'SHELL_FIXTURE_OUT'
	| 'SHELL_FIXTURE_DATA_TIMEOUT_MS';
