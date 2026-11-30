import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { extendTrackerSlowRequest } from '../../src/services/projects-sessions/tracker-node-service/extendTrackerSlowRequest';

const UNIT = 'service.projects-sessions-tracker-node-service-extend-tracker-slow-request';
const SYMBOL = 'extendTrackerSlowRequest';

function makeServer() {
	return { timeout: vi.fn() } as unknown as Bun.Server<undefined>;
}

test('A coordination claim extends the timeout to 50', () => {
	const server = makeServer();
	const request = new Request('http://127.0.0.1:1234/coordination/claim');
	extendTrackerSlowRequest(request, server);
	expect(server.timeout).toHaveBeenCalledTimes(1);
	expect(server.timeout).toHaveBeenCalledWith(request, 50);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'claim-path-gets-50-seconds',
			evidence: 'examples-cases',
			file: 'claim-path-gets-50-seconds.json'
		},
		[
			{
				name: 'coordination claim sets timeout to 50',
				input: 'http://127.0.0.1:1234/coordination/claim',
				output: 50
			}
		]
	);
});

test('Adapter run and add paths extend the timeout to 120', () => {
	const runServer = makeServer();
	const runRequest = new Request('http://h/api/adapters/run');
	extendTrackerSlowRequest(runRequest, runServer);
	expect(runServer.timeout).toHaveBeenCalledTimes(1);
	expect(runServer.timeout).toHaveBeenCalledWith(runRequest, 120);

	const addServer = makeServer();
	const addRequest = new Request('http://h/adapters/add');
	extendTrackerSlowRequest(addRequest, addServer);
	expect(addServer.timeout).toHaveBeenCalledTimes(1);
	expect(addServer.timeout).toHaveBeenCalledWith(addRequest, 120);

	const otherServer = makeServer();
	extendTrackerSlowRequest(new Request('http://h/adapters/other'), otherServer);
	expect(otherServer.timeout).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'adapter-run-and-add-get-120-seconds',
			evidence: 'examples-cases',
			file: 'adapter-run-and-add-get-120-seconds.json'
		},
		[
			{
				name: 'api adapter run sets timeout to 120',
				input: 'http://h/api/adapters/run',
				output: 120
			},
			{ name: 'adapter add sets timeout to 120', input: 'http://h/adapters/add', output: 120 },
			{
				name: 'other adapter path leaves timeout alone',
				input: 'http://h/adapters/other',
				output: null
			}
		]
	);
});

test('A job test path sets the timeout to 0', () => {
	const server = makeServer();
	const request = new Request('http://h/jobs/abc123/test');
	extendTrackerSlowRequest(request, server);
	expect(server.timeout).toHaveBeenCalledOnce();
	expect(server.timeout).toHaveBeenCalledWith(request, 0);

	const extraServer = makeServer();
	extendTrackerSlowRequest(new Request('http://h/jobs/abc/test/extra'), extraServer);
	expect(extraServer.timeout).not.toHaveBeenCalled();

	const nestedServer = makeServer();
	extendTrackerSlowRequest(new Request('http://h/jobs/a/b/test'), nestedServer);
	expect(nestedServer.timeout).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'job-test-path-disables-the-timeout',
			evidence: 'examples-cases',
			file: 'job-test-path-disables-the-timeout.json'
		},
		[
			{ name: 'job test path sets timeout to 0', input: 'http://h/jobs/abc123/test', output: 0 },
			{
				name: 'job test path with extra segment is ignored',
				input: 'http://h/jobs/abc/test/extra',
				output: null
			},
			{ name: 'nested job path is ignored', input: 'http://h/jobs/a/b/test', output: null }
		]
	);
});

test('Other paths leave the default timeout alone and the query is ignored', () => {
	const itemsServer = makeServer();
	extendTrackerSlowRequest(new Request('http://h/items'), itemsServer);
	expect(itemsServer.timeout).not.toHaveBeenCalled();

	const extraServer = makeServer();
	extendTrackerSlowRequest(new Request('http://h/coordination/claim/extra'), extraServer);
	expect(extraServer.timeout).not.toHaveBeenCalled();

	const queryServer = makeServer();
	const queryRequest = new Request('http://h/coordination/claim?x=1');
	extendTrackerSlowRequest(queryRequest, queryServer);
	expect(queryServer.timeout).toHaveBeenCalledOnce();
	expect(queryServer.timeout).toHaveBeenCalledWith(queryRequest, 50);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'other-paths-and-query-do-not-extend',
			evidence: 'examples-cases',
			file: 'other-paths-and-query-do-not-extend.json'
		},
		[
			{ name: 'items path leaves timeout alone', input: 'http://h/items', output: null },
			{
				name: 'claim with extra segment leaves timeout alone',
				input: 'http://h/coordination/claim/extra',
				output: null
			},
			{
				name: 'claim with query sets timeout to 50',
				input: 'http://h/coordination/claim?x=1',
				output: 50
			}
		]
	);
});
