// @harness-uid u_wlip653voz
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type {
	TrackerAdapterIntakeContext,
	TrackerGithubIssue
} from '../TrackerAdapterPollService.types';

export function isWayfinderIssue(issue: Pick<TrackerGithubIssue, 'labels'>): boolean {
	return issue.labels.some(({ name }) => name.toLowerCase().startsWith('wayfinder:'));
}

/** Chief of Staff titles ticket items `repo#n:`; the plain intake writes `owner/repo #n:`. */
export function matchesWayfinderItem(
	source: Pick<TrackerAdapterSource, 'target'>,
	key: string,
	title: string
): boolean {
	const repo = source.target.split('/')[1].replace(/[.]/g, '\\.');
	return new RegExp(`(?:^|[\\s/])${repo} ?#${key}(?![0-9])`, 'i').test(title);
}

/** Pull requests are not intake, and an enrolled Wayfinder source owns its new tickets. */
export function leftToOtherIntake(
	{ repository, wayfinderEnrolled }: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	issue: TrackerGithubIssue
): boolean {
	if (issue.pull_request) return true;
	return Boolean(
		wayfinderEnrolled && isWayfinderIssue(issue) && !repository.link(source.id, String(issue.id))
	);
}
