import {
	commitDetailResponseSchema,
	partHistoryResponseSchema,
	partTappedPayloadSchema,
	type CommitDetailResponse,
	type CommitStateBadge,
	type PartHistoryResponse,
	type PartInspectorSummary,
	type PartTappedPayload
} from './PartsHistoryFactory.types';

export type {
	CommitDetailResponse,
	CommitStateBadge,
	PartCommitSummary,
	PartHistoryResponse,
	PartInspectorSummary,
	PartTappedPayload
} from './PartsHistoryFactory.types';

const SAFE_PART_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,127}$/;
const SAFE_SHA_RE = /^[a-f0-9]{7,40}$/i;

function plural(n: number, word: string): string {
	return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** @pure Describe a part's commit position relative to main/branch for CommitBadge. */
export function describeCommitState(history: PartHistoryResponse): CommitStateBadge {
	if (history.state === 'branch' && history.branch) {
		return {
			kind: 'branch',
			label: `On ${history.branch}`,
			shortLabel: 'branch',
			tone: 'info',
			branch: history.branch,
			pr: history.pr
		};
	}
	if (history.state === 'behind') {
		const count = history.behindMain ?? 1;
		return {
			kind: 'behind',
			label: `${plural(count, 'commit')} behind main`,
			shortLabel: `${count} behind`,
			tone: 'warn',
			branch: 'main',
			pr: null
		};
	}
	if (history.state === 'detached') {
		return {
			kind: 'detached',
			label: 'Not on any branch',
			shortLabel: 'detached',
			tone: 'muted',
			branch: null,
			pr: null
		};
	}
	return {
		kind: 'latest',
		label: 'Latest on main',
		shortLabel: 'main',
		tone: 'ok',
		branch: 'main',
		pr: null
	};
}

/** Fetch validated real git history for one part from the Hub explore API. */
export async function fetchPartHistory(
	part: string,
	options: { commit?: string; limit?: number } = {},
	send: typeof fetch = fetch
): Promise<PartHistoryResponse> {
	if (!SAFE_PART_RE.test(part)) throw new Error('Invalid part identifier');
	const params = new URLSearchParams();
	if (options.commit) params.set('commit', options.commit);
	if (options.limit) params.set('limit', String(options.limit));
	const query = params.size ? `?${params.toString()}` : '';
	const res = await send(`/api/explore/history/${encodeURIComponent(part)}${query}`, {
		method: 'GET',
		credentials: 'same-origin',
		redirect: 'error'
	});
	if (!res.ok) throw new Error(`Part history unavailable (${res.status})`);
	return partHistoryResponseSchema.parse(await res.json());
}

/** Fetch validated diff, screenshot refs and speed deltas for one commit or range. */
export async function fetchCommitDetail(
	sha: string,
	options: { from?: string; to?: string; part?: string } = {},
	send: typeof fetch = fetch
): Promise<CommitDetailResponse> {
	if (!SAFE_SHA_RE.test(sha)) throw new Error('Invalid commit SHA');
	const params = new URLSearchParams();
	if (options.from) params.set('from', options.from);
	if (options.to) params.set('to', options.to);
	if (options.part) params.set('part', options.part);
	const query = params.size ? `?${params.toString()}` : '';
	const res = await send(`/api/explore/commit/${encodeURIComponent(sha)}${query}`, {
		method: 'GET',
		credentials: 'same-origin',
		redirect: 'error'
	});
	if (!res.ok) throw new Error(`Commit detail unavailable (${res.status})`);
	return commitDetailResponseSchema.parse(await res.json());
}

/**
 * Accept a part-tapped postMessage only when it comes from the exact preview frame
 * and matches the expected origin and schema. Ignores everything else.
 */
export function parsePartTappedMessage(
	event: { source: MessageEventSource | null; origin: string; data: unknown },
	expectedSource: MessageEventSource | null,
	expectedOrigin?: string
): PartTappedPayload | null {
	if (!expectedSource || event.source !== expectedSource) return null;
	if (expectedOrigin && event.origin !== expectedOrigin) return null;
	const parsed = partTappedPayloadSchema.safeParse(event.data);
	return parsed.success ? parsed.data : null;
}

function screenshotNoteOf(commit: CommitDetailResponse | null | undefined): string | null {
	if (!commit) return 'No picture was taken for this commit.';
	if (commit.screenshots.status !== 'none') return null;
	return commit.screenshots.message ?? 'No picture was taken for this commit.';
}

function measuresNoteOf(commit: CommitDetailResponse | null | undefined): string | null {
	if (!commit) return 'Not measured';
	if (commit.measures.status !== 'not-measured') return null;
	return commit.measures.message ?? 'Not measured';
}

/** Build a truthful inspector summary without inventing pictures, tests or measurements. */
export function summarizePartForInspector(input: {
	id: string;
	title: string;
	kind: string;
	project: string;
	history: PartHistoryResponse;
	commit?: CommitDetailResponse | null;
	openComments?: number;
}): PartInspectorSummary {
	const tests = input.commit?.tests ?? input.history.commits[0]?.tests ?? null;
	const testsLabel = tests ? `${tests.passed} of ${tests.total} passed` : 'Not recorded';
	return {
		id: input.id,
		title: input.title,
		kind: input.kind,
		project: input.project,
		commitState: describeCommitState(input.history),
		testsLabel,
		screenshotNote: screenshotNoteOf(input.commit),
		measuresNote: measuresNoteOf(input.commit),
		openComments: input.openComments ?? 0
	};
}
