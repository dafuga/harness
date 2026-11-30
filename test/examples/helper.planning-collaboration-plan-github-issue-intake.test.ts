import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	labelsAtOpening,
	planGithubIssueIntake,
	scopeGithubIssueIntake
} from '../../src/helpers/planning-collaboration/planGithubIssueIntake';

type Cases = Parameters<typeof recordExampleCases>[1];

const T0 = '2026-02-01T00:00:00Z';
const ENABLED = Date.parse('2026-01-01T00:00:00Z');
const taskSource = {
	target: 'o/r',
	kind: 'task',
	auto_launch: 'unlabeled',
	enabled_at: ENABLED,
	include_labels: [] as string[],
	exclude_labels: [] as string[]
};
const openIssue = {
	id: 1,
	number: 1,
	title: 't',
	state: 'open',
	created_at: T0,
	updated_at: T0,
	labels: [] as { name: string }[]
};

function record(state: string, cases: Cases) {
	recordExampleCases(
		{
			unitId: 'helper.planning-collaboration-plan-github-issue-intake',
			symbol: 'planGithubIssueIntake',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('A new unlabeled open issue on a task source auto-launches', () => {
	const issue = {
		...openIssue,
		id: 11,
		number: 4,
		title: ' Bad\u0007title ',
		updated_at: '2026-02-02T00:00:00Z'
	};
	const output = planGithubIssueIntake(taskSource, issue, []);
	expect(output).toEqual({
		externalId: '11',
		key: '4',
		title: 'o/r #4: Bad title',
		url: 'https://github.com/o/r/issues/4',
		state: 'open',
		historical: false,
		autoLaunch: true,
		syncBack: true,
		events: [],
		snapshotAt: Date.parse('2026-02-02T00:00:00Z')
	});
	record('unlabeled-new-issue-launches', [
		{ name: 'new unlabeled open issue', input: { issue, timeline: [] }, output }
	]);
});

test('Pull requests, old issues and filtered labels are skipped', () => {
	const source = { ...taskSource, include_labels: ['bug'], exclude_labels: ['wontfix'] };
	const base = { ...openIssue, labels: [{ name: 'Bug' }] };
	const eligible = planGithubIssueIntake(source, base, []);
	const rejected = [
		{ name: 'pull request', issue: { ...base, pull_request: {} } },
		{ name: 'fractional id', issue: { ...base, id: 1.5 } },
		{ name: 'created before enable', issue: { ...base, created_at: '2025-01-01T00:00:00Z' } },
		{ name: 'missing include label', issue: { ...base, labels: [] } },
		{ name: 'excluded label', issue: { ...base, labels: [{ name: 'bug' }, { name: 'WontFix' }] } }
	];
	for (const { issue } of rejected) {
		expect(planGithubIssueIntake(source, issue, [])).toBeNull();
	}
	record('skips', [
		{ name: 'eligible bug issue', input: { source, issue: base }, output: eligible },
		...rejected.map(({ name, issue }) => ({ name, input: { source, issue }, output: null }))
	]);
});

test('Backfill admits old open issues, and mapped issues ignore filters', () => {
	const source = { ...taskSource, include_labels: ['bug'] };
	const old = {
		...openIssue,
		created_at: '2025-01-01T00:00:00Z',
		updated_at: '2025-01-02T00:00:00Z',
		labels: [{ name: 'bug' }]
	};
	const timeline = [{ id: 9, event: 'closed', created_at: '2025-01-02T00:00:00Z' }];
	const closed = { ...old, state: 'closed' };
	const unlabeled = { ...old, labels: [] };
	const backfill = scopeGithubIssueIntake(source, old, { backfill: true });
	const mapped = scopeGithubIssueIntake(source, unlabeled, { mapped: true });
	const plan = planGithubIssueIntake(source, old, timeline, { backfill: true });
	expect(backfill).toEqual({ historical: true, needsTimeline: false });
	expect(scopeGithubIssueIntake(source, closed, { backfill: true })).toBeNull();
	expect(mapped).toEqual({ historical: true, needsTimeline: true });
	expect(plan).toMatchObject({ events: [], historical: true, autoLaunch: false });
	record('backfill-and-mapped', [
		{ name: 'backfill open old issue', input: { source, issue: old }, output: backfill },
		{ name: 'closed old issue', input: { source, issue: closed }, output: null },
		{ name: 'mapped without labels', input: { source, issue: unlabeled }, output: mapped },
		{ name: 'backfill drops timeline', input: { source, issue: old, timeline }, output: plan }
	]);
});

test('A label present at opening prevents launch; a later one does not', () => {
	const source = { ...taskSource, enabled_at: 0 };
	const issue = {
		...openIssue,
		updated_at: '2026-02-03T00:00:00Z',
		labels: [{ name: 'Later' }]
	};
	const later = [
		{ id: 1, event: 'labeled', created_at: '2026-02-02T00:00:00Z', label: { name: 'Later' } }
	];
	const opening = [{ id: 2, event: 'labeled', created_at: T0, label: { name: 'Later' } }];
	const old = [
		{ id: 3, event: 'unlabeled', created_at: '2026-02-02T00:00:00Z', label: { name: 'Old' } }
	];
	const laterSet = [...labelsAtOpening(issue, later)];
	const openingSet = [...labelsAtOpening(issue, opening)];
	const oldSet = [...labelsAtOpening({ ...issue, labels: [] }, old)];
	expect(laterSet).toEqual([]);
	expect(openingSet).toEqual(['later']);
	expect(oldSet).toEqual(['old']);
	const laterPlan = planGithubIssueIntake(source, issue, later);
	const openingPlan = planGithubIssueIntake(source, issue, opening);
	expect(laterPlan?.autoLaunch).toBe(true);
	expect(openingPlan?.autoLaunch).toBe(false);
	record('labels-at-opening-block-launch', [
		{ name: 'later label', input: { issue, timeline: later }, output: laterSet },
		{ name: 'label at opening', input: { issue, timeline: opening }, output: openingSet },
		{
			name: 'unlabeled before opening',
			input: { issue: { ...issue, labels: [] }, timeline: old },
			output: oldSet
		},
		{ name: 'plan, later label', input: { source, issue, timeline: later }, output: laterPlan },
		{
			name: 'plan, opening label',
			input: { source, issue, timeline: opening },
			output: openingPlan
		}
	]);
});

test('Tracked, closed or non-task issues never launch', () => {
	const source = { ...taskSource, enabled_at: 0 };
	const issue = { ...openIssue, title: 'x'.repeat(400) };
	const tracked = { ...issue, labels: [{ name: 'Tracked' }] };
	const trackedTimeline = [
		{ id: 1, event: 'labeled', created_at: '2026-02-02T00:00:00Z', label: { name: 'Tracked' } }
	];
	const closed = { ...issue, state: 'closed' };
	const planSource = { ...source, kind: 'plan' };
	const noAutoSource = { ...source, auto_launch: undefined };
	const plain = planGithubIssueIntake(source, issue, []);
	const trackedPlan = planGithubIssueIntake(source, tracked, trackedTimeline);
	const closedPlan = planGithubIssueIntake(source, closed, []);
	const planPlan = planGithubIssueIntake(planSource, issue, []);
	const noAutoPlan = planGithubIssueIntake(noAutoSource, issue, []);
	for (const plan of [trackedPlan, closedPlan, planPlan, noAutoPlan]) {
		expect(plan?.autoLaunch).toBe(false);
		expect(plan?.syncBack).toBe(false);
	}
	expect(plain?.title).toBe(`o/r #1: ${'x'.repeat(300)}`);
	record('tracked-or-nontask-no-launch', [
		{
			name: 'tracked label',
			input: { source, issue: tracked, timeline: trackedTimeline },
			output: trackedPlan
		},
		{ name: 'closed issue', input: { source, issue: closed, timeline: [] }, output: closedPlan },
		{
			name: 'plan source kind',
			input: { source: planSource, issue, timeline: [] },
			output: planPlan
		},
		{
			name: 'no auto launch',
			input: { source: noAutoSource, issue, timeline: [] },
			output: noAutoPlan
		},
		{ name: 'long title capped', input: { source, issue, timeline: [] }, output: plain }
	]);
});

test('Only closed and reopened events with ids and valid times become state events', () => {
	const source = { ...taskSource, auto_launch: undefined, enabled_at: 0 };
	const issue = { ...openIssue, updated_at: '2026-02-05T00:00:00Z' };
	const timeline = [
		{ id: 5, event: 'closed', created_at: '2026-02-02T00:00:00Z' },
		{ id: 6, event: 'reopened', created_at: '2026-02-03T00:00:00Z' },
		{ event: 'closed', created_at: '2026-02-03T00:00:00Z' },
		{ id: 7, event: 'closed', created_at: 'bad' },
		{ id: 8, event: 'assigned', created_at: '2026-02-04T00:00:00Z' }
	];
	const result = planGithubIssueIntake(source, issue, timeline);
	expect(result?.events).toEqual([
		{ id: 'state:5', time: Date.parse('2026-02-02T00:00:00Z'), state: 'closed' },
		{ id: 'state:6', time: Date.parse('2026-02-03T00:00:00Z'), state: 'open' }
	]);
	record('state-events', [
		{ name: 'closed and reopened only', input: { source, issue, timeline }, output: result?.events }
	]);
});
