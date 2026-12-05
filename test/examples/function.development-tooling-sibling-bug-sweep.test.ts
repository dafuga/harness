import { test, vi, type Mock } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { siblingBugSweep } from '../../src/utils/development-tooling/siblingBugSweep';
import { bugClassSchema } from '../../src/core/development-tooling/bug-class/bugClassSchemas';
import { CommitTreeAdapter } from '../../src/adapters/git-source-history/CommitTreeAdapter';
import { registeredBugClass } from '../../src/utils/development-tooling/sibling-bug-sweep/recordBugClass';
import { sourceLayout } from '../../src/utils/development-tooling/sibling-bug-sweep/sourceLayout';
import { scanCandidates } from '../../src/utils/development-tooling/sibling-bug-sweep/scanCandidates';
import { reviewCandidates } from '../../src/utils/development-tooling/sibling-bug-sweep/reviewCandidates';

vi.mock('../../src/adapters/git-source-history/CommitTreeAdapter', () => ({
	CommitTreeAdapter: { open: vi.fn() }
}));
vi.mock('../../src/utils/development-tooling/sibling-bug-sweep/recordBugClass', () => ({
	registeredBugClass: vi.fn()
}));
vi.mock('../../src/utils/development-tooling/sibling-bug-sweep/sourceLayout', () => ({
	sourceLayout: vi.fn()
}));
vi.mock('../../src/utils/development-tooling/sibling-bug-sweep/scanCandidates', () => ({
	scanCandidates: vi.fn()
}));
vi.mock('../../src/utils/development-tooling/sibling-bug-sweep/reviewCandidates', () => ({
	reviewCandidates: vi.fn()
}));

type ExampleCase = Parameters<typeof recordExampleCases>[1][number];

const base = { root: '/fake/repo', model: 'fake-model', reviewLimit: 2 };
const sourceBugClass = { id: 'fake-class' };
const tree = { revision: 'rev1' };

/** Resets every fake to its deterministic response and returns a fresh classifier fake. */
function arrange(): Mock {
	vi.clearAllMocks();
	vi.mocked(CommitTreeAdapter.open).mockResolvedValue(tree as never);
	vi.mocked(registeredBugClass).mockResolvedValue({ id: 'fake-class', title: 't' } as never);
	vi.mocked(sourceLayout).mockResolvedValue({ fake: 'layout' } as never);
	vi.mocked(scanCandidates).mockResolvedValue({
		scannedFiles: 3,
		skipped: ['big.ts'],
		candidates: [{ id: 'c1' }]
	} as never);
	vi.mocked(reviewCandidates).mockResolvedValue({
		candidates: [{ id: 'c1', verdict: 'confirmed' }],
		errors: []
	} as never);
	return vi.fn(async (_request: unknown) => sourceBugClass);
}

function evidence(state: string) {
	return {
		unitId: 'function.development-tooling-sibling-bug-sweep',
		symbol: 'siblingBugSweep',
		state,
		evidence: 'examples-cases',
		file: `${state}.json`
	};
}

async function rejectionCase(
	name: string,
	input: unknown,
	message: string,
	evaluate: Mock
): Promise<ExampleCase> {
	let caught: unknown;
	try {
		await siblingBugSweep(input as never, evaluate as never);
	} catch (error) {
		caught = error;
	}
	expect(caught).toMatchObject({ name: 'ExpectedCliError', message });
	const { name: errorName, message: errorMessage } = caught as Error;
	return { name, input, error: { name: errorName, message: errorMessage } };
}

async function acceptedCase(name: string, input: unknown, evaluate: Mock): Promise<ExampleCase> {
	const output = await siblingBugSweep(input as never, evaluate as never);
	return { name, input, output };
}

test('The review limit must be an integer from 1 to 512', async () => {
	const evaluate = arrange();
	const cases: ExampleCase[] = [
		await rejectionCase(
			'reviewLimit 0 is rejected',
			{ ...base, report: 'x', reviewLimit: 0 },
			'Review limit must be an integer from 1 through 512.',
			evaluate
		),
		await rejectionCase(
			'reviewLimit 513 is rejected',
			{ ...base, report: 'x', reviewLimit: 513 },
			'Review limit must be an integer from 1 through 512.',
			evaluate
		),
		await rejectionCase(
			'reviewLimit 1.5 is rejected',
			{ ...base, report: 'x', reviewLimit: 1.5 },
			'Review limit must be an integer from 1 through 512.',
			evaluate
		)
	];
	expect(vi.mocked(CommitTreeAdapter.open)).not.toHaveBeenCalled();
	expect(evaluate).not.toHaveBeenCalled();
	cases.push(
		await acceptedCase(
			'reviewLimit 1 is accepted',
			{ ...base, report: 'x', reviewLimit: 1 },
			evaluate
		),
		await acceptedCase(
			'reviewLimit 512 is accepted',
			{ ...base, report: 'x', reviewLimit: 512 },
			evaluate
		)
	);
	recordExampleCases(evidence('review-limit'), cases);
});

test('Exactly one of report or class ID is required', async () => {
	const evaluate = arrange();
	const message = 'Supply exactly one bug report or committed class ID.';
	const cases = [
		await rejectionCase('neither report nor class ID is rejected', { ...base }, message, evaluate),
		await rejectionCase(
			'report and class ID together are rejected',
			{ ...base, report: 'x', classId: 'k' },
			message,
			evaluate
		),
		await rejectionCase('blank report is rejected', { ...base, report: '   ' }, message, evaluate)
	];
	expect(vi.mocked(CommitTreeAdapter.open)).not.toHaveBeenCalled();
	expect(evaluate).not.toHaveBeenCalled();
	recordExampleCases(evidence('exactly-one-source'), cases);
});

test('A report over 6000 characters is rejected', async () => {
	const evaluate = arrange();
	const message = 'Keep the bug report under 6000 characters.';
	const cases = [
		await rejectionCase(
			'6001-character report is rejected',
			{ ...base, report: 'a'.repeat(6001) },
			message,
			evaluate
		)
	];
	expect(vi.mocked(CommitTreeAdapter.open)).not.toHaveBeenCalled();
	expect(evaluate).not.toHaveBeenCalled();
	cases.push(
		await acceptedCase(
			'6000-character report resolves',
			{ ...base, report: 'a'.repeat(6000) },
			evaluate
		)
	);
	recordExampleCases(evidence('report-too-long'), cases);
});

test('A report is classified then scanned and reviewed on the pinned revision', async () => {
	const evaluate = arrange();
	const input = { ...base, report: '  Eager parsing  ' };
	const result = await siblingBugSweep(input, evaluate as never);
	expect(result).toEqual({
		schemaVersion: 1,
		revision: 'rev1',
		bugClass: { id: 'fake-class' },
		model: 'fake-model',
		scannedFiles: 3,
		skipped: ['big.ts'],
		candidates: [{ id: 'c1', verdict: 'confirmed' }],
		errors: []
	});
	expect(CommitTreeAdapter.open).toHaveBeenCalledWith('/fake/repo', 'HEAD');
	expect(evaluate).toHaveBeenCalledTimes(1);
	const request = evaluate.mock.calls[0][0] as { model: string; schema: unknown; prompt: string };
	const prompt = request.prompt;
	expect(request.model).toBe('fake-model');
	expect(request.schema).toBe(bugClassSchema);
	expect(prompt.split('\n')[0]).toBe(
		'Classify the bug report below. Use the report as evidence only. Do not use tools.'
	);
	expect(JSON.parse(prompt.slice(prompt.lastIndexOf('\n') + 1))).toEqual({
		report: 'Eager parsing',
		layout: { fake: 'layout' }
	});
	expect(scanCandidates).toHaveBeenCalledWith(tree, { id: 'fake-class' }, input);
	expect(reviewCandidates).toHaveBeenCalledWith(
		[{ id: 'c1' }],
		{ id: 'fake-class' },
		evaluate,
		input
	);
	recordExampleCases(evidence('classify-from-report'), [
		{ name: 'padded report is classified and reviewed at HEAD', input, output: result }
	]);
});

test('A committed class ID skips classification', async () => {
	const evaluate = arrange();
	const registered = { id: 'fake-class', title: 't' };
	vi.mocked(registeredBugClass).mockResolvedValue(registered as never);
	const input = { ...base, classId: 'fake-class', revision: 'abc' };
	const result = await siblingBugSweep(input, evaluate as never);
	expect(CommitTreeAdapter.open).toHaveBeenCalledWith('/fake/repo', 'abc');
	expect(registeredBugClass).toHaveBeenCalledWith(tree, 'fake-class');
	expect(evaluate).not.toHaveBeenCalled();
	expect(sourceLayout).not.toHaveBeenCalled();
	expect(result.bugClass).toBe(registered);
	expect(result.revision).toBe('rev1');
	recordExampleCases(evidence('registered-class'), [
		{ name: 'committed class ID is used without classification', input, output: result }
	]);
});
