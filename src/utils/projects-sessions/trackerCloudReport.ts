// @harness-uid u_bl6xl2h4a3
export type TrackerCloudReportStatus = 'done' | 'blocked' | 'failed' | 'alert' | 'note';

export interface ParsedTrackerCloudReport {
	status?: TrackerCloudReportStatus;
	summary?: string;
	reason?: string;
	alert?: string;
}

const statusLine = /^\s*TRACKER_STATUS:\s*(done|blocked|failed|alert|note)\b/im;
const summaryLine = /^\s*TRACKER_SUMMARY:\s*(.+)$/im;
const reasonLine = /^\s*TRACKER_REASON:\s*(.+)$/im;
const alertLine = /^\s*TRACKER_ALERT:\s*(.+)$/im;

export type TrackerCloudReport = ParsedTrackerCloudReport;

function nonEmptyLine(pattern: RegExp, text: string): string | undefined {
	const value = pattern.exec(text)?.[1]?.trim();
	return value?.length ? value : undefined;
}

/** Extract structured Tracker directives from a cloud final response or GitHub comment. */
export function parseTrackerCloudReport(
	text: string | null | undefined
): ParsedTrackerCloudReport | undefined {
	if (!text) return undefined;
	const rawStatus = nonEmptyLine(statusLine, text)?.toLowerCase() as
		| TrackerCloudReportStatus
		| undefined;
	const summary = nonEmptyLine(summaryLine, text);
	const reason = nonEmptyLine(reasonLine, text);
	const alert = nonEmptyLine(alertLine, text);
	const report: ParsedTrackerCloudReport = {
		...(rawStatus && { status: rawStatus }),
		...(summary && { summary }),
		...(reason && { reason }),
		...(alert && { alert })
	};
	return Object.keys(report).length ? report : undefined;
}

/** Pick the concise summary note to save on the item from a cloud report or final message. */
export function formatTrackerCloudSummary(
	report: ParsedTrackerCloudReport | undefined,
	rawText: string | null | undefined,
	limit = 1200
): string | undefined {
	const summary = report?.summary?.trim();
	const chosen = summary && summary.length > 0 ? summary : stripReportDirectives(rawText ?? '');
	if (!chosen) return undefined;
	return chosen.length > limit ? `${chosen.slice(0, limit - 3)}...` : chosen;
}

function stripReportDirectives(text: string): string {
	return text
		.split('\n')
		.filter((line) => !/^\s*TRACKER_(?:STATUS|SUMMARY|REASON|ALERT):/i.test(line))
		.join('\n')
		.trim();
}
