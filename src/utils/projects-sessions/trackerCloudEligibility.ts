// @harness-uid u_bl6xl2h4a3
import { trackerTaskRoute } from '../agents-providers/classifyTrackerTask';

export interface TrackerCloudCandidate {
	title?: string | null;
	notes?: string | null;
	project?: string | null;
	agent?: string | null;
	repo?: string | null;
	sensitive?: boolean | number | null;
	cloud_eligible?: boolean | null;
	computer?: string | null;
}

const slackPattern = /\bslack\b/i;
const vaultPattern =
	/\b(?:credential[ -]?vault|keychain|1password|op\s+read|vault\s+unlock|touch\s*id|face\s*id)\b/i;
const localDevicePattern =
	/\b(?:iphone|ipad|ios\s+simulator|xcode|android\s+emulator|colima|docker\s+desktop|automation\s+chrome|cdp|9333|9222|usb|bluetooth|webcam|microphone|local\s+device|playwright|browser)\b/i;
const repoSlugPattern = /\bgithub\.com\/([a-z0-9_.-]+\/[a-z0-9_.-]+)/gi;

/** Return why a Tracker item is ineligible for Claude Code cloud execution, or null if eligible. */
export function trackerCloudHold(
	item: TrackerCloudCandidate,
	options: { requireFlag?: boolean; hasSingleRepo?: boolean } = {}
): string | null {
	const flagHold = cloudFlagHold(item, options);
	if (flagHold) return flagHold;
	return cloudContentHold(`${item.title ?? ''}\n${item.notes ?? ''}`, item);
}

function cloudFlagHold(
	item: TrackerCloudCandidate,
	options: { requireFlag?: boolean; hasSingleRepo?: boolean }
): string | null {
	if (item.cloud_eligible === false) return 'item is marked not cloud-eligible';
	if (options.requireFlag && item.cloud_eligible !== true) return 'item is not marked cloud-eligible';
	if (options.hasSingleRepo === false) return 'cloud sessions require a single repository';
	return item.sensitive ? 'cloud sessions cannot run sensitive items' : null;
}

function cloudContentHold(text: string, item: TrackerCloudCandidate): string | null {
	if (trackerTaskRoute(item) === 'computer-use' || localDevicePattern.test(text))
		return 'cloud sessions cannot access local devices or browsers';
	if (slackPattern.test(text)) return 'cloud sessions cannot access Slack';
	if (vaultPattern.test(text)) return 'cloud sessions cannot access Credential Vault or keychain';
	return hasMultipleRepos(text) ? 'cloud sessions require a single repository' : null;
}

export function isHaikuModel(model: string | null | undefined): boolean {
	return Boolean(model && /haiku/i.test(model));
}

function hasMultipleRepos(text: string): boolean {
	const slugs = new Set<string>();
	for (const match of text.matchAll(repoSlugPattern)) {
		slugs.add(match[1].toLowerCase().replace(/\.git$/, ''));
		if (slugs.size > 1) return true;
	}
	return false;
}
