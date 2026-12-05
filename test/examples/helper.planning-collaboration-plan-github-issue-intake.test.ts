import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { planGithubIssueIntake } from '../../src/helpers/planning-collaboration/planGithubIssueIntake';
import type {
	GithubIssueIntakeEvent,
	GithubIssueIntakeIssue,
	GithubIssueIntakeSource
} from '../../src/helpers/planning-collaboration/planGithubIssueIntake.types';

const source: GithubIssueIntakeSource = {
	target: 'acme/app',
	kind: 'task',
	auto_launch: 'unlabeled',
	enabled_at: Date.parse('2026-11-01T00:00:00.000Z'),
	include_labels: [],
	exclude_labels: []
};

const issue: GithubIssueIntakeIssue = {
	id: 101,
	number: 7,
	title: 'Fix\tlogin',
	state: 'open',
	created_at: '2026-11-10T12:00:00.000Z',
	updated_at: '2026-11-10T13:00:00.000Z',
	labels: []
};

const timeline: GithubIssueIntakeEvent[] = [
	{ id: 5, event: 'closed', created_at: '2026-11-10T12:30:00.000Z' }
];

test('Plans an auto-launched record for a new unlabeled issue', () => {
	const output = planGithubIssueIntake(source, issue, timeline);
	expect(output).toEqual({
		externalId: '101',
		key: '7',
		title: 'acme/app #7: Fix login',
		url: 'https://github.com/acme/app/issues/7',
		state: 'open',
		historical: false,
		autoLaunch: true,
		syncBack: true,
		events: [{ id: 'state:5', time: Date.parse('2026-11-10T12:30:00.000Z'), state: 'closed' }],
		snapshotAt: Date.parse('2026-11-10T13:00:00.000Z')
	});
	recordExampleCases(
		{
			unitId: 'helper.planning-collaboration-plan-github-issue-intake',
			symbol: 'planGithubIssueIntake',
			state: 'plans-an-auto-launched-record-for-a-new-unlabeled-issue',
			evidence: 'examples-cases',
			file: 'plans-an-auto-launched-record-for-a-new-unlabeled-issue.json'
		},
		[
			{
				name: 'new unlabeled issue and closed timeline',
				input: { source, issue, timeline },
				output
			}
		]
	);
});

test('Skips pull requests and excluded labels', () => {
	const pullRequestIssue = { ...issue, pull_request: {} };
	const pullRequestOutput = planGithubIssueIntake(source, pullRequestIssue, timeline);
	expect(pullRequestOutput).toBeNull();
	const excludedSource = { ...source, exclude_labels: ['wontfix'] };
	const excludedIssue = { ...issue, labels: [{ name: 'WontFix' }] };
	const excludedOutput = planGithubIssueIntake(excludedSource, excludedIssue, timeline);
	expect(excludedOutput).toBeNull();
	recordExampleCases(
		{
			unitId: 'helper.planning-collaboration-plan-github-issue-intake',
			symbol: 'planGithubIssueIntake',
			state: 'skips-pull-requests-and-excluded-labels',
			evidence: 'examples-cases',
			file: 'skips-pull-requests-and-excluded-labels.json'
		},
		[
			{
				name: 'pull request',
				input: { source, issue: pullRequestIssue, timeline },
				output: pullRequestOutput
			},
			{
				name: 'excluded label',
				input: { source: excludedSource, issue: excludedIssue, timeline },
				output: excludedOutput
			}
		]
	);
});

test('Backfills an old open issue as historical without timeline', () => {
	const oldIssue = { ...issue, created_at: '2026-10-01T00:00:00.000Z' };
	const skippedOutput = planGithubIssueIntake(source, oldIssue, timeline);
	expect(skippedOutput).toBeNull();
	const backfillOutput = planGithubIssueIntake(source, oldIssue, timeline, { backfill: true });
	expect(backfillOutput).toMatchObject({
		historical: true,
		autoLaunch: false,
		syncBack: false,
		events: []
	});
	recordExampleCases(
		{
			unitId: 'helper.planning-collaboration-plan-github-issue-intake',
			symbol: 'planGithubIssueIntake',
			state: 'backfills-an-old-open-issue-as-historical-without-timeline',
			evidence: 'examples-cases',
			file: 'backfills-an-old-open-issue-as-historical-without-timeline.json'
		},
		[
			{
				name: 'old issue without backfill',
				input: { source, issue: oldIssue, timeline },
				output: skippedOutput
			},
			{
				name: 'old issue with backfill',
				input: { source, issue: oldIssue, timeline, options: { backfill: true } },
				output: backfillOutput
			}
		]
	);
});

test('Does not auto-launch an issue labeled at opening', () => {
	const labeledIssue = { ...issue, labels: [{ name: 'Bug' }] };
	const openingTimeline: GithubIssueIntakeEvent[] = [
		{
			id: 6,
			event: 'labeled',
			created_at: '2026-11-10T12:00:00.000Z',
			label: { name: 'Bug' }
		}
	];
	const output = planGithubIssueIntake(source, labeledIssue, openingTimeline);
	expect(output).toMatchObject({ autoLaunch: false, syncBack: false, events: [] });
	recordExampleCases(
		{
			unitId: 'helper.planning-collaboration-plan-github-issue-intake',
			symbol: 'planGithubIssueIntake',
			state: 'does-not-auto-launch-an-issue-labeled-at-opening',
			evidence: 'examples-cases',
			file: 'does-not-auto-launch-an-issue-labeled-at-opening.json'
		},
		[
			{
				name: 'issue labeled at opening',
				input: { source, issue: labeledIssue, timeline: openingTimeline },
				output
			}
		]
	);
});
