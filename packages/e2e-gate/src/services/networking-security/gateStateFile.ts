import { readFileSync } from 'node:fs';
import type { E2eProfileName } from '../../validators/verification-evidence/E2eConfig.types';
import type { ParsedGateState } from './gateInternal.types';
import { NETWORK_PROFILES } from './networkProfiles';

/**
 * Read a gate state JSON file. Missing or corrupt files fail closed (offline: true).
 */
export function readGateStateFile(stateFile: string): ParsedGateState {
	try {
		const parsed = JSON.parse(readFileSync(stateFile, 'utf8')) as Record<string, unknown>;
		if (parsed.offline === true) return { offline: true };
		if (typeof parsed.profile === 'string' && Object.hasOwn(NETWORK_PROFILES, parsed.profile)) {
			const seed =
				typeof parsed.seed === 'number' && Number.isInteger(parsed.seed) ? parsed.seed : undefined;
			return {
				offline: false,
				profile: parsed.profile as E2eProfileName,
				seed
			};
		}
		return { offline: true };
	} catch {
		return { offline: true };
	}
}
