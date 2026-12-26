// @harness-uid u_hv7q7lgmyq
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type { LimitSettings, Settlement } from './reserveLimit.types';

const whole = z.int().positive();
const schema = z
	.strictObject({ defaultLimit: whole, maxLimit: whole, maxPerUse: whole })
	.refine((value) => value.defaultLimit <= value.maxLimit);

const isWhole = (value: unknown, from: number, to: number): value is number =>
	Number.isSafeInteger(value) && (value as number) >= from && (value as number) <= to;

/** Hold before the outside action, settle or refund after it. The store stays the factory's. */
export function reserveLimit(settings: LimitSettings) {
	const { defaultLimit, maxLimit, maxPerUse } = moduleSettings('reserve-limit', schema, settings);
	return {
		/** `null` refuses; only an absent limit takes the default. */
		limit(configured: number | null | undefined): number | null {
			const limit = configured === undefined ? defaultLimit : configured;
			return isWhole(limit, 1, maxLimit) ? limit : null;
		},
		amount: (value: number) => isWhole(value, 1, maxPerUse),
		/** The store really holds it: allowed, and the total covers it without passing the limit. */
		held: (quota: { allowed: boolean; used: number }, amount: number, limit: number) =>
			quota.allowed === true && isWhole(quota.used, amount, limit),
		settle(held: number, actual: number | undefined): Settlement {
			if (actual === undefined || !Number.isFinite(actual) || actual <= 0)
				return { kind: 'unknown-amount' };
			if (actual > maxPerUse) return { kind: 'over-use' };
			const spent = Math.ceil(actual);
			if (spent > held) return { kind: 'over-hold' };
			return { kind: 'settle', spent, unused: held - spent };
		}
	};
}
