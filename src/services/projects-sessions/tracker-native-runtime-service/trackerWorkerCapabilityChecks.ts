// @harness-uid u_bl6xl2h4a3
import type {
	TrackerDispatchItem,
	TrackerLaunchRung
} from '../../agents-providers/TrackerDispatcherService.types';
import { canonicalNode } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type {
	TrackerWorkerCapabilityProfile,
	TrackerWorkerCapabilityRequirement
} from './trackerWorkerCapabilities.types';

export const dockerDaemonCapability = 'docker-daemon';
export const dockerDaemonCapabilityLabel = 'Docker daemon access for the worker account';

const requiredCapabilitiesLine =
	/^\s*(?:[-*]\s+)?(?:\*\*)?(?:Required-capabilities|Requires-capability)(?:\*\*)?:\s*(.+)$/gim;
const requiredHostLine = /^\s*(?:[-*]\s+)?(?:\*\*)?Requires-host(?:\*\*)?:\s*([a-z0-9._-]+)\s*$/gim;

export function declaredCapabilities(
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

export function verifyCapability(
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
