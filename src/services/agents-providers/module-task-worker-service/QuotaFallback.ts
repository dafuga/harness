// @harness-uid u_b4uzqkb2i6
import type { ProviderPreferenceReader } from '../../../adapters/agents-providers/TrackerProviderPreferenceAdapter';
import type { TaskSelection } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import { activePreferenceEnd } from '../../../utils/agents-providers/preferredClaudeRoute';
import { recordCooldown } from './providerCooldown';
import type { ProviderRejection } from './taskDispatch.types';

/** What a quota rejection leads to, under the Claude-only preference one claim started with. */
export class QuotaFallback {
	constructor(
		private readonly root: string,
		private readonly preference: ProviderPreferenceReader,
		private readonly claudeOnlyUntil?: string
	) {}

	get claudeOnly(): boolean {
		return this.claudeOnlyUntil !== undefined;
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
		if (!retry) return undefined;
		if (provider === 'codex' || provider === 'gemini')
			return { provider: 'claude', model: 'claude-haiku-5-5', intelligence: 'medium' };
		if (await this.codexHeld()) return undefined;
		return { provider: 'codex', model: 'gpt-6-luna', intelligence: 'max' };
	}

	/**
	 * Codex stays off until the preference seen at the claim ends, even if the Tracker has gone
	 * quiet since, and also when the preference began during the run.
	 */
	private async codexHeld(): Promise<boolean> {
		if (activePreferenceEnd(this.claudeOnlyUntil)) return true;
		return (await this.preference.claudeOnlyUntil()) !== undefined;
	}
}

/** A structured provider quota rejection, with the reset time the provider reported. */
function quotaRejection(error: ProviderRejection): { resetsAt?: number } | undefined {
	if (!error || typeof error !== 'object' || !('quotaRejected' in error)) return undefined;
	if (error.quotaRejected !== true) return undefined;
	const resetsAt = 'quotaResetsAt' in error ? error.quotaResetsAt : undefined;
	return { resetsAt: typeof resetsAt === 'number' ? resetsAt : undefined };
}
