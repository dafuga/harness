import type { ProtectedBrowserConfig } from '../../src/adapters/execution-runtimes/ProtectedBrowserAdapter.types';
import type { syntheticPhone } from './protectedChromeUnlock';

export interface ProtectedContainerOptions extends Pick<ProtectedBrowserConfig, 'browser'> {
	phone?: ReturnType<typeof syntheticPhone>;
	profile?: string;
	/** Asks the test phone for an approval that covers one switch. No product setting does this yet. */
	reopen?: boolean;
	reviewedRead?: () => Promise<string>;
}
