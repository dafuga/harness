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
import {
	dockerProofTrigger,
	qaSnapshotTrigger,
	workflowFileTrigger
} from './trackerCapabilityTriggers';
import { buildPreflightAlertReason } from './trackerCapabilityAlerts';

export type {
	TrackerCapabilityTaskLike,
	TrackerWorkerCapabilityProfile,
	TrackerWorkerCapabilityRequirement
} from './trackerWorkerCapabilities.types';

export const qaRoundsReadonlyExportCapability = 'qa-rounds-readonly-export';
export const danielPrimarySnapshotWriterCapability = 'daniel-primary-mbp-snapshot-writer';
export const dockerDaemonCapability = 'docker-daemon';
export const dockerDaemonCapabilityLabel = 'Docker daemon access for the worker account';
export const githubWorkflowPushCapability = 'github-workflow-push';
export const githubWorkflowPushCapabilityLabel = 'GitHub workflow-file push authorization';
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
	if (dockerTrigger)
		add({
			id: dockerDaemonCapability,
			label: dockerDaemonCapabilityLabel,
			kind: 'host',
			matched: dockerTrigger
		});
	const workflowTrigger = workflowFileTrigger(item);
	if (workflowTrigger)
		add({
			id: githubWorkflowPushCapability,
			label: githubWorkflowPushCapabilityLabel,
			kind: 'host',
			matched: workflowTrigger
		});
	for (const declared of declaredCapabilities(item)) add(declared);
	return requirements;
}

/** True when an item's proof needs Docker daemon access for the worker account. */
export function trackerTaskNeedsDockerDaemon(item: TrackerCapabilityTaskLike): boolean {
	return requiredWorkerCapabilities(item).some((r) => r.id === dockerDaemonCapability);
}

/** True when an item is scoped to GitHub Actions workflow-file changes. */
export function trackerTaskNeedsWorkflowPush(item: TrackerCapabilityTaskLike): boolean {
	return requiredWorkerCapabilities(item).some((r) => r.id === githubWorkflowPushCapability);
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
	const alertReason = buildPreflightAlertReason({
		itemId: item.id,
		owner,
		node,
		profileLabel,
		missing,
		missingLabels,
		profile
	});
	return {
		missing: missingIds,
		reason,
		alertReason,
		identity: `${node}:${profileLabel}:${missingIds.join(',')}`
	};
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
			items.push(declaredCapabilityEntry(id, match[0].trim()));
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

function declaredCapabilityEntry(id: string, matched: string): TrackerWorkerCapabilityRequirement {
	if (id === dockerDaemonCapability)
		return { id, label: dockerDaemonCapabilityLabel, kind: 'host', matched };
	if (id === githubWorkflowPushCapability)
		return { id, label: githubWorkflowPushCapabilityLabel, kind: 'host', matched };
	return { id, label: id, kind: 'readonly-input', matched };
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
	if (requirement.id === githubWorkflowPushCapability && !hasWorkflowIdentity(profile))
		return [requirement];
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

function hasWorkflowIdentity(profile: TrackerWorkerCapabilityProfile): boolean {
	const auth = profile.workflowPushAuth;
	return (
		auth?.state === 'authorized' && Boolean(auth.identity.trim()) && auth.identity !== 'unknown'
	);
}
