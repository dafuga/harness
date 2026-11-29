// @harness-uid u_b4uzqkb2i6
import type {
	ActiveProviderPreference,
	ProviderPreferenceReader
} from '../../../adapters/agents-providers/TrackerProviderPreferenceAdapter.types';
import type { TaskSelection } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import { activePreferenceEnd } from '../../../utils/agents-providers/preferredClaudeRoute';
import { recordCooldown } from './providerCooldown';
import type { ProviderRejection } from './taskDispatch.types';

/** What a quota rejection leads to, under the provider preference at claim and retry. */
export class QuotaFallback {
	constructor(
		private readonly root: string,
		private readonly preference: ProviderPreferenceReader,
		private readonly claimedPreference?: ActiveProviderPreference
	) {}

	get preferredProvider() {
		return this.claimedPreference?.provider;
	}

	/** Records the provider's cooldown, then names the other provider when a retry is allowed. */
	async after(
		error: ProviderRejection,
		provider: TaskSelection['provider'],
		retry: boolean
	): Promise<TaskSelection | undefined> {
		const quota = quotaRejection(error);
		if (!quota) return undefined;
		await recordCooldown(this.root, provider, quota.resetsAt);
		if (!retry || (await this.fallbackHeld(provider))) return undefined;
		if (provider === 'codex')
			return { provider: 'claude', model: 'claude-haiku-5-5', intelligence: 'medium' };
		return { provider: 'codex', model: 'gpt-6-luna', intelligence: 'max' };
	}

	/** Retain a claim's unexpired policy even if Tracker becomes unreachable during the run. */
	private async fallbackHeld(provider: TaskSelection['provider']): Promise<boolean> {
		const claimed = this.claimedPreference;
		if (claimed?.provider === provider && (!claimed.until || activePreferenceEnd(claimed.until)))
			return true;
		return (await this.preference.active())?.provider === provider;
	}
}

/** A structured provider quota rejection, with the reset time the provider reported. */
function quotaRejection(error: ProviderRejection): { resetsAt?: number } | undefined {
	if (!error || typeof error !== 'object' || !('quotaRejected' in error)) return undefined;
	if (error.quotaRejected !== true) return undefined;
	const resetsAt = 'quotaResetsAt' in error ? error.quotaResetsAt : undefined;
	return { resetsAt: typeof resetsAt === 'number' ? resetsAt : undefined };
}
