// @harness-uid u_xwkimz47da
import type { VaultRunnerKey } from '../../adapters/accounts-access/VaultSealAdapter.types';
import type { VaultDeviceRepository } from '../../repositories/accounts-access/VaultDeviceRepository';
import type { VaultProof } from '../../validators/accounts-access/VaultWireValidator.types';
import type {
	CardFormGuardHooks,
	CardFormPin
} from '../../utils/execution-runtimes/savedCardFormGuard.types';
import type { PrivateBrowserGateService } from './PrivateBrowserGateService';

export interface PrivateBrowserFieldScope {
	executor: string;
	origin: string;
	/** Clean pathname without query or fragment, carried to the phone for saved-card fills. */
	path?: string;
	tabId: string;
	field: string;
	/** For a form with several fields, their fixed names in the expected fill order. */
	fields?: readonly string[];
	recipeDigest: string;
	action: string;
}

export interface PrivateBrowserPhoneOffer extends PrivateBrowserFieldScope {
	requestId: string;
	runnerPublicKey: string;
	runnerFingerprint: string;
	expiresAt: number;
}

export interface PrivateBrowserPhoneConfig {
	gate: PrivateBrowserGateService;
	devices: VaultDeviceRepository;
	viewerGrant?: { deviceId: string; approve(code: string): boolean | Promise<boolean> };
	/** Required on the filling computer for saved-card fills: checked before offer, before fill, and after fill. */
	cardFormGuard?: CardFormGuardHooks;
	now?: () => number;
	/** Signs an offer with the executor's installed key, which the phone app pins. */
	signOffer(deviceId: string, offer: PrivateBrowserPhoneOffer): string;
	/**
	 * Recheck the reviewed tab, origin, fields and action before submitting.
	 * Plaintext is UTF-8 for one field, or a validated ordered JSON string array for several.
	 */
	submitField(
		scope: PrivateBrowserFieldScope,
		plaintext: Buffer,
		signal: AbortSignal
	): Promise<void>;
}

/** What the phone is told: its approval was used, its refusal was taken, or neither. */
export type PrivateBrowserDelivery = 'completed' | 'refused' | 'unavailable';

/** What the phone listener serves. The unlock relay answers first while a profile is locked. */
export interface PrivateBrowserPhoneRoutes {
	challenge(proof: VaultProof): object | Promise<object>;
	signedOffer(proof: VaultProof): object | Promise<object>;
	submit(proof: VaultProof): Promise<PrivateBrowserDelivery>;
	grantViewer(proof: VaultProof): Promise<boolean>;
}

export interface PendingPhoneOffer {
	offer: PrivateBrowserPhoneOffer;
	scope: PrivateBrowserFieldScope;
	deviceId: string;
	key: VaultRunnerKey;
	cardPin?: CardFormPin;
}
