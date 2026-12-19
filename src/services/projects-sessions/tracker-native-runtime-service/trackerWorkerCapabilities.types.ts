// @harness-uid u_bl6xl2h4a3
import type { TrackerProvider } from '../../../utils/agents-providers/parseTrackerModelSpec.types';

export interface TrackerWorkerCapabilityProfile {
	/** Capabilities explicitly verified for each provider CLI or all providers (`'*'`). */
	readonly providerCapabilities?: Readonly<
		Partial<Record<TrackerProvider | '*', readonly string[]>>
	>;
	/** Host-level capabilities verified on this computer. */
	readonly hostCapabilities?: readonly string[];
}

export interface TrackerWorkerCapabilityRequirement {
	readonly id: string;
	readonly label: string;
	readonly kind: 'readonly-input' | 'host';
	readonly requiredHost?: string;
}
