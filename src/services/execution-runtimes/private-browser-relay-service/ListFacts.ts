import { clearInterval, setInterval } from 'node:timers';
import type { BrowserFacts } from '../../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { RelayCommandInput } from '../../../../packages/desktop/src/services/networking-security/remote-host-service/relay-link-service/RelayLinkService.types';

/**
 * Tells the relay what the owner's list of browsers may say: when the connection opens, and when it
 * changed. An older relay would hang up on the unknown command, so it is told nothing.
 */
export class ListFacts {
	private able = false;
	private busy = false;
	private told?: string;
	private readonly timer: ReturnType<typeof setInterval>;

	constructor(
		private readonly read: () => BrowserFacts,
		private readonly command: (input: RelayCommandInput) => Promise<void>,
		everyMs = 1000
	) {
		this.timer = setInterval(() => void this.tell(), everyMs);
		this.timer.unref();
	}

	/** A new connection knows nothing yet. */
	connected(able: boolean): void {
		this.able = able;
		this.told = undefined;
		void this.tell();
	}

	close(): void {
		clearInterval(this.timer);
	}

	private async tell(): Promise<void> {
		if (!this.able || this.busy) return;
		const facts = this.read();
		const text = JSON.stringify(facts);
		if (text === this.told) return;
		this.busy = true;
		try {
			await this.command({ type: 'host-facts', facts });
			this.told = text;
		} catch {
			// Not connected, or no answer. The next look tries again.
		} finally {
			this.busy = false;
		}
	}
}
