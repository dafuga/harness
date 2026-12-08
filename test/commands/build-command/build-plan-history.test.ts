import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkPlanApproval } from '../../../src/commands/development-tooling/build-command/planApprovalGate';
import {
	attachLocalTrackerPlanHistory,
	readLocalTrackerPlanHistory
} from '../../../src/commands/development-tooling/build-command/readLocalTrackerPlanHistory';
import { resolveTrackerPlanDecision } from '../../../src/commands/development-tooling/build-design-input/resolveTrackerPlanDecision';
import { withTempDir, withTempRepo } from '../../support/temporary';
import {
	answer,
	answerOp,
	draftOp,
	lockTrackerDb,
	pilot,
	releaseOp,
	reviewItem,
	reviewedPlan,
	trackerHistoryDb,
	trackerWriteInProgress
} from './planApprovalFixture';

const reworded = 'Approve the Tasks plan?';
/** A review Chief of Staff reworded on release: only the op history still names the plan. */
function released(pinned: string) {
	return [draftOp(pinned), releaseOp(reworded), answerOp('Approve', 'Daniel')];
}
const decide = (q: string, page: string, record: unknown) =>
	resolveTrackerPlanDecision(reviewItem, q, page, async () => record);

describe('resolveTrackerPlanDecision history edge cases', () => {
	test('night-held CoS release (mode approved) preserves the pinned plan hash until morning publish', async () => {
		const pinned = 'Review the plan (111111111111)?';
		const plain = 'Approve the morning-published plan?';
		const record = {
			...answer(plain),
			history: [
				draftOp(pinned),
				{
					needs_daniel: 0,
					resolved: 0,
					question: null,
					chief_review: JSON.stringify({ mode: 'approved', fields: { question: plain } })
				},
				releaseOp(plain),
				answerOp('Approve', 'Daniel')
			]
		};
		expect(await decide(pinned, 'VaultImportDialog', record)).toMatchObject({ rule: 'daniel' });
	});

	test('direct daytime flag of a newer hash does not falsely approve an older held draft', async () => {
		const older = 'Review the plan (aaaaaaaaaaaa)?';
		const newer = 'Review the plan (bbbbbbbbbbbb)?';
		const record = {
			...answer(newer),
			history: [draftOp(older), releaseOp(newer), answerOp('Approve', 'Daniel')]
		};
		expect(await decide(newer, 'VaultImportDialog', record)).toMatchObject({ rule: 'daniel' });
		expect(await decide(older, 'VaultImportDialog', record)).toBeNull();
	});

	test('unflag clears the published ask and chief_review null on resolve clears stale draft', async () => {
		const h1 = 'Review the plan (cccccccccccc)?';
		const h2 = 'Review the plan (dddddddddddd)?';
		const unflagged = {
			...answer('Approve?'),
			history: [draftOp(h1), releaseOp('Approve?'), { needs_daniel: 0 }, answerOp('Approve')]
		};
		expect(await decide(h1, 'VaultImportDialog', unflagged)).toBeNull();

		const staleDraft = {
			...answer('Other question?'),
			history: [
				draftOp(h1),
				releaseOp('Approve h1?'),
				{ chief_review: JSON.stringify({ mode: 'review', fields: { question: h2 } }) },
				{ ...answerOp('Request changes', 'Daniel'), chief_review: null },
				releaseOp('Other question?'),
				answerOp('Approve', 'Daniel')
			]
		};
		expect(await decide(h2, 'VaultImportDialog', staleDraft)).toBeNull();
	});
});

describe('planApprovalGate with CoS-released history', () => {
	test('accepts pilot approval in history on pilot pages only and passes checkPlanApproval', () =>
		withTempRepo(async ({ root, git }) => {
			const { question, plan } = await reviewedPlan(root, git, 'Tasks');
			const chief = {
				...answer(question, pilot, 'Chief of Staff'),
				question: 'Reworded?',
				history: [draftOp(question), answerOp(pilot, 'Chief of Staff', 'tracker-local@dcnuc3')]
			};
			await expect(checkPlanApproval(root, plan, async () => chief)).resolves.toBeUndefined();
			expect(await decide(question, 'HubListsPage', chief)).toBeNull();
			expect(readLocalTrackerPlanHistory(reviewItem, '/nonexistent/tracker.db')).toEqual([]);
		}));
});

describe('the local approval history beside a tracker write', () => {
	test('waits for a tracker write in progress and then reads the approval', () =>
		withTempDir('plan-history-write-', async (dir) => {
			const pinned = 'Review the plan (cbcd715b269c)?';
			const dbPath = trackerHistoryDb(dir, released(pinned));
			const write = await trackerWriteInProgress(dbPath);
			write.finishIn(300);
			const shown = attachLocalTrackerPlanHistory(answer(reworded), dbPath);
			await write.done;
			expect(await decide(pinned, 'HubWorkDialog', shown)).toMatchObject({ rule: 'daniel' });
		}));

	test('refuses a history it cannot read as unread, never as not approved', () =>
		withTempRepo(({ root, git }) =>
			withTempDir('plan-history-lock-', async (dir) => {
				const { question, plan } = await reviewedPlan(root, git, 'Tasks');
				const dbPath = trackerHistoryDb(dir, released(question));
				const gate = (record: Record<string, unknown>, path = dbPath) =>
					checkPlanApproval(root, plan, async () =>
						attachLocalTrackerPlanHistory(record, path, 150)
					);
				const refusal = (path?: string) =>
					gate(answer(reworded), path).then(
						() => 'passed',
						(error: Error) => error.message
					);
				expect(await refusal()).toBe('passed');

				const release = lockTrackerDb(dbPath);
				const locked = await refusal();
				expect(locked).toContain(`The approval history of ${reviewItem} could not be read`);
				expect(locked).toMatch(/database is locked/);
				expect(locked).toMatch(/again/i);
				expect(locked).not.toMatch(/not approved|answer Approve/);
				await expect(gate(answer(question))).resolves.toBeUndefined();
				release();
				expect(await refusal()).toBe('passed');

				await writeFile(join(dir, 'broken.db'), 'no tracker database '.repeat(400));
				const broken = await refusal(join(dir, 'broken.db'));
				expect(broken).toMatch(/could not be read.*not a database/);
				expect(broken).not.toMatch(/not approved/);
				expect(await refusal(join(dir, 'absent.db'))).toMatch(/is not approved: answer Approve/);
			})
		));
});
