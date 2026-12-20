import type { Page } from 'playwright';
import type { PrivateBrowserExecutorOptions } from '../../../src/workflows/accounts-access/serveCredentialBroker.types';

export type Driver = Pick<
	PrivateBrowserExecutorOptions,
	'reviewedField' | 'submitField' | 'cleanup'
> & {
	arm(page: Page): Promise<void>;
};
