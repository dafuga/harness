import type { PrivateBrowserExecutorOptions } from '../../../src/workflows/accounts-access/serveCredentialBroker.types';

export interface ExecutorIngress extends Pick<
	PrivateBrowserExecutorOptions,
	'phonePort' | 'container' | 'viewers'
> {
	/** Starts on the stored hold instead of a checked page. */
	keepHold?: boolean;
	origin: string;
	reviewedRead?: PrivateBrowserExecutorOptions['agent']['reviewedRead'];
	cardDriver?: Pick<PrivateBrowserExecutorOptions, 'reviewedField' | 'submitField' | 'cleanup'>;
}
