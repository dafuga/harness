import type { PrivateBrowserExecutorOptions } from '../../../src/workflows/accounts-access/serveCredentialBroker.types';

export interface ExecutorIngress extends Pick<
	PrivateBrowserExecutorOptions,
	'phonePort' | 'container'
> {
	origin: string;
	reviewedRead?: PrivateBrowserExecutorOptions['agent']['reviewedRead'];
	cardDriver?: Pick<PrivateBrowserExecutorOptions, 'reviewedField' | 'submitField' | 'cleanup'>;
}
