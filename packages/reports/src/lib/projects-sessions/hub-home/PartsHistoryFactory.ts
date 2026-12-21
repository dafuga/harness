import {
	mapCommitDetailToDiffData,
	parseUnifiedDiffFiles,
	summarizePartForInspector,
	toMeasureDeltas
} from './PartsHistoryDiffMap';
import {
	commitDetailResponseSchema,
	partHistoryResponseSchema,
	type CommitBranchState,
	type CommitDetailWireResponse,
	type CommitDiffData,
	type CommitStateInfo,
	type CommitSummary,
	type HistoryListProps,
	type PartCommitWireSummary,
	type PartHistoryWireResponse,
	type PartsHistoryView
} from './PartsHistoryFactory.types';

export type * from './PartsHistoryFactory.types';

export { parseUnifiedDiffFiles, summarizePartForInspector, toMeasureDeltas };

const SAFE_PART_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,127}$/;
const SAFE_SHA_RE = /^[a-f0-9]{7,40}$/i;
const GIT_UNAVAILABLE_TEXT = 'History is only on a computer with the code';

function prUrlOf(pr: number | null | undefined, base?: string | null): string | null {
	if (!pr || !base) return null;
	return `${base.replace(/\/$/, '')}/pull/${pr}`;
}

/** @pure Map server commit metadata into the shared CommitSummary component shape. */
export function toCommitSummary(
	raw: PartCommitWireSummary,
	options: { currentSha?: string | null; isNewerOnMain?: boolean; prUrlBase?: string | null } = {}
): CommitSummary {
	return {
		sha: raw.sha,
		message: raw.message,
		author: raw.author,
		time: raw.time,
		branch: raw.branch ?? 'detached',
		prNumber: raw.pr,
		prUrl: prUrlOf(raw.pr, options.prUrlBase),
		isCurrent: Boolean(options.currentSha && raw.sha === options.currentSha),
		isNewerOnMain: Boolean(options.isNewerOnMain),
		failedTestsCount: raw.tests?.failed ?? 0
	};
}

function branchStateOf(state: PartHistoryWireResponse['state']): CommitBranchState {
	if (state === 'latest') return 'main';
	return state;
}

/** @pure Map server part history payload into CommitStateInfo consumed by CommitBadge. */
export function toCommitStateInfo(
	raw: PartHistoryWireResponse,
	prUrlBase?: string | null
): CommitStateInfo {
	return {
		state: branchStateOf(raw.state),
		behindCount: raw.state === 'behind' ? (raw.behindMain ?? 1) : undefined,
		branch: raw.branch,
		prNumber: raw.pr,
		prUrl: prUrlOf(raw.pr, prUrlBase),
		nearestMainSha: raw.nearestOnMain?.sha ?? null
	};
}

/** @pure Map server part history payload into HistoryListProps consumed by HistoryList. */
export function toHistoryListProps(
	raw: PartHistoryWireResponse,
	options: { prUrlBase?: string | null } = {}
): HistoryListProps {
	const currentIdx = raw.currentCommit
		? raw.commits.findIndex((c) => c.sha === raw.currentCommit)
		: -1;
	return {
		commits: raw.commits.map((entry, idx) =>
			toCommitSummary(entry, {
				currentSha: raw.currentCommit,
				isNewerOnMain: raw.state === 'behind' && currentIdx >= 0 && idx < currentIdx,
				prUrlBase: options.prUrlBase
			})
		),
		currentSha: raw.currentCommit,
		detachedNotice: raw.state === 'detached' ? raw.note : null,
		nearestMainSha: raw.nearestOnMain?.sha ?? null
	};
}

/** @pure Map server part history payload into component-ready stateInfo and history props. */
export function toPartsHistoryView(
	raw: PartHistoryWireResponse,
	options: { prUrlBase?: string | null } = {}
): PartsHistoryView {
	const stateInfo = toCommitStateInfo(raw, options.prUrlBase);
	const history = toHistoryListProps(raw, options);
	const currentCommit = history.commits.find((c) => c.isCurrent) ?? history.commits[0] ?? null;
	return { part: raw.part, files: raw.files, stateInfo, currentCommit, history, note: raw.note };
}

/** @pure Map server commit detail payload into CommitDiffData consumed by CommitDiffView. */
export function toCommitDiffData(
	raw: CommitDetailWireResponse,
	options: { visual?: boolean; prUrlBase?: string | null } = {}
): CommitDiffData {
	return mapCommitDetailToDiffData(
		raw,
		(entry) => toCommitSummary(entry, { prUrlBase: options.prUrlBase }),
		options
	);
}

async function throwIfUnavailable(res: Response, label: string): Promise<never> {
	if (res.status === 503) {
		try {
			const body = (await res.json()) as { error?: string; message?: string };
			if (body?.error === 'GIT_UNAVAILABLE') {
				throw new Error(body.message || GIT_UNAVAILABLE_TEXT);
			}
		} catch (error) {
			if (error instanceof Error && error.message === GIT_UNAVAILABLE_TEXT) throw error;
		}
	}
	throw new Error(`${label} unavailable (${res.status})`);
}

/** Fetch real git history for one part mapped directly to CommitBadge/HistoryList props. */
export async function fetchPartHistory(
	part: string,
	options: { commit?: string; limit?: number; prUrlBase?: string | null } = {},
	send: typeof fetch = fetch
): Promise<PartsHistoryView> {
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
	if (!res.ok) await throwIfUnavailable(res, 'Part history');
	const wire = partHistoryResponseSchema.parse(await res.json());
	return toPartsHistoryView(wire, { prUrlBase: options.prUrlBase });
}

/** Fetch diff, picture status and speed deltas mapped directly to CommitDiffData. */
export async function fetchCommitDetail(
	sha: string,
	options: {
		from?: string;
		to?: string;
		part?: string;
		visual?: boolean;
		prUrlBase?: string | null;
	} = {},
	send: typeof fetch = fetch
): Promise<CommitDiffData> {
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
	if (!res.ok) await throwIfUnavailable(res, 'Commit detail');
	const wire = commitDetailResponseSchema.parse(await res.json());
	return toCommitDiffData(wire, { visual: options.visual, prUrlBase: options.prUrlBase });
}
