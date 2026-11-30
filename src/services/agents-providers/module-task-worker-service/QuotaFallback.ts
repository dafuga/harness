// @harness-uid u_b4uzqkb2i6
import type { TaskSelection } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import { recordCooldown } from './providerCooldown';
import type { ProviderRejection } from './taskDispatch.types';

/** Preserve the provider cooldown before returning the failure for the current attempt. */
export async function recordTaskQuotaRejection(
	root: string,
	error: ProviderRejection,
	provider: TaskSelection['provider']
) {
	const quota = quotaRejection(error);
	if (quota) await recordCooldown(root, provider, quota.resetsAt);
}

/** A structured provider quota rejection, with the reset time the provider reported. */
function quotaRejection(error: ProviderRejection): { resetsAt?: number } | undefined {
	if (!error || typeof error !== 'object' || !('quotaRejected' in error)) return undefined;
	if (error.quotaRejected !== true) return undefined;
	const resetsAt = 'quotaResetsAt' in error ? error.quotaResetsAt : undefined;
	return { resetsAt: typeof resetsAt === 'number' ? resetsAt : undefined };
}
