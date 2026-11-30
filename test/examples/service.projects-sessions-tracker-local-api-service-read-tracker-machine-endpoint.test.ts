import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readTrackerMachineEndpoint } from '../../src/services/projects-sessions/tracker-local-api-service/readTrackerMachineEndpoint';

const unitId = 'service.projects-sessions-tracker-local-api-service-read-tracker-machine-endpoint';
const symbol = 'readTrackerMachineEndpoint';

const row = {
	node: 'daniel-primary-mbp',
	role: 'primary',
	status: 'offline',
	reasons: ['never reported a sample'],
	age_s: null,
	sample: null
};

type Cases = Parameters<typeof recordExampleCases>[1];

function makeMachines() {
	return {
		rows: vi.fn(() => [row]),
		history: vi.fn(() => [{ at: 'x' }]),
		place: vi.fn(() => ({ recommended: 'x' }))
	};
}

type Machines = ReturnType<typeof makeMachines>;

function read(path: string[], query: Record<string, string>, machines: Machines | undefined) {
	return readTrackerMachineEndpoint(path, query, machines as never);
}

function record(state: string, cases: Cases) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('GET machines returns one summary per row', () => {
	const machines = makeMachines();
	const result = read(['machines'], {}, machines);
	expect(result).toEqual({
		status: 200,
		body: [
			{
				node: 'daniel-primary-mbp',
				role: 'primary',
				status: 'offline',
				reasons: ['never reported a sample'],
				age_s: null,
				remote_runs: undefined,
				remote_run_refs: undefined
			}
		]
	});
	record('lists-machine-summaries', [
		{ name: 'machines lists one summary per row', input: { path: ['machines'] }, output: result }
	]);
});

test('GET machines/name returns the row and its history', () => {
	const machines = makeMachines();
	const result = read(['machines', 'daniel-primary-mbp'], {}, machines);
	expect(result).toMatchObject({
		status: 200,
		body: { node: 'daniel-primary-mbp', sample: null, history: [{ at: 'x' }] }
	});
	expect(machines.history).toHaveBeenCalledWith('daniel-primary-mbp', 24);
	const longer = read(['machines', 'daniel-primary-mbp'], { hours: '48' }, machines);
	expect(machines.history).toHaveBeenLastCalledWith('daniel-primary-mbp', 48);
	record('returns-detail-with-history', [
		{
			name: 'detail returns history for 24 hours',
			input: { path: ['machines', 'daniel-primary-mbp'] },
			output: result
		},
		{ name: 'detail accepts hours 48', input: { hours: '48' }, output: longer }
	]);
});

test('Invalid hours give 400 and an unknown name gives 404', () => {
	const machines = makeMachines();
	const cases: Cases = [];
	for (const hours of ['0', '-1', 'abc', '169']) {
		const result = read(['machines', 'daniel-primary-mbp'], { hours }, machines);
		expect(result).toEqual({
			status: 400,
			body: { error: 'hours must be more than 0 and at most 168' }
		});
		cases.push({ name: `hours ${hours} is rejected`, input: { hours }, output: result });
	}
	const accepted = read(['machines', 'daniel-primary-mbp'], { hours: '168' }, machines);
	expect(accepted).toMatchObject({ status: 200 });
	cases.push({ name: 'hours 168 is accepted', input: { hours: '168' }, output: accepted });
	const ghost = read(['machines', 'ghost'], {}, machines);
	expect(ghost).toEqual({ status: 404, body: { error: 'no computer named ghost' } });
	cases.push({
		name: 'unknown computer ghost is not found',
		input: { name: 'ghost' },
		output: ghost
	});
	record('rejects-bad-hours-and-unknown-computer', cases);
});

test('GET place checks kind and needs-ram then calls place', () => {
	const machines = makeMachines();
	const cases: Cases = [];
	const badKind = read(['place'], { kind: 'nope' }, machines);
	expect(badKind).toEqual({
		status: 400,
		body: { error: 'kind must be one of codex, claude, browser-tests, build, general' }
	});
	cases.push({ name: 'unknown kind is rejected', input: { kind: 'nope' }, output: badKind });
	for (const needsRam of ['0', '1025', 'abc']) {
		const result = read(['place'], { 'needs-ram': needsRam }, machines);
		expect(result).toEqual({ status: 400, body: { error: 'needs-ram must be a number of GB' } });
		cases.push({
			name: `needs-ram ${needsRam} is rejected`,
			input: { 'needs-ram': needsRam },
			output: result
		});
	}
	const placed = read(['place'], { kind: 'build', 'needs-ram': '8' }, machines);
	expect(placed).toEqual({ status: 200, body: { recommended: 'x' } });
	expect(machines.place).toHaveBeenCalledWith({ kind: 'build', needsRamGB: 8 });
	cases.push({
		name: 'build with 8 GB calls place',
		input: { kind: 'build', 'needs-ram': '8' },
		output: placed
	});
	const defaults = read(['place'], {}, machines);
	expect(machines.place).toHaveBeenLastCalledWith({ kind: 'general', needsRamGB: undefined });
	cases.push({ name: 'empty query places general work', input: {}, output: defaults });
	record('place-validates-kind-and-ram', cases);
});

test('Missing service, extra segments and unknown roots return undefined', () => {
	const machines = makeMachines();
	const cases: Cases = [
		{
			name: 'no machine service returns undefined',
			input: { path: ['machines'] },
			output: read(['machines'], {}, undefined)
		},
		{
			name: 'extra segments return undefined',
			input: { path: ['machines', 'a', 'b'] },
			output: read(['machines', 'a', 'b'], {}, machines)
		},
		{
			name: 'place with a name returns undefined',
			input: { path: ['place', 'x'] },
			output: read(['place', 'x'], {}, machines)
		},
		{
			name: 'unknown root returns undefined',
			input: { path: ['items'] },
			output: read(['items'], {}, machines)
		}
	];
	expect(read(['machines'], {}, undefined)).toBeUndefined();
	expect(read(['machines', 'a', 'b'], {}, machines)).toBeUndefined();
	expect(read(['place', 'x'], {}, machines)).toBeUndefined();
	expect(read(['items'], {}, machines)).toBeUndefined();
	record('other-paths-are-not-handled', cases);
});
