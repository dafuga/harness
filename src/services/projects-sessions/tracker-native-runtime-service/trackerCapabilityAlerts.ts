// @harness-uid u_bl6xl2h4a3
import type { DockerDaemonProbeResult } from './trackerDockerDaemonProbe';
import type {
	TrackerWorkerCapabilityProfile,
	TrackerWorkerCapabilityRequirement
} from './trackerWorkerCapabilities.types';
import { workflowPushAlertReason } from './trackerWorkflowPushGuard';

const dockerProbeStateText: Record<DockerDaemonProbeResult['state'], string> = {
	ok: 'probe did not verify daemon access',
	denied: 'client installed but the daemon denied access',
	unreachable: 'daemon endpoint unreachable',
	'client-missing': 'docker client not installed for the worker account'
};

function dockerAlertReason(
	owner: string,
	node: string,
	profileLabel: string,
	probe: DockerDaemonProbeResult
): string {
	return (
		`Preflight blocked dispatch on ${node} (${profileLabel}) due to missing capability: ` +
		`Docker daemon access for the worker account (${probe.state}: ${dockerProbeStateText[probe.state]}). ` +
		`Read-only probe as user ${probe.user} with Docker context ${probe.context} on ${node}. ` +
		`Proof is held before launch; code-only work on this host is unaffected. ` +
		`Next: route the proof to the next authorized host advertising verified docker-daemon access ` +
		`or obtain the required approval. Do not grant Docker access or switch hosts implicitly. ` +
		`Handing off to ${owner} once.`
	);
}

/** @pure Name the item text behind each demand and how a person clears it. */
function clearingGuidance(
	itemId: string,
	missing: readonly TrackerWorkerCapabilityRequirement[]
): string {
	const triggers = new Set(
		missing.flatMap(({ matched }) =>
			matched ? [JSON.stringify(matched.replace(/\s+/g, ' ').slice(0, 80))] : []
		)
	);
	return (
		`Triggered by ${[...triggers].join(', ')} in the item title, brief or notes. ` +
		`To clear it: reword that text if the task does not need this, or provide the capability ` +
		`on the target computer; then run tracker unblock ${itemId}.`
	);
}

export function buildPreflightAlertReason(input: {
	itemId: string;
	owner: string;
	node: string;
	profileLabel: string;
	missing: readonly TrackerWorkerCapabilityRequirement[];
	missingLabels: readonly string[];
	profile: TrackerWorkerCapabilityProfile;
}): string {
	const { itemId, owner, node, profileLabel, missing, missingLabels, profile } = input;
	const guidance = clearingGuidance(itemId, missing);
	if (missing.some(({ id }) => id === 'docker-daemon') && profile.dockerDaemonProbe)
		return `${dockerAlertReason(owner, node, profileLabel, profile.dockerDaemonProbe)} ${guidance}`;
	if (missing.some(({ id }) => id === 'github-workflow-push') && profile.workflowPushAuth)
		return `${workflowPushAlertReason(owner, node, profileLabel, profile.workflowPushAuth)} ${guidance}`;
	return (
		`Preflight blocked dispatch on ${node} (${profileLabel}) due to missing capability: ` +
		`${missingLabels.join('; ')}. Handing off to ${owner} once to verify the required read-only ` +
		`input and host capability without publishing an artifact or broadening account access. ` +
		guidance
	);
}
