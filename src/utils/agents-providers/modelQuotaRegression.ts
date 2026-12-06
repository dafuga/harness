import type { QuotaIntervalTokens, QuotaLogSample, QuotaWeightFit } from './modelRunSignals.types';

const SAMPLE_LINE =
	/^(\d{4}-\d{2}-\d{2}T[^\s]+)\s+([a-z0-9_-]+).*?(?:weekly[_-]?left|weekly)\s*[=:]\s*(\d+(?:\.\d+)?)%/i;

/** Parse 30-min quota-log.txt samples (ISO timestamp, provider, weekly % remaining). */
export function parseQuotaLog(text: string): QuotaLogSample[] {
	const samples: QuotaLogSample[] = [];
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim();
		if (!line || line.startsWith('#')) continue;
		const match = SAMPLE_LINE.exec(line);
		if (!match) continue;
		const at = Date.parse(match[1]);
		const weeklyPctLeft = Number(match[3]);
		if (Number.isFinite(at) && Number.isFinite(weeklyPctLeft)) {
			samples.push({ at, provider: match[2].toLowerCase(), weeklyPctLeft });
		}
	}
	return samples.sort((a, b) => a.at - b.at);
}

interface RegressionRow {
	drop: number;
	tokens: Readonly<Record<string, number | undefined>>;
}

function buildRegressionRows(
	samples: readonly QuotaLogSample[],
	intervals: readonly QuotaIntervalTokens[]
): RegressionRow[] {
	const rows: RegressionRow[] = [];
	for (let i = 1; i < samples.length; i++) {
		const prev = samples[i - 1];
		const curr = samples[i];
		if (curr.provider !== prev.provider) continue;
		const drop = prev.weeklyPctLeft - curr.weeklyPctLeft;
		// Ignore weekly resets (negative drop) and zero-change intervals.
		if (drop <= 0) continue;
		const matching = intervals.find(
			(iv) => iv.start <= prev.at + 60_000 && iv.end >= curr.at - 60_000
		);
		if (!matching) continue;
		const total = Object.values(matching.tokensByModel).reduce<number>(
			(sum, n) => sum + (n ?? 0),
			0
		);
		if (total > 0) rows.push({ drop, tokens: matching.tokensByModel });
	}
	return rows;
}

function dotWithout(row: readonly number[], weights: readonly number[], skip: number): number {
	let sum = 0;
	for (let k = 0; k < weights.length; k++) {
		if (k !== skip) sum += row[k] * weights[k];
	}
	return sum;
}

function updateWeight(
	x: readonly (readonly number[])[],
	y: readonly number[],
	weights: readonly number[],
	j: number
): number {
	let num = 0;
	let den = 1e-3;
	for (let i = 0; i < x.length; i++) {
		const xij = x[i][j];
		if (xij === 0) continue;
		num += xij * (y[i] - dotWithout(x[i], weights, j));
		den += xij * xij;
	}
	return Math.max(0, num / den);
}

/** Solve non-negative ridge regression via projected coordinate descent (% per 1M tokens). */
function solveNonNegativeWeights(
	rows: readonly RegressionRow[],
	models: readonly string[]
): number[] {
	const weights = new Array<number>(models.length).fill(1);
	const x = rows.map((row) => models.map((model) => (row.tokens[model] ?? 0) / 1_000_000));
	const y = rows.map((row) => row.drop);

	for (let iter = 0; iter < 120; iter++) {
		for (let j = 0; j < models.length; j++) {
			weights[j] = updateWeight(x, y, weights, j);
		}
	}
	return weights;
}

function computeR2(
	rows: readonly RegressionRow[],
	models: readonly string[],
	weights: readonly number[]
): number | null {
	if (rows.length < 2) return null;
	const meanY = rows.reduce((sum, r) => sum + r.drop, 0) / rows.length;
	let ssTot = 0;
	let ssRes = 0;
	for (const row of rows) {
		let pred = 0;
		for (let j = 0; j < models.length; j++) {
			pred += ((row.tokens[models[j]] ?? 0) / 1_000_000) * weights[j];
		}
		ssTot += (row.drop - meanY) ** 2;
		ssRes += (row.drop - pred) ** 2;
	}
	return ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : null;
}

/** Fit per-model weekly-% quota weights from quota-log intervals and per-model tokens. */
export function fitQuotaWeights(
	samples: readonly QuotaLogSample[],
	intervals: readonly QuotaIntervalTokens[]
): QuotaWeightFit {
	const limitations = ['Quota log rounds weekly % to whole integers (step rounding noise).'];
	const rows = buildRegressionRows(samples, intervals);
	if (!rows.length) {
		limitations.push('No overlapping quota-drop intervals with recorded model tokens yet.');
		return { weights: {}, intervalsUsed: 0, r2: null, limitations };
	}
	const modelSet = new Set<string>();
	for (const row of rows) {
		for (const [model, count] of Object.entries(row.tokens)) {
			if ((count ?? 0) > 0) modelSet.add(model);
		}
	}
	const models = [...modelSet].sort();
	const solved = solveNonNegativeWeights(rows, models);
	const weights: Record<string, number> = {};
	models.forEach((model, idx) => {
		weights[model] = Number(solved[idx].toFixed(4));
	});
	if (rows.length < 5) {
		limitations.push(
			`Only ${rows.length} quota interval(s) matched; weight estimates are preliminary.`
		);
	}
	return {
		weights,
		intervalsUsed: rows.length,
		r2: computeR2(rows, models, solved),
		limitations
	};
}
