import {
	ladderFrom,
	parseTrackerModelSpec
} from '../src/utils/agents-providers/parseTrackerModelSpec';
import { escalationRungs } from '../src/utils/agents-providers/trackerEscalation';
import { execFileSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { estimateApiCost } from '../src/services/agents-providers/module-task-analytics-service/modelRunPricing';

const helper = new URL('../scripts/model-metrics', import.meta.url);
const regressions = [
	'model-metrics-antigravity-usage.test.py',
	'model-metrics-claude-usage.test.py',
	'model-metrics-codex-usage.test.py',
	'model-metrics-main.test.py',
	'model-metrics-report.test.py'
];
const million = 1_000_000;

test('the model metrics helper is executable', () => {
	accessSync(helper, constants.X_OK);
});

test.each(regressions)('%s passes its offline regression', (name) => {
	execFileSync('python3', [fileURLToPath(new URL(`./${name}`, import.meta.url))], {
		env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
		stdio: 'pipe',
		timeout: 20_000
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

test('Tracker launch ladder, escalations and observed Codex pins have standard token prices', () => {
	const ladder = ladderFrom();
	const pins = ['luna', 'gpt-6.3-astra'].map((spec) => parseTrackerModelSpec(spec, ladder));
	for (const { model } of [...ladder, ...escalationRungs(ladder), ...pins]) {
		const quote = estimateApiCost(model, {
			inputTokens: 100,
			outputTokens: 1,
			cacheReadTokens: 0,
			cacheWriteTokens: 0,
			reportedCostUsd: null
		});
		expect(quote.usd, model).toBeGreaterThan(0);
	}
});
