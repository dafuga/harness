import type { RemoteRegistrationAdapter } from '../RemoteRegistrationAdapter';

export interface BrowserRegistrationOptions {
	registration: Pick<RemoteRegistrationAdapter, 'registerBrowser'>;
	/** One line of JSON for whoever started the app this way. */
	print(line: string): void;
}
