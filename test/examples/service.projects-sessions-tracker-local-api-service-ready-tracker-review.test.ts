import { createHash } from 'node:crypto';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readyTrackerReview as readyTrackerReviewUnit } from '../../src/services/projects-sessions/tracker-local-api-service/readyTrackerReview';
import { readTrackerAttachment } from '../../src/utils/projects-sessions/storedTrackerAttachments';
import type { TrackerStage } from '../../src/utils/projects-sessions/trackerPlanning.types';

const unitId = 'service.projects-sessions-tracker-local-api-service-ready-tracker-review';
const readyTrackerReview = (
	...args: Parameters<typeof readyTrackerReviewUnit>
): Record<string, unknown> => readyTrackerReviewUnit(...args) as Record<string, unknown>;

const base: Record<string, unknown> = {
	kind: 'plan',
	status: 'open',
	needs_daniel: 0,
	resolved: 0,
	question: null,
	next_step: null,
	sensitive: '0',
	chief_answer: null
};

const planArtifact = JSON.stringify({
	summary: 'Ship it',
	pages: [
		{
			name: 'Home',
			states: { empty: 'No rows' },
			links: [{ label: 'Mock', url: 'https://example.test/m' }]
		}
	],
	links: [{ label: 'Doc', url: 'https://example.test/d' }]
});

function withItem(overrides: Record<string, unknown> = {}) {
	return { ...base, ...overrides } as never;
}

function version(artifact: string): string {
	return createHash('sha256').update(artifact).digest('hex').slice(0, 12);
}

function designUrl(name: string): string {
	return `https://github.com/acme/app/tree/${'a'.repeat(40)}/designs/${name}`;
}

/** Records the named cases for one state as this unit's function-invocations trace. */
function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId,
			symbol: 'readyTrackerReview',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

const planOptions = [
	{ label: 'Approve', effect: 'Records approval for this version.', recommended: true },
	{ label: 'Request changes', effect: 'Returns feedback on this item.' }
];

test('plan review raises a plan decision with a Plan document', () => {
	const r = readyTrackerReview(withItem(), 'detail', planArtifact);
	expect(r).toMatchObject({
		question: `Review the plan (${version(planArtifact)})?`,
		needs_daniel: 1,
		resolved: 0,
		confirm: null,
		answer_option: null,
		chief_review: null,
		chief_answer: null
	});
	expect(JSON.parse(r.options as string)).toEqual(planOptions);
	const attachments = JSON.parse(r.attachments as string) as Array<Record<string, unknown>>;
	expect(attachments).toHaveLength(1);
	expect(attachments[0]).toMatchObject({ kind: 'doc', title: 'Plan' });
	expect(attachments[0]).toHaveProperty('id');
	expect(attachments[0]).toHaveProperty('bytes');
	expect(r).not.toHaveProperty('answer');
	const document = readTrackerAttachment(r, attachments[0]?.id as string);
	expect(document?.markdown).toBe(
		'# Plan\n\nShip it\n\n## Home\n- **empty**: No rows\n- [Mock](https://example.test/m)\n\n- [Doc](https://example.test/d)'
	);
	record('plan-review', [
		{
			name: 'plan summary raises plan review',
			input: planArtifact,
			output: { question: r.question }
		}
	]);
});

test('design review dedupes pinned design links and caps them at three', () => {
	const artifact = JSON.stringify({
		links: [
			designUrl('one'),
			designUrl('one'),
			'https://example.test/x',
			designUrl('two'),
			designUrl('three'),
			designUrl('four')
		].map((url) => ({ label: 'l', url }))
	});
	const r = readyTrackerReview(withItem({ kind: 'task' }), 'design', artifact);
	expect(r.question).toBe(`Review the design (${version(artifact)})?`);
	const attachments = JSON.parse(r.attachments as string) as Array<Record<string, unknown>>;
	expect(attachments.map(({ kind, title, url, bytes }) => [kind, title, url, bytes])).toEqual([
		['design', 'one', designUrl('one'), 0],
		['design', 'two', designUrl('two'), 0],
		['design', 'three', designUrl('three'), 0]
	]);
	expect(r.attachment_docs).toBeNull();
	record('design-review', [
		{
			name: 'pinned design links capped at three',
			input: artifact,
			output: { question: r.question }
		}
	]);
});

test('ineligible stage or item returns an empty object', () => {
	const stages: Array<[string, TrackerStage, Record<string, unknown>, string | null]> = [
		['idea stage', 'idea', {}, planArtifact],
		['goal kind', 'detail', { kind: 'goal' }, planArtifact],
		['next step set', 'detail', { next_step: 'x' }, planArtifact],
		['sensitive item', 'detail', { sensitive: '1' }, planArtifact],
		['done status', 'detail', { status: 'done' }, planArtifact],
		['ignored status', 'detail', { status: 'ignored' }, planArtifact],
		['null artifact', 'detail', {}, null]
	];
	const cases = stages.map(([name, stage, overrides, artifact]) => {
		const output = readyTrackerReview(withItem(overrides), stage, artifact);
		expect(output).toEqual({});
		return { name, input: { stage, overrides }, output };
	});
	record('ineligible-items', cases);
});

test('an open unrelated ask is kept and an older delivery review is replaced', () => {
	const unrelated = withItem({ needs_daniel: 1, resolved: 0, question: 'Which colour?' });
	expect(readyTrackerReview(unrelated, 'detail', planArtifact)).toEqual({});
	const stale = withItem({
		needs_daniel: 1,
		resolved: 0,
		question: 'Review the plan (000000000000)?'
	});
	const replaced = readyTrackerReview(stale, 'detail', planArtifact);
	expect(replaced.question).toBe(`Review the plan (${version(planArtifact)})?`);
	const resolved = withItem({ needs_daniel: 1, resolved: 1, question: 'Which colour?' });
	expect(readyTrackerReview(resolved, 'detail', planArtifact).question).toBe(
		`Review the plan (${version(planArtifact)})?`
	);
	record('unrelated-ask-kept', [
		{ name: 'open unrelated ask kept', input: 'Which colour?', output: {} },
		{
			name: 'older delivery review replaced',
			input: 'Review the plan (000000000000)?',
			output: replaced.question
		},
		{ name: 'resolved unrelated ask replaced', input: 'Which colour?', output: 'Which colour?' }
	]);
});

test('no deliverable returns an empty object', () => {
	const task = readyTrackerReview(withItem({ kind: 'task' }), 'detail', planArtifact);
	const summaryless = readyTrackerReview(withItem(), 'detail', JSON.stringify({ pages: [] }));
	expect(task).toEqual({});
	expect(summaryless).toEqual({});
	record('no-attachments', [
		{ name: 'task kind without design links', input: planArtifact, output: task },
		{ name: 'plan without summary', input: '{"pages":[]}', output: summaryless }
	]);
});

test('republishing the same artifact and question does nothing', () => {
	const question = `Review the plan (${version(planArtifact)})?`;
	const unchanged = withItem({ planning_artifact_detail: planArtifact, question });
	expect(readyTrackerReview(unchanged, 'detail', planArtifact)).toEqual({});
	const fresh = readyTrackerReview(
		withItem({ planning_artifact_detail: planArtifact, question: null }),
		'detail',
		planArtifact
	);
	expect(fresh.question).toBe(question);
	record('unchanged-version', [
		{ name: 'same artifact and question', input: question, output: {} },
		{ name: 'same artifact without question', input: 'question null', output: { question } }
	]);
});

test('a previous chief answer also clears the answer fields', () => {
	const r = readyTrackerReview(withItem({ chief_answer: 'ok' }), 'detail', planArtifact);
	expect(r).toMatchObject({
		answer: null,
		answered_at: null,
		answered_by: null,
		chief_answer: null
	});
	record('clears-old-chief-answer', [
		{ name: 'previous chief answer cleared', input: 'ok', output: r }
	]);
});
