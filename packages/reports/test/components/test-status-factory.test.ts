import { describe, expect, test } from 'vitest';
import {
	testStatusFromHistory,
	testStatusFromSummary,
	toTestRunRows,
	toTestStatusData
} from '../../src/lib/projects-sessions/hub-home/TestStatusFactory';
import type { PartHistoryWireResponse } from '../../src/lib/projects-sessions/hub-home/PartsHistoryFactory.types';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const SHA_C = 'c'.repeat(40);

const HISTORY: PartHistoryWireResponse = {
	part: 'TaskCard',
	files: ['packages/reports/src/components/TaskCard.svelte'],
	currentCommit: SHA_A,
	state: 'latest',
	behindMain: 0,
	branch: 'main',
	pr: null,
	commits: [
		{
			sha: SHA_A,
			shortSha: 'aaaaaaa',
			message: 'Visible focus ring on every button',
			author: 'Author',
			time: 'today 07:31',
			branch: 'main',
			isMain: true,
			pr: null,
			tests: { total: 3, passed: 2, failed: 1, status: 'failed', source: 'git-notes' }
		},
		{
			sha: SHA_B,
			shortSha: 'bbbbbbb',
			message: 'Show the shared empty message',
			author: 'Author',
			time: 'yesterday 18:20',
			branch: 'main',
			isMain: true,
			pr: null,
			tests: { total: 3, passed: 3, failed: 0, status: 'passed', source: 'git-notes' }
		},
		{
			sha: SHA_C,
			shortSha: 'ccccccc',
			message: 'First version of Task card',
			author: 'Author',
			time: 'Thu 17 Dec 11:41',
			branch: 'main',
			isMain: true,
			pr: null,
			tests: null
		}
	],
	nearestOnMain: null,
	note: null
};

describe('TestStatusFactory', () => {
	test('maps a failing run to failing status data', () => {
		const data = toTestStatusData({
			visual: true,
			currentSha: SHA_A,
			run: { id: 4653, at: 'today 07:31', passed: 2, total: 3, matchPercent: 76 }
		});
		expect(data).toMatchObject({
			status: 'failing',
			visual: true,
			runId: 4653,
			passed: 2,
			total: 3,
			matchPercent: 76
		});
	});

	test('maps no run to not-tested and a running flag to testing', () => {
		expect(
			toTestStatusData({
				visual: false,
				currentSha: SHA_A,
				lastTestedSha: SHA_B,
				behindCount: 2
			}).status
		).toBe('not-tested');
		expect(toTestStatusData({ visual: false, currentSha: SHA_A, running: true }).status).toBe(
			'testing'
		);
	});
});

describe('TestStatusFactory denied inputs', () => {
	test('denies malformed SHAs, counts, and match values', () => {
		expect(() => toTestStatusData({ visual: false, currentSha: 'not a sha' })).toThrow(
			'Invalid current version SHA'
		);
		expect(() =>
			toTestStatusData({
				visual: false,
				currentSha: SHA_A,
				run: { passed: 4, total: 3 }
			})
		).toThrow('Passed tests cannot exceed total tests');
		expect(() =>
			toTestStatusData({
				visual: false,
				currentSha: SHA_A,
				run: { passed: -1, total: 3 }
			})
		).toThrow('Invalid passed tests count');
		expect(() => toTestStatusData({ visual: false, currentSha: SHA_A, behindCount: -1 })).toThrow(
			'Invalid commits behind count'
		);
		expect(() =>
			toTestStatusData({
				visual: true,
				currentSha: SHA_A,
				run: { passed: 1, total: 1, matchPercent: Number.NaN }
			})
		).toThrow('Invalid screenshot match percent');
	});
});

describe('TestStatusFactory summary mapping', () => {
	test('maps an inspector summary on the current commit and stale summaries', () => {
		const current = testStatusFromSummary(
			{ passed: 3, total: 3, sha: SHA_A },
			{ visual: false, currentSha: SHA_A }
		);
		expect(current).toMatchObject({ status: 'tested', passed: 3, total: 3 });

		const stale = testStatusFromSummary(
			{ passed: 3, total: 3, sha: SHA_B },
			{ visual: false, currentSha: SHA_A }
		);
		expect(stale).toMatchObject({ status: 'not-tested', lastTestedSha: SHA_B });

		expect(() =>
			testStatusFromSummary({ passed: 5, total: 3 }, { visual: false, currentSha: SHA_A })
		).toThrow('Passed tests cannot exceed total tests');
	});
});

describe('TestStatusFactory history mapping', () => {
	test('maps history commits to run rows with per-commit status', () => {
		const rows = toTestRunRows(HISTORY, {
			visual: true,
			matchBySha: { [SHA_A]: 76, [SHA_B]: 93 },
			runIdBySha: { [SHA_A]: 4653, [SHA_B]: 4169 }
		});
		expect(rows.map((r) => r.status)).toEqual(['failing', 'tested', 'none']);
		expect(rows[0]).toMatchObject({ runId: 4653, matchPercent: 76, isCurrent: true });
		expect(rows[1]).toMatchObject({ runId: 4169, matchPercent: 93 });
		expect(rows[2].matchPercent).toBeNull();
	});

	test('derives failing status and previous passing commit from history', () => {
		const data = testStatusFromHistory(HISTORY, {
			visual: true,
			matchBySha: { [SHA_A]: 76 },
			runIdBySha: { [SHA_A]: 4653 }
		});
		expect(data).toMatchObject({
			status: 'failing',
			currentSha: SHA_A,
			runId: 4653,
			matchPercent: 76,
			previousPassingSha: SHA_B
		});
	});

	test('derives stale status with commits behind from history', () => {
		const staleHistory: PartHistoryWireResponse = {
			...HISTORY,
			commits: HISTORY.commits.map((c, i) => (i === 0 ? { ...c, tests: null } : c))
		};
		const data = testStatusFromHistory(staleHistory, { visual: false });
		expect(data).toMatchObject({
			status: 'not-tested',
			lastTestedSha: SHA_B,
			behindCount: 1,
			previousPassingSha: SHA_B
		});
	});

	test('denies history with no commits', () => {
		expect(() =>
			testStatusFromHistory({ ...HISTORY, commits: [], currentCommit: null }, { visual: false })
		).toThrow('no commits to test');
	});
});
