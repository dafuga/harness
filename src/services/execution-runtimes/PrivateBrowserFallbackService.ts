import type {
	PrivateBrowserFallbackConfig,
	PrivateBrowserFallbackReason
} from './PrivateBrowserFallbackService.types';

const signInHost = 'accounts.google.com';

/**
 * Notices when the light browser is not enough: a Google sign-in, or a page that failed. Harness
 * then opens the page in full Chrome, or asks for a person when that needs a new approval.
 */
export class PrivateBrowserFallbackService {
	private busy = false;
	private tried = false;

	constructor(private readonly config: PrivateBrowserFallbackConfig) {}

	/** A new session may try again. */
	reset(): void {
		this.tried = false;
	}

	/** Once in a session. A check that cannot be made changes nothing. */
	async check(): Promise<void> {
		if (this.busy || this.tried) return;
		this.busy = true;
		try {
			const reason = await this.reason();
			if (!reason) return;
			const outcome = await this.config.switcher.harness(reason);
			this.tried = outcome !== 'refused';
			if (outcome === 'approval-needed') this.config.ask();
		} catch {
			// The browser closed or changed meanwhile.
		} finally {
			this.busy = false;
		}
	}

	private async reason(): Promise<PrivateBrowserFallbackReason | undefined> {
		if ((await this.config.browser()) !== 'light') return undefined;
		const { address, failed } = await this.config.view.status();
		if (failed) return 'page-failed';
		return address.split('/')[0] === signInHost ? 'sign-in' : undefined;
	}
}
