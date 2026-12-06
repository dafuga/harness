import { execFileSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { estimateApiCost } from '../src/services/agents-providers/module-task-analytics-service/modelRunPricing';

const helper = new URL('../scripts/model-metrics', import.meta.url);
const regression = new URL('./model-metrics.test.py', import.meta.url);
const million = 1_000_000;

test('the executable model metrics helper passes its offline regression', () => {
	accessSync(helper, constants.X_OK);
	execFileSync('python3', [fileURLToPath(regression)], {
		stdio: 'pipe',
		timeout: 10_000
	});
});

test('model metrics prices match the repo rate card for every model it also prices', () => {
	const table = JSON.parse(
		execFileSync('python3', [fileURLToPath(helper), '--prices'], {
			encoding: 'utf8',
			timeout: 10_000
		})
	) as Record<string, [number, number, number, number]>;
	const compared: string[] = [];
	for (const [model, [input, cacheRead, cacheWrite, output]] of Object.entries(table)) {
		const cost = (inputTokens: number, outputTokens: number, read = 0, write = 0) =>
			estimateApiCost(model, {
				inputTokens,
				outputTokens,
				cacheReadTokens: read,
				cacheWriteTokens: write,
				cacheWriteLongTokens: 0,
				reportedCostUsd: null
			}).minimumUsd;
		if (cost(1, 0) === null) continue;
		compared.push(model);
		expect(cost(million, 0), `${model} input`).toBeCloseTo(input, 9);
		expect(cost(million, 0, million), `${model} cache read`).toBeCloseTo(cacheRead, 9);
		expect(cost(million, 0, 0, million), `${model} cache write`).toBeCloseTo(cacheWrite, 9);
		expect(cost(0, million), `${model} output`).toBeCloseTo(output, 9);
	}
	expect(compared).toEqual(expect.arrayContaining(['claude-opus-5-5', 'claude-sonnet-5-5']));
});
