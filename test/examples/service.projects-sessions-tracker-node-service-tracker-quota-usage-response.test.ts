import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerQuotaUsageResponse } from '../../src/services/projects-sessions/tracker-node-service/trackerQuotaUsageResponse';

const unitId = 'service.projects-sessions-tracker-node-service-tracker-quota-usage-response';
const symbol = 'trackerQuotaUsageResponse';
const window = { models: [], consumers: [] };
const usage = { at: 1, sources: ['claude'], hour: window, day: window };

test('reports: valid samples become node and usage reports only', async () => {
	const samples = [{ node: 'node-a.local', at: 'x', runner: {}, quota_usage: usage }];
	const response = trackerQuotaUsageResponse(samples);
	const body = await response.json();
	expect(response.status).toBe(200);
	expect(body).toEqual({ reports: [{ node: 'node-a.local', usage }] });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'reports',
			evidence: 'examples-cases',
			file: 'reports.json'
		},
		[
			{
				name: 'valid sample keeps only node and usage',
				input: samples,
				output: body
			}
		]
	);
});

test('drops-invalid: samples without valid usage or node name are dropped', async () => {
	const samples = [
		{ node: 'a' },
		{ node: 'bad node', quota_usage: usage },
		{ node: 'b', quota_usage: { at: -1 } },
		{ node: 'ok', quota_usage: usage }
	];
	const response = trackerQuotaUsageResponse(samples);
	const body = await response.json();
	expect(response.status).toBe(200);
	expect(body).toEqual({ reports: [{ node: 'ok', usage }] });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'drops-invalid',
			evidence: 'examples-cases',
			file: 'drops-invalid.json'
		},
		[
			{
				name: 'invalid samples are dropped and the valid one is kept',
				input: samples,
				output: body
			}
		]
	);
});

test('empty: no samples gives an empty list', async () => {
	const response = trackerQuotaUsageResponse([]);
	const body = await response.json();
	expect(response.status).toBe(200);
	expect(body).toEqual({ reports: [] });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'empty',
			evidence: 'examples-cases',
			file: 'empty.json'
		},
		[{ name: 'no samples gives an empty report list', input: [], output: body }]
	);
});
