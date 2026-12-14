// @harness-uid u_vk2mlylgur
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
	MuseModelPricing,
	MuseSpendCapOptions,
	MuseSpendCapTrackerLike,
	MuseSpendStatus,
	MuseTokenUsage
} from './MuseMeta.types';

/** Default hard monthly spend cap on the Meta Model API account ($10). */
export const DEFAULT_MUSE_META_CAP_USD = 10;

/** Warn once cumulative Meta Model API spend crosses 80% of the cap ($8 of $10). */
export const MUSE_CAP_WARNING_RATIO = 0.8;

/** Normal pay-as-you-go pricing from the tw577b primary-source lookup (USD per 1M tokens). */
export const MUSE_MODEL_PRICING: Readonly<Record<string, MuseModelPricing>> = {
	'muse-ember-1.1': {
		inputPerMillionUsd: 0.07,
		cachedInputPerMillionUsd: 0.002,
		outputPerMillionUsd: 0.35
	},
	'muse-spark-1.1': {
		inputPerMillionUsd: 1.25,
		cachedInputPerMillionUsd: 0.15,
		outputPerMillionUsd: 4.25
	}
};

/** Compute USD cost for a Muse model call from its token usage. */
export function estimateMuseCostUsd(model: string, usage: MuseTokenUsage): number {
	const rates = MUSE_MODEL_PRICING[model] ?? MUSE_MODEL_PRICING['muse-ember-1.1'];
	const cached = Math.max(0, Math.min(usage.cachedInputTokens ?? 0, usage.inputTokens));
	const uncached = Math.max(0, usage.inputTokens - cached);
	const output = Math.max(0, usage.outputTokens);
	const usd =
		(uncached * rates.inputPerMillionUsd +
			cached * rates.cachedInputPerMillionUsd +
			output * rates.outputPerMillionUsd) /
		1_000_000;
	return Number(usd.toFixed(8));
}

function readPersistedSpend(ledgerPath?: string): number {
	if (!ledgerPath || !existsSync(ledgerPath)) return 0;
	try {
		const parsed = JSON.parse(readFileSync(ledgerPath, 'utf8')) as { spentUsd?: unknown };
		return typeof parsed.spentUsd === 'number' && Number.isFinite(parsed.spentUsd)
			? Math.max(0, parsed.spentUsd)
			: 0;
	} catch {
		return 0;
	}
}

function writePersistedSpend(ledgerPath: string | undefined, spentUsd: number): void {
	if (!ledgerPath) return;
	mkdirSync(dirname(ledgerPath), { recursive: true });
	writeFileSync(
		ledgerPath,
		`${JSON.stringify({ spentUsd: Number(spentUsd.toFixed(8)), updatedAt: new Date().toISOString() }, null, '\t')}\n`
	);
}

/** Tracks cumulative Meta Model API spend against the $10 cap, refusing calls once reached. */
export class MuseSpendCapTracker implements MuseSpendCapTrackerLike {
	private readonly capUsd: number;
	private readonly warningRatio: number;
	private readonly ledgerPath?: string;
	private spentUsd: number;

	constructor(options: MuseSpendCapOptions = {}) {
		this.capUsd = options.capUsd ?? DEFAULT_MUSE_META_CAP_USD;
		this.warningRatio = options.warningRatio ?? MUSE_CAP_WARNING_RATIO;
		this.ledgerPath = options.ledgerPath;
		this.spentUsd = readPersistedSpend(this.ledgerPath);
	}

	status(): MuseSpendStatus {
		const remainingUsd = Math.max(0, Number((this.capUsd - this.spentUsd).toFixed(8)));
		const warningThresholdUsd = Number((this.capUsd * this.warningRatio).toFixed(8));
		return {
			spentUsd: Number(this.spentUsd.toFixed(8)),
			capUsd: this.capUsd,
			remainingUsd,
			warningThresholdUsd,
			capWarning: this.spentUsd >= warningThresholdUsd,
			capReached: this.spentUsd >= this.capUsd
		};
	}

	assertCanSpend(estimatedUsd = 0): MuseSpendStatus {
		const current = this.status();
		if (current.capReached || current.spentUsd + Math.max(0, estimatedUsd) > this.capUsd) {
			throw Object.assign(
				new Error(
					`E_MUSE_CAP_REACHED: Meta Model API spend ($${current.spentUsd.toFixed(4)}) would exceed the $${this.capUsd.toFixed(2)} cap.`
				),
				{ code: 'E_MUSE_CAP_REACHED' }
			);
		}
		return current;
	}

	recordSpend(costUsd: number): MuseSpendStatus {
		if (Number.isFinite(costUsd) && costUsd > 0) {
			this.spentUsd = Number((this.spentUsd + costUsd).toFixed(8));
			writePersistedSpend(this.ledgerPath, this.spentUsd);
		}
		return this.status();
	}
}
