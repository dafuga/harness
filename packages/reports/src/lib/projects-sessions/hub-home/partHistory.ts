import { shortCommit } from '../../../helpers/strings/shortCommit';
import { byteSize } from '../../../utils/explorer-ui/entityMeasure';
import type { PrototypeImportHistory } from './prototypeReview.types';
import type { DiffLine, PartHistoryEntry, PartRevisionPieces } from './partHistory.types';

export type { DiffLine, PartHistoryEntry, PartRevisionPieces };

const MAX_DIFF_LINES = 200;
const MAX_INPUT_LINES = 400;

function known(value: string | undefined): string | undefined {
	const trimmed = value?.trim();
	return trimmed ? trimmed : undefined;
}

/** The quiet revision line for a part: known pieces only, never placeholders. */
export function formatPartRevision(pieces: PartRevisionPieces): string | undefined {
	const parts = [
		known(pieces.branch),
		pieces.commit ? shortCommit(pieces.commit) : undefined,
		known(pieces.version)
	].filter((part): part is string => Boolean(part));
	return parts.length ? parts.join(' · ') : undefined;
}

/** The single current entry a part detail can show without fetching its history. */
export function currentPartEntry(pieces: PartRevisionPieces): PartHistoryEntry | undefined {
	const label = formatPartRevision(pieces);
	if (!label) return undefined;
	const revision = known(pieces.commit) ?? known(pieces.version) ?? label;
	return { id: revision, revision, label, at: null, current: true };
}

/** Import revisions as history entries, newest first exactly as recorded. */
export function buildPartHistory(history: PrototypeImportHistory): PartHistoryEntry[] {
	return history.revisions.map((row) => ({
		id: row.revision,
		revision: row.revision,
		label: row.name,
		at: row.importedAt,
		...(row.bytes === undefined ? {} : { bytes: row.bytes }),
		...(row.commentCount === undefined ? {} : { comments: row.commentCount }),
		current: row.latest || row.revision === history.latestRevision
	}));
}

function countChip(delta: number, added: string, removed: string): string | undefined {
	if (delta > 0) return `${delta} ${added}${delta === 1 ? '' : 's'}`;
	if (delta < 0) return `${Math.abs(delta)} ${removed}${delta === -1 ? '' : 's'}`;
	return undefined;
}

/** What changed from the previous entry to this one, in short quiet chips. */
export function diffChips(entry: PartHistoryEntry, previous: PartHistoryEntry): string[] {
	const chips: string[] = [];
	if (entry.bytes !== undefined && previous.bytes !== undefined && entry.bytes !== previous.bytes) {
		const delta = entry.bytes - previous.bytes;
		chips.push(`${byteSize(Math.abs(delta))} ${delta > 0 ? 'larger' : 'smaller'}`);
	}
	if (entry.comments !== undefined && previous.comments !== undefined) {
		const chip = countChip(entry.comments - previous.comments, 'new comment', 'fewer comment');
		if (chip) chips.push(chip);
	}
	if (entry.label !== previous.label) chips.push(`Renamed to ${entry.label}`);
	return chips;
}

function toLines(text: string): string[] {
	return text === '' ? [] : text.split('\n').slice(0, MAX_INPUT_LINES);
}

function lcsTable(a: string[], b: string[]): number[][] {
	const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
		Array.from({ length: b.length + 1 }, () => 0)
	);
	for (let i = a.length - 1; i >= 0; i--) {
		for (let j = b.length - 1; j >= 0; j--) {
			dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
		}
	}
	return dp;
}

function walkDiff(a: string[], b: string[], dp: number[][]): DiffLine[] {
	const lines: DiffLine[] = [];
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) {
			lines.push({ kind: 'same', text: a[i] });
			i++;
			j++;
		} else if (dp[i + 1][j] >= dp[i][j + 1]) lines.push({ kind: 'del', text: a[i++] });
		else lines.push({ kind: 'add', text: b[j++] });
	}
	while (i < a.length) lines.push({ kind: 'del', text: a[i++] });
	while (j < b.length) lines.push({ kind: 'add', text: b[j++] });
	return lines;
}

/** A bounded line diff of two texts: common spine as same, then deletions and additions. */
export function textDiff(before: string, after: string, maxLines = MAX_DIFF_LINES): DiffLine[] {
	const a = toLines(before);
	const b = toLines(after);
	return walkDiff(a, b, lcsTable(a, b)).slice(0, Math.max(0, maxLines));
}
