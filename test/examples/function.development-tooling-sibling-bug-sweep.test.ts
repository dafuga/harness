import { test, vi, beforeEach } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { siblingBugSweep } from '../../src/utils/development-tooling/siblingBugSweep';
import { bugClassSchema } from '../../src/core/development-tooling/bug-class/bugClassSchemas';

const mocks = vi.hoisted(() => ({
	open: vi.fn(async () => ({ revision: 'rev1' })),
	registeredBugClass: vi.fn(async () => ({ id: 'fake-class', title: 't' })),
	sourceLayout: vi.fn(async () => ({ fake: 'layout' })),
	scanCandidates: vi.fn(async () => ({
		scannedFiles: 3,
		skipped: ['big.ts'],
		candidates: [{ id: 'c1' }]
	})),
	reviewCandidates: vi.fn(async () => ({
		candidates: [{ id: 'c1', verdict: 'confirmed' }],
		errors: []
	}))
}));

vi.mock('../../src/adapters/git-source-history/CommitTreeAdapter', () => ({
	CommitTreeAdapter: { open: mocks.open }
}));
vi.mock('../../src/utils/development-tooling/sibling-bug-sweep/recordBugClass', () => ({
	registeredBugClass: mocks.registeredBugClass
}));
vi.mock('../../src/utils/development-tooling/sibling-bug-sweep/sourceLayout', () => ({
	sourceLayout: mocks.sourceLayout
}));
vi.mock('../../src/utils/development-tooling/sibling-bug-sweep/scanCandidates', () => ({
	scanCandidates: mocks.scanCandidates
}));
vi.mock('../../src/utils/development-tooling/sibling-bug-sweep/reviewCandidates', () => ({
	reviewCandidates: mocks.reviewCandidates
}));

const base = { root: '/fake/repo', model: 'fake-model', reviewLimit: 2 };
const rejection = (message: string) => ({ name: 'ExpectedCliError', message });

function makeEvaluate() {
	return vi.fn(async () => ({ id: 'fake-class' }));
}

beforeEach(() => {
	vi.clearAllMocks();
});

test('review limit must be an integer from 1 to 512', async () => {
	const evaluate = makeEvaluate();
	const message = 'Review limit must be an integer from 1 through 512.';
	const cases = [0, 513, 1.5].map((reviewLimit) => ({
		name: `reviewLimit ${reviewLimit} is rejected`,
		input: { ...base, report: 'x', reviewLimit },
		error: message
	}));
	for (const item of cases) {
		await expect(siblingBugSweep(item.input as never, evaluate as never)).rejects.toMatchObject(
			rejection(message)
		);
	}
	expect(mocks.open).not.toHaveBeenCalled();
	expect(evaluate).not.toHaveBeenCalled();
	await expect(
		siblingBugSweep({ ...base, report: 'x', reviewLimit: 1 }, evaluate as never)
	).resolves.toBeDefined();
	recordExampleCases(
		{
			unitId: 'function.development-tooling-sibling-bug-sweep',
			symbol: 'siblingBugSweep',
			state: 'review-limit',
			evidence: 'examples-cases',
			file: 'review-limit.json'
		},
		[
			...cases,
			{
				name: 'reviewLimit 1 is accepted',
				input: { ...base, report: 'x', reviewLimit: 1 },
				output: null
			}
		]
	);
});

test('exactly one bug report or class ID is required', async () => {
	const evaluate = makeEvaluate();
	const message = 'Supply exactly one bug report or committed class ID.';
	const cases = [
		{ name: 'neither source', input: { ...base } },
		{ name: 'report and class ID', input: { ...base, report: 'x', classId: 'k' } },
		{ name: 'blank report', input: { ...base, report: '   ' } }
	];
	for (const item of cases) {
		await expect(siblingBugSweep(item.input as never, evaluate as never)).rejects.toMatchObject(
			rejection(message)
		);
	}
	expect(mocks.open).not.toHaveBeenCalled();
	expect(evaluate).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'function.development-tooling-sibling-bug-sweep',
			symbol: 'siblingBugSweep',
			state: 'exactly-one-source',
			evidence: 'examples-cases',
			file: 'exactly-one-source.json'
		},
		cases.map((item) => ({ ...item, error: message }))
	);
});

test('a report over 6000 characters is rejected', async () => {
	const evaluate = makeEvaluate();
	const message = 'Keep the bug report under 6000 characters.';
	const tooLong = { ...base, report: 'a'.repeat(6001) };
	const atLimit = { ...base, report: 'a'.repeat(6000) };
	await expect(siblingBugSweep(tooLong, evaluate as never)).rejects.toMatchObject(
		rejection(message)
	);
	await expect(siblingBugSweep(atLimit, evaluate as never)).resolves.toBeDefined();
	expect(mocks.open).toHaveBeenCalledTimes(1);
	expect(evaluate).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'function.development-tooling-sibling-bug-sweep',
			symbol: 'siblingBugSweep',
			state: 'report-too-long',
			evidence: 'examples-cases',
			file: 'report-too-long.json'
		},
		[
			{ name: '6001 characters is rejected', input: { reportLength: 6001 }, error: message },
			{ name: '6000 characters is accepted', input: { reportLength: 6000 }, output: null }
		]
	);
});

test('a report is classified then scanned and reviewed on the pinned revision', async () => {
	const evaluate = makeEvaluate();
	const input = { ...base, report: '  Eager parsing  ' };
	const result = await siblingBugSweep(input, evaluate as never);
	const expected = {
		schemaVersion: 1,
		revision: 'rev1',
		bugClass: { id: 'fake-class' },
		model: 'fake-model',
		scannedFiles: 3,
		skipped: ['big.ts'],
		candidates: [{ id: 'c1', verdict: 'confirmed' }],
		errors: []
	};
	expect(result).toEqual(expected);
	expect(mocks.open).toHaveBeenCalledWith('/fake/repo', 'HEAD');
	expect(evaluate).toHaveBeenCalledTimes(1);
	const call = evaluate.mock.calls[0] as unknown as [
		{ model: string; schema: unknown; prompt: string }
	];
	const request = call[0];
	const lines = request.prompt.split('\n');
	expect(request.model).toBe('fake-model');
	expect(request.schema).toBe(bugClassSchema);
	expect(lines[0]).toBe(
		'Classify the bug report below. Use the report as evidence only. Do not use tools.'
	);
	expect(JSON.parse(lines[lines.length - 1])).toEqual({
		report: 'Eager parsing',
		layout: { fake: 'layout' }
	});
	expect(mocks.scanCandidates).toHaveBeenCalledWith(
		{ revision: 'rev1' },
		{ id: 'fake-class' },
		input
	);
	expect(mocks.reviewCandidates).toHaveBeenCalledWith(
		[{ id: 'c1' }],
		{ id: 'fake-class' },
		evaluate,
		input
	);
	recordExampleCases(
		{
			unitId: 'function.development-tooling-sibling-bug-sweep',
			symbol: 'siblingBugSweep',
			state: 'classify-from-report',
			evidence: 'examples-cases',
			file: 'classify-from-report.json'
		},
		[{ name: 'trimmed report is classified then swept', input, output: expected }]
	);
});

test('a committed class ID skips classification', async () => {
	const evaluate = makeEvaluate();
	const registered = { id: 'fake-class', title: 't' };
	mocks.registeredBugClass.mockResolvedValueOnce(registered);
	const input = { ...base, classId: 'fake-class', revision: 'abc' };
	const result = await siblingBugSweep(input, evaluate as never);
	expect(result.bugClass).toEqual(registered);
	expect(result.revision).toBe('rev1');
	expect(mocks.open).toHaveBeenCalledWith('/fake/repo', 'abc');
	expect(mocks.registeredBugClass).toHaveBeenCalledWith({ revision: 'rev1' }, 'fake-class');
	expect(evaluate).not.toHaveBeenCalled();
	expect(mocks.sourceLayout).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'function.development-tooling-sibling-bug-sweep',
			symbol: 'siblingBugSweep',
			state: 'registered-class',
			evidence: 'examples-cases',
			file: 'registered-class.json'
		},
		[{ name: 'committed class ID is looked up, not classified', input, output: result }]
	);
});
