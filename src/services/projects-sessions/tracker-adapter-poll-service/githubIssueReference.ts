// @harness-uid u_wlip653voz
import type {
	TrackerAdapterCandidate,
	TrackerAdapterSource
} from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type {
	TrackerAdapterIntakePolicy,
	TrackerAdapterIntakeRecord
} from '../TrackerAdapterPollService.types';

/** True when an existing item's title names this issue, so intake links it instead of adding a duplicate. */
export function matchesGithubIssue(
	source: TrackerAdapterSource,
	record: Pick<TrackerAdapterIntakeRecord, 'key'>,
	item: TrackerAdapterCandidate,
	matchesItem?: TrackerAdapterIntakePolicy['matchesItem']
): boolean {
	const target = source.target.toLowerCase();
	if (qualifiedReference(target, record.key).test(item.title)) return true;
	const reference = new RegExp(`(?:^|[^\\w])#${record.key}(?![0-9])`, 'i');
	if (!reference.test(item.title)) return false;
	return matchesItem ? matchesItem(item) : item.title.toLowerCase().includes(target);
}

/** `repo#N`, `owner/repo#N` and the issue URL name their repository, so no other scope check applies. */
function qualifiedReference(target: string, key: string): RegExp {
	const [owner, repo] = target.split('/').map(escapePattern);
	if (!owner || !repo) return /(?!)/;
	return new RegExp(
		`(?<![\\w./-])(?:${owner}/)?${repo}#${key}(?![0-9])|github\\.com/${owner}/${repo}/issues/${key}(?![0-9])`,
		'i'
	);
}

function escapePattern(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
