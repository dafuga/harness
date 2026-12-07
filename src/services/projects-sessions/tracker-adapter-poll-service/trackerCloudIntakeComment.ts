// @harness-uid u_wlip653voz
import type { TrackerCloudReport } from '../../../utils/projects-sessions/trackerCloudReport';
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type {
	TrackerAdapterCommentEvent,
	TrackerAdapterPollDependencies,
	TrackerGithubComment
} from '../TrackerAdapterPollService.types';

const trustedAssociations = new Set(['OWNER', 'COLLABORATOR', 'MEMBER']);

export function cloudReportAuthor(
	source: TrackerAdapterSource,
	comment: TrackerGithubComment,
	isHuman: boolean
): string | undefined {
	const login = comment.user?.login;
	if (!Number.isSafeInteger(comment.id) || !login) return undefined;
	if (isHuman || login.toLowerCase() === 'claude[bot]') return login;
	return isRepoMaintainer(source, comment, login.toLowerCase()) ? login : undefined;
}

function isRepoMaintainer(
	source: TrackerAdapterSource,
	comment: TrackerGithubComment,
	login: string
): boolean {
	if (comment.user?.type !== 'User') return false;
	const owner = source.target.split('/')[0]?.toLowerCase();
	return login === owner || trustedAssociations.has(comment.author_association ?? '');
}

export function cloudCommentEvent(input: {
	id: number;
	key: string;
	login: string;
	time: number;
	url: string;
	report: TrackerCloudReport;
	redact: TrackerAdapterPollDependencies['redactText'];
}): TrackerAdapterCommentEvent {
	const { id, key, login, time, url, report, redact } = input;
	const summary = report.summary ? redact(report.summary) : '';
	const reason = report.reason ? redact(report.reason) : '';
	const alert = cloudCommentAlert(report, summary || reason, redact);
	const note = cloudCommentNote({ login, url, status: report.status, summary, reason, redact });
	return {
		key,
		id: `comment:${id}`,
		actor: login,
		time,
		nudge: true,
		note,
		...(report.status === 'done' && { state: 'closed' as const, itemStatus: 'done' as const }),
		...(report.status === 'blocked' && {
			itemStatus: 'blocked' as const,
			...(reason && { blockedReason: reason })
		}),
		...(alert && { alert })
	};
}

function cloudCommentAlert(
	report: TrackerCloudReport,
	fallback: string,
	redact: TrackerAdapterPollDependencies['redactText']
): string | undefined {
	const wantsAlert =
		Boolean(report.alert) || report.status === 'alert' || report.status === 'failed';
	if (!wantsAlert) return undefined;
	const raw = report.alert ?? (fallback || `Cloud report: ${report.status ?? 'alert'}`);
	return redact(raw);
}

function cloudCommentNote({
	login,
	url,
	status,
	summary,
	reason,
	redact
}: {
	login: string;
	url: string;
	status?: string;
	summary: string;
	reason: string;
	redact: TrackerAdapterPollDependencies['redactText'];
}): string {
	const reasonLine = reason && reason !== summary ? `Reason: ${reason}` : '';
	return [
		`Cloud report by @${redact(login)} (${status ?? 'update'}): ${url}`,
		summary,
		reasonLine
	]
		.filter(Boolean)
		.join('\n');
}
