import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerJobEndpoint } from '../../src/services/projects-sessions/tracker-local-api-service/trackerLocalJobs';
import type { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerBoxJobAdmin } from '../../src/services/projects-sessions/tracker-recurring-service/trackerBoxJobAdmin.types';

const unitId = 'service.projects-sessions-tracker-local-api-service-tracker-local-jobs';
const symbol = 'trackerJobEndpoint';

function call(method: string, path: string, body?: string): Request {
	return new Request(`http://x/${path}`, { method, body });
}

/** Injected stubs; the parameters are full repository and admin types, so each is cast once. */
function makeDeps() {
	const items = { resolve: vi.fn((id: string) => ({ id })) };
	const jobs = {
		list: vi.fn(() => ['j']),
		set: vi.fn(() => 'set'),
		remove: vi.fn(() => 'removed'),
		test: vi.fn(() => 'tested')
	};
	const deps = {
		items: items as unknown as TrackerItemReadRepository,
		jobs: jobs as unknown as TrackerBoxJobAdmin
	};
	return { items, jobs, deps };
}

function describeFailure(error: unknown) {
	if (!(error instanceof Error)) return { thrown: String(error) };
	return {
		name: error.name,
		message: error.message,
		status: 'status' in error ? error.status : null
	};
}

test('Throws a 409 error when box jobs are unavailable', async () => {
	const { deps } = makeDeps();
	const run = trackerJobEndpoint(call('GET', 'jobs'), ['jobs'], { items: deps.items });

	await expect(run).rejects.toBeInstanceOf(Error);
	await expect(run).rejects.toMatchObject({
		status: 409,
		message:
			'box jobs run only on the hub, with recurrence enabled by a configured webhook and host effects active'
	});
	const failure = await run.catch((caught: unknown) => caught);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'without-job-admin-throws-409',
			evidence: 'examples-cases',
			file: 'without-job-admin-throws-409.json'
		},
		[
			{
				name: 'GET jobs without a job admin is refused with a 409 error',
				input: { method: 'GET', path: ['jobs'], jobs: null },
				error: describeFailure(failure)
			}
		]
	);
});

test('Routes list, set, remove and test to the job admin', async () => {
	const { items, jobs, deps } = makeDeps();
	const testRequest = call('POST', 'jobs/abc/test');
	const listed = await trackerJobEndpoint(call('GET', 'jobs'), ['jobs'], deps);
	const removed = await trackerJobEndpoint(call('DELETE', 'jobs/abc'), ['jobs', 'abc'], deps);
	const set = await trackerJobEndpoint(
		call('POST', 'jobs/abc', '{"command":"echo hi"}'),
		['jobs', 'abc'],
		deps
	);
	const tested = await trackerJobEndpoint(testRequest, ['jobs', 'abc', 'test'], deps);

	expect(listed).toEqual(['j']);
	expect(removed).toBe('removed');
	expect(jobs.remove).toHaveBeenCalledWith({ id: 'abc' });
	expect(set).toBe('set');
	expect(jobs.set).toHaveBeenCalledWith({ id: 'abc' }, { command: 'echo hi' });
	expect(tested).toBe('tested');
	expect(jobs.test).toHaveBeenCalledWith({ id: 'abc' }, testRequest.signal);
	expect(items.resolve).toHaveBeenCalledWith('abc');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'lists-sets-removes-and-tests-jobs',
			evidence: 'examples-cases',
			file: 'lists-sets-removes-and-tests-jobs.json'
		},
		[
			{
				name: 'GET jobs lists the job admin',
				input: { method: 'GET', path: ['jobs'] },
				output: listed
			},
			{
				name: 'DELETE a job removes it by its resolved item',
				input: { method: 'DELETE', path: ['jobs', 'abc'], resolved: { id: 'abc' } },
				output: removed
			},
			{
				name: 'POST a job sets it from the JSON body',
				input: { method: 'POST', path: ['jobs', 'abc'], body: { command: 'echo hi' } },
				output: set
			},
			{
				name: 'POST a job test runs it with the request signal',
				input: { method: 'POST', path: ['jobs', 'abc', 'test'] },
				output: tested
			}
		]
	);
});

test('Leaves unknown job routes unhandled', async () => {
	const { deps } = makeDeps();
	const probes = [
		{ name: 'GET of one job is not a route', method: 'GET', path: ['jobs', 'abc'] },
		{
			name: 'POST to an unknown verb is not a route',
			method: 'POST',
			path: ['jobs', 'abc', 'run']
		},
		{
			name: 'DELETE with extra segments is not a route',
			method: 'DELETE',
			path: ['jobs', 'abc', 'x', 'y']
		},
		{ name: 'POST without a reference is not a route', method: 'POST', path: ['jobs'] }
	];
	const outputs = await Promise.all(
		probes.map(({ method, path }) => trackerJobEndpoint(call(method, path.join('/')), path, deps))
	);

	expect(outputs).toStrictEqual([undefined, undefined, undefined, undefined]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'unknown-routes-are-unhandled',
			evidence: 'examples-cases',
			file: 'unknown-routes-are-unhandled.json'
		},
		probes.map(({ name, method, path }, index) => ({
			name,
			input: { method, path },
			output: { returned: outputs[index] !== undefined }
		}))
	);
});
