// @harness-uid u_bl6xl2h4a3
import type { TrackerProvider } from '../../../utils/agents-providers/parseTrackerModelSpec.types';
import type { DockerDaemonProbeResult } from './trackerDockerDaemonProbe';
import type {
	TrustedWorkflowPushMap,
	WorkflowPushAuthEntry
} from './trackerWorkflowPushProbe.types';

export interface TrackerWorkerCapabilityProfile {
	/** Capabilities explicitly verified for each provider CLI or all providers (`'*'`). */
	readonly providerCapabilities?: Readonly<
		Partial<Record<TrackerProvider | '*', readonly string[]>>
	>;
	/** Host-level capabilities verified on this computer. */
	readonly hostCapabilities?: readonly string[];
	/** Latest read-only Docker daemon probe for this host, when one has run. */
	readonly dockerDaemonProbe?: DockerDaemonProbeResult;
	/** Trusted per-repository workflow-file push authorization metadata (`owner/repo` -> rule). */
	readonly workflowPush?: TrustedWorkflowPushMap;
	/** Latest read-only workflow-file push authorization verdict for the target repository. */
	readonly workflowPushAuth?: WorkflowPushAuthEntry;
}

export interface TrackerWorkerCapabilityRequirement {
	readonly id: string;
	readonly label: string;
	readonly kind: 'readonly-input' | 'host';
	readonly requiredHost?: string;
	/** The item text that created this requirement. */
	readonly matched?: string;
}

/** Item fields read for capability detection; every field is optional. */
export interface TrackerCapabilityTaskLike {
	readonly title?: string | null;
	readonly submittedTitle?: string | null;
	readonly brief?: string | null;
	readonly notes?: string | null;
}
