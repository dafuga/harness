// @harness-uid u_bl6xl2h4a3
import type {
	TrackerCapabilityPreflightFailure,
	TrackerDispatchItem,
	TrackerLaunchRung
} from '../../agents-providers/TrackerDispatcherService.types';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type {
	TrackerWorkerCapabilityProfile,
	TrackerWorkerCapabilityRequirement
} from './trackerWorkerCapabilities.types';
import type { DockerDaemonProbeResult } from './trackerDockerDaemonProbe';

export type {
	TrackerWorkerCapabilityProfile,
	TrackerWorkerCapabilityRequirement
} from './trackerWorkerCapabilities.types';

export const qaRoundsReadonlyExportCapability = 'qa-rounds-readonly-export';
export const danielPrimarySnapshotWriterCapability = 'daniel-primary-mbp-snapshot-writer';
export const dockerDaemonCapability = 'docker-daemon';
export const dockerDaemonCapabilityLabel = 'Docker daemon access for the worker account';

/** Item fields read for capability detection; every field is optional. */
export interface TrackerCapabilityTaskLike {
	readonly title?: string | null;
	readonly submittedTitle?: string | null;
	readonly brief?: string | null;
	readonly notes?: string | null;
}
const snapshotWriterHost = 'daniel-primary-mbp';

const qaSnapshotDirectPattern =
	/\b(?:qa:snapshot(?::(?:save|refresh))?|qa-snapshot|qa-rounds\.json|buildflexity-qa)\b/i;
const qaWordPattern = /\bqa\b/i;
const roundsWordPattern = /\brounds?\b/i;
const snapshotOrExportPattern = /\b(?:snapshot|export)\b/i;
const requiredCapabilitiesLine =
	/^\s*(?:[-*]\s+)?(?:\*\*)?(?:Required-capabilities|Requires-capability)(?:\*\*)?:\s*(.+)$/gim;
const requiredHostLine = /^\s*(?:[-*]\s+)?(?:\*\*)?Requires-host(?:\*\*)?:\s*([a-z0-9._-]+)\s*$/gim;
const dockerDirectPattern =
	/\b(?:container\s+proof|docker\s+proof|docker[-\s]daemon|docker\s+group\s+access)\b/i;
const dockerNearProofPattern = /\bdocker\b[^.\n]{0,80}\bproof\b/i;
const proofNearContainerPattern = /\bproof\b[^.\n]{0,80}\b(?:docker|container)\b/i;

/** Identify worker capabilities a Tracker item requires before any dispatch or fallback. */
export function requiredWorkerCapabilities(
	item: TrackerCapabilityTaskLike
): TrackerWorkerCapabilityRequirement[] {
	const requirements: TrackerWorkerCapabilityRequirement[] = [];
	const seen = new Set<string>();
	const add = (requirement: TrackerWorkerCapabilityRequirement) => {
		if (seen.has(requirement.id)) return;
		seen.add(requirement.id);
		requirements.push(requirement);
	};
	if (isQaSnapshotTask(item)) {
		add({
			id: qaRoundsReadonlyExportCapability,
			label: 'supported read-only rounds/results export',
			kind: 'readonly-input'
		});
		add({
			id: danielPrimarySnapshotWriterCapability,
			label: 'daniel-primary-mbp snapshot writer',
			kind: 'host',
			requiredHost: snapshotWriterHost
		});
	}
	if (isDockerProofTask(item)) {
		add({
			id: dockerDaemonCapability,
			label: dockerDaemonCapabilityLabel,
			kind: 'host'
		});
	}
	for (const declared of declaredCapabilities(item)) add(declared);
	return requirements;
}

/** True when an item's proof needs Docker daemon access for the worker account. */
export function trackerTaskNeedsDockerDaemon(item: TrackerCapabilityTaskLike): boolean {
	return requiredWorkerCapabilities(item).some(
		(requirement) => requirement.id === dockerDaemonCapability
	);
}

/**
 * Verify that the target profile and host can satisfy every required capability.
 * Unverified capabilities fail closed without publishing artifacts or broadening access.
 */
export function preflightTrackerCapabilities(
	item: TrackerDispatchItem,
	target: { node: string; rung: Pick<TrackerLaunchRung, 'cli' | 'model'> | null },
	profile: TrackerWorkerCapabilityProfile = {}
): TrackerCapabilityPreflightFailure | null {
	const requirements = requiredWorkerCapabilities(item);
	if (!requirements.length) return null;
	const node = canonicalNode(target.node, {});
	const missing = requirements.flatMap((requirement) =>
		verifyCapability(requirement, node, target.rung, profile)
	);
	if (!missing.length) return null;
	const profileLabel = target.rung ? `${target.rung.cli}/${target.rung.model}` : 'unassigned';
	const trimmedOwner = item.owner?.trim();
	const owner = trimmedOwner?.length ? trimmedOwner : 'Chief of Staff';
	const missingLabels = missing.map(({ label }) => label);
	const missingIds = missing.map(({ id }) => id);
	const reason = `preflight missing capability on ${node} (${profileLabel}): ${missingLabels.join('; ')}`;
	const dockerProbe = missing.some(({ id }) => id === dockerDaemonCapability)
		? profile.dockerDaemonProbe
		: undefined;
	const alertReason = dockerProbe
		? dockerAlertReason(owner, node, profileLabel, dockerProbe)
		: `Preflight blocked dispatch on ${node} (${profileLabel}) due to missing capability: ` +
			`${missingLabels.join('; ')}. Handing off to ${owner} once to verify the required read-only ` +
			`input and host capability without publishing an artifact or broadening account access.`;
	return {
		missing: missingIds,
		reason,
		alertReason,
		identity: `${node}:${profileLabel}:${missingIds.join(',')}`
	};
}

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
		`${dockerDaemonCapabilityLabel} (${probe.state}: ${dockerProbeStateText[probe.state]}). ` +
		`Read-only probe as user ${probe.user} with Docker context ${probe.context} on ${node}. ` +
		`Proof is held before launch; code-only work on this host is unaffected. ` +
		`Next: route the proof to the next authorized host advertising verified ${dockerDaemonCapability} access ` +
		`or obtain the required approval. Do not grant Docker access or switch hosts implicitly. ` +
		`Handing off to ${owner} once.`
	);
}

function isDockerProofTask(item: TrackerCapabilityTaskLike): boolean {
	const primary = [item.title, item.submittedTitle, item.brief].filter(Boolean).join('\n');
	if (
		dockerDirectPattern.test(primary) ||
		dockerNearProofPattern.test(primary) ||
		proofNearContainerPattern.test(primary)
	)
		return true;
	return Boolean(item.notes && dockerDirectPattern.test(item.notes));
}

function isQaSnapshotTask(item: TrackerCapabilityTaskLike): boolean {
	const primary = [item.title, item.submittedTitle, item.brief].filter(Boolean).join('\n');
	if (qaSnapshotDirectPattern.test(primary)) return true;
	if (
		qaWordPattern.test(primary) &&
		roundsWordPattern.test(primary) &&
		snapshotOrExportPattern.test(primary)
	)
		return true;
	return Boolean(item.notes && qaSnapshotDirectPattern.test(item.notes));
}

function declaredCapabilities(
	item: Pick<TrackerDispatchItem, 'brief' | 'notes'>
): TrackerWorkerCapabilityRequirement[] {
	const text = [item.brief, item.notes].filter(Boolean).join('\n');
	if (!text) return [];
	const items: TrackerWorkerCapabilityRequirement[] = [];
	for (const match of text.matchAll(requiredCapabilitiesLine)) {
		for (const raw of match[1].split(',')) {
			const id = raw.trim().toLowerCase();
			if (!id) continue;
			items.push(
				id === dockerDaemonCapability
					? { id, label: dockerDaemonCapabilityLabel, kind: 'host' }
					: { id, label: id, kind: 'readonly-input' }
			);
		}
	}
	for (const match of text.matchAll(requiredHostLine)) {
		const requiredHost = canonicalNode(match[1].trim(), {});
		items.push({
			id: `host:${requiredHost}`,
			label: `host ${requiredHost}`,
			kind: 'host',
			requiredHost
		});
	}
	return items;
}

function verifyCapability(
	requirement: TrackerWorkerCapabilityRequirement,
	node: string,
	rung: Pick<TrackerLaunchRung, 'cli' | 'model'> | null,
	profile: TrackerWorkerCapabilityProfile
): TrackerWorkerCapabilityRequirement[] {
	return requirement.kind === 'host'
		? verifyHostCapability(requirement, node, profile)
		: verifyProfileCapability(requirement, rung, profile);
}

function verifyHostCapability(
	requirement: TrackerWorkerCapabilityRequirement,
	node: string,
	profile: TrackerWorkerCapabilityProfile
): TrackerWorkerCapabilityRequirement[] {
	if (requirement.requiredHost && node !== requirement.requiredHost)
		return [
			{
				...requirement,
				label: `${requirement.label} (requires host ${requirement.requiredHost}, target is ${node})`
			}
		];
	if (requirement.id.startsWith('host:') && requirement.requiredHost === node) return [];
	return (profile.hostCapabilities ?? []).includes(requirement.id) ? [] : [requirement];
}

function verifyProfileCapability(
	requirement: TrackerWorkerCapabilityRequirement,
	rung: Pick<TrackerLaunchRung, 'cli' | 'model'> | null,
	profile: TrackerWorkerCapabilityProfile
): TrackerWorkerCapabilityRequirement[] {
	if (!rung) return [requirement];
	const cliCaps = profile.providerCapabilities?.[rung.cli] ?? [];
	const wildcardCaps = profile.providerCapabilities?.['*'] ?? [];
	return cliCaps.includes(requirement.id) || wildcardCaps.includes(requirement.id)
		? []
		: [requirement];
}
