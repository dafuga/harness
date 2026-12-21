import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';
import { readPageSpeedMeasures } from './readPageSpeedMeasures';
import type {
	CommitMeasurePoint,
	CommitMeasures,
	CommitScreenshots
} from './readPartHistory.types';

const NO_PICTURE = 'No picture was taken for this commit.';
const buildTag = (revision: string) => `Build ${revision.slice(0, 12)}`;

export function resolveCommitScreenshots(
	snapshot: LiveProjectPartsSnapshot,
	part: string | null,
	fromSha: string | null,
	toSha: string
): CommitScreenshots {
	const row = part
		? [...snapshot.pages, ...snapshot.components].find((item) => item.name === part)
		: undefined;
	const findFor = (revision: string | null) => {
		if (!revision || !row?.captures?.length) return null;
		const tag = buildTag(revision);
		return (
			(
				row.captures.find((c) => c.state === tag && c.viewport === 'desktop') ??
				row.captures.find((c) => c.state === tag)
			)?.path ?? null
		);
	};
	const before = findFor(fromSha);
	const after = findFor(toSha);
	return before || after
		? { status: 'available', message: null, before, after }
		: { status: 'none', message: NO_PICTURE, before: null, after: null };
}

type HistoryEntry = NonNullable<
	ReturnType<typeof readPageSpeedMeasures> extends Map<string, infer V> ? V['history'] : never
>[number];

function toPoint(entry: HistoryEntry | undefined): CommitMeasurePoint | null {
	if (!entry) return null;
	return {
		commit: entry.commit,
		recordedAt: entry.recordedAt,
		transferBytes: entry.transferBytes ?? null,
		bundleBytes: entry.bundleBytes ?? null,
		loadMs: entry.loadMs ?? null,
		renderMs: entry.renderMs ?? null,
		lcpMs: entry.lcpMs ?? null
	};
}

const deltaOf = (after: number | null | undefined, before: number | null | undefined) =>
	after != null && before != null ? after - before : null;

const sizeOf = (point: CommitMeasurePoint | null) =>
	point?.bundleBytes ?? point?.transferBytes ?? null;

function emptyMeasures(): CommitMeasures {
	return {
		status: 'not-measured',
		message: 'Not measured',
		sizeDeltaBytes: null,
		loadDeltaMs: null,
		before: null,
		after: null
	};
}

function resolveMeasureRows(part: string, historyDir?: string) {
	const dir =
		historyDir ??
		(process.env.HUB_PAGE_SPEED_HISTORY_DIR || join(homedir(), '.local/state/harness/page-speed'));
	return readPageSpeedMeasures({ historyDir: dir, pageId: part }).get(part)?.history ?? [];
}

export function resolveCommitMeasures(
	part: string | null,
	fromSha: string | null,
	toSha: string,
	historyDir?: string
): CommitMeasures {
	if (!part) return emptyMeasures();
	const rows = resolveMeasureRows(part, historyDir);
	const before = fromSha ? toPoint(rows.findLast((r) => r.commit === fromSha)) : null;
	const after = toPoint(rows.findLast((r) => r.commit === toSha));
	if (!before && !after) return emptyMeasures();
	return {
		status: 'measured',
		message: null,
		sizeDeltaBytes: deltaOf(sizeOf(after), sizeOf(before)),
		loadDeltaMs: deltaOf(after?.loadMs, before?.loadMs),
		before,
		after
	};
}
