import { describe, expect, test } from 'vitest';
import {
	buildPartHistory,
	currentPartEntry,
	diffChips,
	formatPartRevision,
	textDiff
} from '../../src/lib/projects-sessions/hub-home/partHistory';
import type { PrototypeImportHistory } from '../../src/lib/projects-sessions/hub-home/prototypeReview.types';

const commit = 'a'.repeat(40);

describe('formatPartRevision', () => {
	test('joins branch, short commit and version when all are known', () => {
		expect(formatPartRevision({ branch: 'main', commit, version: 'v001' })).toBe(
			'main · aaaaaaa · v001'
		);
	});
	test('omits unknown pieces instead of printing placeholders', () => {
		expect(formatPartRevision({ branch: 'main' })).toBe('main');
		expect(formatPartRevision({ commit })).toBe('aaaaaaa');
		expect(formatPartRevision({ version: 'v003' })).toBe('v003');
		expect(formatPartRevision({ branch: 'main', version: 'v003' })).toBe('main · v003');
	});
	test('empty strings count as unknown and nothing known yields undefined', () => {
		expect(formatPartRevision({ branch: '', commit: '', version: '' })).toBeUndefined();
		expect(formatPartRevision({})).toBeUndefined();
	});
});

const history: PrototypeImportHistory = {
	project: 'elan',
	name: 'Élan',
	latestRevision: 'c'.repeat(64),
	revisions: [
		{
			revision: 'c'.repeat(64),
			name: 'Élan',
			importedAt: '2026-12-20T10:00:00Z',
			bytes: 3000,
			latest: true,
			commentCount: 2
		},
		{
			revision: 'b'.repeat(64),
			name: 'Elan',
			importedAt: '2026-12-19T09:00:00Z',
			bytes: 2048,
			latest: false,
			commentCount: 1
		},
		{ revision: 'a'.repeat(64), name: 'Elan', importedAt: null, latest: false, commentCount: 0 }
	]
};

describe('buildPartHistory', () => {
	test('keeps newest-first order and marks only the latest entry current', () => {
		const entries = buildPartHistory(history);
		expect(entries.map((e) => e.revision)).toEqual([
			'c'.repeat(64),
			'b'.repeat(64),
			'a'.repeat(64)
		]);
		expect(entries.map((e) => e.current)).toEqual([true, false, false]);
		expect(entries[0]).toMatchObject({
			label: 'Élan',
			at: '2026-12-20T10:00:00Z',
			bytes: 3000,
			comments: 2
		});
		expect(entries[2].bytes).toBeUndefined();
		expect(entries[2].at).toBeNull();
	});
	test('an empty revision list stays empty', () => {
		expect(buildPartHistory({ ...history, revisions: [] })).toEqual([]);
	});
});

describe('diffChips', () => {
	const [current, middle, oldest] = buildPartHistory(history);
	test('summarizes size growth, new comments and a rename against the previous entry', () => {
		expect(diffChips(current, middle)).toEqual([
			expect.stringMatching(/larger/),
			'1 new comment',
			expect.stringMatching(/Renamed/)
		]);
	});
	test('smaller size and no other change reads as one chip', () => {
		const chips = diffChips(middle, { ...oldest, bytes: 4096, comments: middle.comments });
		expect(chips).toHaveLength(1);
		expect(chips[0]).toMatch(/smaller/);
	});
	test('identical neighbours produce no chips', () => {
		expect(diffChips(middle, { ...middle, current: false })).toEqual([]);
	});
	test('missing measurements produce no size or comment chips', () => {
		expect(diffChips({ ...middle, bytes: undefined, comments: undefined }, oldest)).toEqual([]);
	});
});

describe('textDiff', () => {
	test('reports identical text as all same lines', () => {
		expect(textDiff('a\nb', 'a\nb')).toEqual([
			{ kind: 'same', text: 'a' },
			{ kind: 'same', text: 'b' }
		]);
	});
	test('marks removed and added lines around the common spine', () => {
		expect(textDiff('a\nold\nb', 'a\nnew\nb')).toEqual([
			{ kind: 'same', text: 'a' },
			{ kind: 'del', text: 'old' },
			{ kind: 'add', text: 'new' },
			{ kind: 'same', text: 'b' }
		]);
	});
	test('empty sides diff as pure additions or deletions', () => {
		expect(textDiff('', 'x\ny')).toEqual([
			{ kind: 'add', text: 'x' },
			{ kind: 'add', text: 'y' }
		]);
		expect(textDiff('x', '')).toEqual([{ kind: 'del', text: 'x' }]);
		expect(textDiff('', '')).toEqual([]);
	});
	test('respects the line cap', () => {
		const lines = textDiff('a\nb\nc\nd', 'a\nx\nc\nd', 3);
		expect(lines.length).toBeLessThanOrEqual(3);
	});
});

describe('currentPartEntry', () => {
	test('builds the current entry from known revision pieces', () => {
		expect(currentPartEntry({ branch: 'main', commit, version: 'v001' })).toMatchObject({
			current: true,
			label: 'main · aaaaaaa · v001'
		});
	});
	test('no known pieces means no entry, never an invented one', () => {
		expect(currentPartEntry({})).toBeUndefined();
		expect(currentPartEntry({ branch: '', commit: '' })).toBeUndefined();
	});
});
