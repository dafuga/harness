import type {
	CommitDetailWireResponse,
	CommitDiffData,
	CommitDiffLine,
	CommitFileChange,
	CommitMeasureDelta,
	CommitPicturePair,
	CommitPictureStatus,
	CommitSummary,
	CommitTestResult,
	PartCommitWireSummary,
	PartInspectorSummary,
	PartsHistoryView
} from './PartsHistoryFactory.types';

function lineKind(line: string): CommitDiffLine['kind'] {
	if (line.startsWith('@@')) return 'hunk';
	if (line.startsWith('+')) return 'add';
	if (line.startsWith('-')) return 'del';
	return 'context';
}

function splitDiffByFile(unifiedDiff: string): Map<string, CommitDiffLine[]> {
	const byFile = new Map<string, CommitDiffLine[]>();
	if (!unifiedDiff.trim()) return byFile;
	let currentPath: string | null = null;
	let lines: CommitDiffLine[] = [];
	const flush = () => {
		if (currentPath && lines.length) byFile.set(currentPath, lines);
		lines = [];
	};
	for (const line of unifiedDiff.replace(/\n$/, '').split('\n')) {
		if (line.startsWith('diff --git ')) {
			flush();
			const match = line.match(/^diff --git a\/.+ b\/(.+)$/);
			currentPath = match ? match[1].trim() : null;
			continue;
		}
		if (line.startsWith('+++ ') || line.startsWith('--- ') || line.startsWith('index ')) continue;
		if (currentPath) lines.push({ kind: lineKind(line), text: line });
	}
	flush();
	return byFile;
}

/** @pure Map server numstat entries + unified diff text into CommitDiffView file changes. */
export function parseUnifiedDiffFiles(
	rawFiles: CommitDetailWireResponse['files'],
	unifiedDiff: string
): CommitFileChange[] {
	const parsed = splitDiffByFile(unifiedDiff);
	return rawFiles.map((file) => ({
		path: file.path,
		added: file.added,
		removed: file.deleted,
		lines: parsed.get(file.path) ?? null
	}));
}

function toSizeValue(bytes: number | null | undefined): string {
	if (bytes == null) return 'Not measured';
	const kb = bytes / 1024;
	return `${kb >= 10 ? Math.round(kb) : kb.toFixed(1)} KB`;
}

function sizeDeltaRow(measures: CommitDetailWireResponse['measures']): CommitMeasureDelta | null {
	const sizeBytes = measures.after?.bundleBytes ?? measures.after?.transferBytes ?? null;
	if (sizeBytes === null && measures.sizeDeltaBytes === null) return null;
	const delta = measures.sizeDeltaBytes !== null ? measures.sizeDeltaBytes / 1024 : null;
	return { label: 'Page size', value: toSizeValue(sizeBytes), delta, unit: 'KB' };
}

function loadDeltaRow(measures: CommitDetailWireResponse['measures']): CommitMeasureDelta | null {
	const loadMs = measures.after?.loadMs ?? null;
	if (loadMs === null && measures.loadDeltaMs === null) return null;
	const value = loadMs !== null ? `${Math.round(loadMs)} ms` : 'Not measured';
	return { label: 'Load time', value, delta: measures.loadDeltaMs, unit: 'ms' };
}

/** @pure Map server page-speed delta payload to CommitDiffView measure rows. */
export function toMeasureDeltas(
	measures: CommitDetailWireResponse['measures']
): CommitMeasureDelta[] {
	if (measures.status !== 'measured') return [];
	return [sizeDeltaRow(measures), loadDeltaRow(measures)].filter(
		(row): row is CommitMeasureDelta => row !== null
	);
}

function toTestsList(tests: CommitDetailWireResponse['tests']): CommitTestResult[] {
	if (!tests) return [];
	const label = `${tests.passed} of ${tests.total} passed (${tests.source})`;
	return [{ name: label, passed: tests.status === 'passed', detail: tests.status }];
}

function toPictures(
	raw: CommitDetailWireResponse,
	partName: string,
	visual: boolean
): { status: CommitPictureStatus; pictures: CommitPicturePair | null; note: string | null } {
	if (!visual) return { status: 'non-visual', pictures: null, note: null };
	if (raw.screenshots.status !== 'available') {
		return {
			status: 'missing',
			pictures: null,
			note: raw.screenshots.message ?? 'No picture was taken for this commit.'
		};
	}
	const { before: b, after: a, message: note } = raw.screenshots;
	const before = b ? { src: b, sha: raw.from ?? raw.sha, alt: `Before: ${partName}` } : null;
	const after = a ? { src: a, sha: raw.to, alt: `After: ${partName}` } : null;
	return { status: 'available', pictures: { before, after, note }, note };
}

function fallbackCommitWire(raw: CommitDetailWireResponse): PartCommitWireSummary {
	return (
		raw.commits[0] ?? {
			sha: raw.sha,
			shortSha: raw.shortSha,
			message: raw.message,
			author: raw.author,
			time: raw.time,
			branch: raw.branch,
			isMain: raw.isMain,
			pr: raw.pr,
			tests: raw.tests
		}
	);
}

function rangeMeta(
	raw: CommitDetailWireResponse,
	toSummary: (c: PartCommitWireSummary) => CommitSummary
) {
	if (!raw.range) return { mode: 'single' as const, fromCommit: null, commitsInRange: undefined };
	const fromWire = raw.commits.length > 1 ? raw.commits.at(-1) : undefined;
	return {
		mode: 'range' as const,
		fromCommit: fromWire ? toSummary(fromWire) : null,
		commitsInRange: raw.commits.map(toSummary)
	};
}

/** @pure Map server commit wire response into CommitDiffData consumed by CommitDiffView. */
export function mapCommitDetailToDiffData(
	raw: CommitDetailWireResponse,
	toSummary: (c: PartCommitWireSummary) => CommitSummary,
	options: { visual?: boolean; prUrlBase?: string | null } = {}
): CommitDiffData {
	const partName = raw.part ?? 'Project';
	const pic = toPictures(raw, partName, options.visual !== false);
	const measures = toMeasureDeltas(raw.measures);
	return {
		...rangeMeta(raw, toSummary),
		partName,
		commit: toSummary(fallbackCommitWire(raw)),
		files: parseUnifiedDiffFiles(raw.files, raw.diff),
		addedTotal: raw.totalAdded,
		removedTotal: raw.totalDeleted,
		pictures: pic.pictures,
		pictureStatus: pic.status,
		pictureNote: pic.note,
		tests: toTestsList(raw.tests),
		measures,
		measuresNote: measures.length ? null : (raw.measures.message ?? 'Not measured'),
		detached: !raw.onBranch,
		nearestMainSha: raw.nearestOnMain?.sha ?? null,
		previousSha: raw.from
	};
}

function noteForPicture(diff: CommitDiffData): string | null {
	const status = diff.pictureStatus ?? 'missing';
	if (status === 'available' || status === 'non-visual') return null;
	return diff.pictureNote ?? 'No picture was taken for this commit.';
}

function notesFromDiff(diff: CommitDiffData | null | undefined) {
	if (!diff)
		return {
			pictureStatus: 'missing' as const,
			screenshotNote: 'No picture was taken for this commit.',
			measuresNote: 'Not measured',
			testsLabel: 'Not recorded'
		};
	return {
		pictureStatus: diff.pictureStatus ?? 'missing',
		screenshotNote: noteForPicture(diff),
		measuresNote: diff.measures?.length ? null : (diff.measuresNote ?? 'Not measured'),
		testsLabel: diff.tests?.[0]?.name ?? 'Not recorded'
	};
}

/** Build a truthful inspector summary using shared commitBuild component types. */
export function summarizePartForInspector(input: {
	id: string;
	title: string;
	kind: string;
	project: string;
	history: PartsHistoryView;
	diff?: CommitDiffData | null;
	openComments?: number;
}): PartInspectorSummary {
	const notes = notesFromDiff(input.diff);
	return {
		id: input.id,
		title: input.title,
		kind: input.kind,
		project: input.project,
		commit: input.diff?.commit ?? input.history.currentCommit,
		stateInfo: input.history.stateInfo,
		...notes,
		openComments: input.openComments ?? 0
	};
}
