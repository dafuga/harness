// @harness-uid u_owncompkey1
import type { ComputerCaller, ComputerDecision } from './checkOwnComputerKey.types';

/**
 * Let a computer in only on its own key. The signature and its age are checked where the
 * secrets live, before this: here the key must be a computer's own, named and not cancelled.
 */
export function checkOwnComputerKey(isRevoked: (key: string) => boolean) {
	if (typeof isRevoked !== 'function') throw new Error('Invalid check-own-computer-key settings');
	return (
		caller: ComputerCaller | undefined,
		computer: string | null | undefined
	): ComputerDecision =>
		caller?.verified === 'node' && computer && !isRevoked(caller.key)
			? { allowed: true, computer }
			: { allowed: false };
}
