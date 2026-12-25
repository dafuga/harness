// @harness-uid u_bl6xl2h4a3
import type {
	TrackerCapabilityPreflightFailure,
	TrackerDispatchItem,
	TrackerLaunchRung
} from '../../agents-providers/TrackerDispatcherService.types';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type {
	TrackerCapabilityTaskLike,
	TrackerWorkerCapabilityProfile,
	TrackerWorkerCapabilityRequirement
} from './trackerWorkerCapabilities.types';
import { dockerProofTrigger, qaSnapshotTrigger } from './trackerCapabilityTriggers';
import type { DockerDaemonProbeResult } from './trackerDockerDaemonProbe';

export type {
	TrackerCapabilityTaskLike,
	TrackerWorkerCapabilityProfile,
	TrackerWorkerCapabilityRequirement
} from './trackerWorkerCapabilities.types';

export const qaRoundsReadonlyExportCapability = 'qa-rounds-readonly-export';
export const danielPrimarySnapshotWriterCapability = 'daniel-primary-mbp-snapshot-writer';
export const dockerDaemonCapability = 'docker-daemon';
export const dockerDaemonCapabilityLabel = 'Docker daemon access for the worker account';
export const capabilityPreflightReasonPrefix = 'preflight missing capability';

const snapshotWriterHost = 'daniel-primary-mbp';

const requiredCapabilitiesLine =
	/^\s*(?:[-*]\s+)?(?:\*\*)?(?:Required-capabilities|Requires-capability)(?:\*\*)?:\s*(.+)$/gim;
const requiredHostLine = /^\s*(?:[-*]\s+)?(?:\*\*)?Requires-host(?:\*\*)?:\s*([a-z0-9._-]+)\s*$/gim;
/** GitHub intake writes this line; who filed an item never creates a demand. */
const intakeAuthorLine = /^Author: @\S+$/gm;
/** Identify worker capabilities a Tracker item requires before any dispatch or fallback. */
export function requiredWorkerCapabilities(
	source: TrackerCapabilityTaskLike
): TrackerWorkerCapabilityRequirement[] {
	const item = { ...source, notes: source.notes?.replace(intakeAuthorLine, '') };
	const requirements: TrackerWorkerCapabilityRequirement[] = [];
	const seen = new Set<string>();
	const add = (requirement: TrackerWorkerCapabilityRequirement) => {
		if (seen.has(requirement.id)) return;
		seen.add(requirement.id);
		requirements.push(requirement);
	};
	const qaTrigger = qaSnapshotTrigger(item);
	if (qaTrigger) {
		add({
			id: qaRoundsReadonlyExportCapability,
			label: 'supported read-only rounds/results export',
			kind: 'readonly-input',
			matched: qaTrigger
		});
		add({
			id: danielPrimarySnapshotWriterCapability,
			label: 'daniel-primary-mbp snapshot writer',
			kind: 'host',
			requiredHost: snapshotWriterHost,
			matched: qaTrigger
		});
	}
	const dockerTrigger = dockerProofTrigger(item);
	if (dockerTrigger) {
		add({
			id: dockerDaemonCapability,
			label: dockerDaemonCapabilityLabel,
			kind: 'host',
			matched: dockerTrigger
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
	const reason = `${capabilityPreflightReasonPrefix} on ${node} (${profileLabel}): ${missingLabels.join('; ')}`;
	const dockerProbe = missing.some(({ id }) => id === dockerDaemonCapability)
		? profile.dockerDaemonProbe
		: undefined;
	const guidance = clearingGuidance(item.id, missing);
	const alertReason = dockerProbe
		? `${dockerAlertReason(owner, node, profileLabel, dockerProbe)} ${guidance}`
		: `Preflight blocked dispatch on ${node} (${profileLabel}) due to missing capability: ` +
			`${missingLabels.join('; ')}. Handing off to ${owner} once to verify the required read-only ` +
			`input and host capability without publishing an artifact or broadening account access. ` +
			guidance;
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
			const matched = match[0].trim();
			items.push(
				id === dockerDaemonCapability
					? { id, label: dockerDaemonCapabilityLabel, kind: 'host', matched }
					: { id, label: id, kind: 'readonly-input', matched }
			);
		}
	}
	for (const match of text.matchAll(requiredHostLine)) {
		const requiredHost = canonicalNode(match[1].trim(), {});
		items.push({
			id: `host:${requiredHost}`,
			label: `host ${requiredHost}`,
			kind: 'host',
			requiredHost,
			matched: match[0].trim()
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
