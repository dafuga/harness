import { randomUUID } from 'node:crypto';
import type {
	PrivateBrowserKind,
	PrivateBrowserSwitchConfig,
	PrivateBrowserSwitchOutcome,
	PrivateBrowserSwitchReason,
	PrivateBrowserSwitchRecord
} from './PrivateBrowserSwitchService.types';

/** Moves an open page to the other browser under the session's approval. The agent has no way in. */
export class PrivateBrowserSwitchService {
	constructor(private readonly config: PrivateBrowserSwitchConfig) {}

	/** Only the person in control. Their time keeps running, and the agent stays out if it fails. */
	person(requestId: string, deviceId: string): Promise<PrivateBrowserSwitchOutcome> {
		const { gate } = this.config;
		return this.attempt('person', 'person-asked', gate.permitsInput(requestId, deviceId), {
			run: (operation) => gate.interrupt(requestId, deviceId, operation),
			failed: () => gate.drop(requestId, deviceId)
		});
	}

	/** Harness itself, when no person has control. The agent is stopped first and returns only to a checked page. */
	harness(
		reason: Exclude<PrivateBrowserSwitchReason, 'person-asked'>
	): Promise<PrivateBrowserSwitchOutcome> {
		const { gate } = this.config;
		const ready = gate.status() === 'ready';
		const own = randomUUID();
		return this.attempt('harness', reason, ready || gate.status() === 'verification-required', {
			run: async (operation) => {
				const window = await gate.request(own, operation, true);
				if (!window) return false;
				// A page that was already held for a person stays held.
				await (ready ? gate.finish(window.requestId, own) : gate.cancel(window.requestId));
				return true;
			}
		});
	}

	private async attempt(
		startedBy: PrivateBrowserSwitchRecord['startedBy'],
		reason: PrivateBrowserSwitchReason,
		permitted: boolean,
		steps: {
			run(operation: (signal: AbortSignal) => Promise<void>): Promise<boolean>;
			failed?(): Promise<boolean>;
		}
	): Promise<PrivateBrowserSwitchOutcome> {
		const { approval, reopen, record } = this.config;
		let browser: PrivateBrowserKind | undefined;
		const finish = (outcome: PrivateBrowserSwitchOutcome) => {
			record({ at: new Date().toISOString(), startedBy, reason, outcome, browser });
			return outcome;
		};
		if (!permitted) return finish('refused');
		if (!approval.takeReopen()) return finish('approval-needed');
		const done = await steps.run(async (signal) => {
			browser = await reopen(signal);
		});
		if (done) return finish('switched');
		await steps.failed?.();
		return finish('failed');
	}
}
