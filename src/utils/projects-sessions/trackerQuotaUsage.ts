// @harness-uid u_2ccsfmnigz
import type {
	QuotaEscalationEvent,
	QuotaTokens,
	QuotaUsageEvent,
	QuotaUsageTotal,
	QuotaUsageWindow
} from './trackerQuotaUsage.types';

const hour = 3_600_000;
const maxConsumers = 250;

const rates: Readonly<Record<string, QuotaTokens>> = {
	'Claude Fable': { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10 },
	'Claude Opus': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
	'Claude Sonnet': { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
	'Claude Haiku': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
	'Codex Sol': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
	'Codex Terra': { input: 1, output: 5, cacheRead: 0.05, cacheWrite: 1.25 }
};

const modelFamilies = [
	[/^claude-fable(?:-|$)/i, 'Claude Fable'],
	[/^claude(?:-\d+)?-opus(?:-|$)/i, 'Claude Opus'],
	[/^claude(?:-\d+)?-sonnet(?:-|$)/i, 'Claude Sonnet'],
	[/^claude(?:-\d+)?-haiku(?:-|$)/i, 'Claude Haiku'],
	[/^gpt-[\d.]+-sol(?:-|$)/i, 'Codex Sol'],
	[/^gpt-[\d.]+-terra(?:-|$)/i, 'Codex Terra'],
	// Listed by name; no verified list price is recorded, so it gets no share.
	[/^gpt-[\d.]+-luna(?:-|$)/i, 'Codex Luna'],
	[/^gemini-/i, 'Gemini']
] as const;

/** Summarize recorded activity with rolling timestamp cutoffs and API-list-price weights. */
export function trackerQuotaUsage(
	events: readonly QuotaUsageEvent[],
	at: number,
	escalations: readonly QuotaEscalationEvent[] = []
) {
	const unique = new Map<string, QuotaUsageEvent>();
	for (const event of events) {
		const previous = unique.get(event.id);
		if (event.at <= at && (!previous || event.at >= previous.at)) unique.set(event.id, event);
	}
	const recent = recentEscalations(escalations, at);
	return {
		hour: quotaWindow(unique.values(), at - hour),
		day: quotaWindow(unique.values(), at - 24 * hour),
		...(recent.length > 0 && { escalations: recent })
	};
}

function recentEscalations(escalations: readonly QuotaEscalationEvent[], at: number) {
	const cutoff = at - 24 * hour;
	const unique = new Map<string, QuotaEscalationEvent>();
	for (const entry of escalations) {
		if (entry.at <= cutoff || entry.at > at) continue;
		unique.set(`${entry.itemId}:${entry.at}:${entry.runId ?? ''}`, entry);
	}
	return [...unique.values()].sort((a, b) => b.at - a.at).slice(0, 100);
}

function quotaWindow(events: Iterable<QuotaUsageEvent>, cutoff: number): QuotaUsageWindow {
	const models = new Map<string, QuotaUsageWindow['models'][number]>();
	const consumers = new Map<string, QuotaUsageWindow['consumers'][number]>();
	for (const event of events) {
		if (event.at <= cutoff) continue;
		const model =
			modelFamilies.find(([pattern]) => pattern.test(event.model))?.[1] ?? 'Other models';
		const total = usageTotal(event, model);
		const key = event.itemId ?? event.session;
		models.set(model, { model, ...addTotal(total, models.get(model)) });
		consumers.set(key, {
			session: key,
			...(event.itemId && { itemId: event.itemId }),
			...addTotal(total, consumers.get(key))
		});
	}
	return {
		models: [...models.values()].sort(compareUsage),
		consumers: [...consumers.values()].sort(compareUsage).slice(0, maxConsumers),
		...(consumers.size > maxConsumers && { consumerListTruncated: true as const })
	};
}

function usageTotal({ model, tokens }: QuotaUsageEvent, family: string): QuotaUsageTotal {
	const count = tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite;
	const price = rates[family] ?? geminiPrice(model, tokens.input + tokens.cacheRead);
	return {
		tokens: count,
		unpricedTokens: price ? 0 : count,
		weight: price
			? (tokens.input * price.input +
					tokens.output * price.output +
					tokens.cacheRead * price.cacheRead +
					tokens.cacheWrite * price.cacheWrite) /
				1_000_000
			: 0
	};
}

function geminiPrice(model: string, input: number): QuotaTokens | undefined {
	if (!/^gemini-3\.1-pro-preview(?:$|-customtools$)/.test(model)) return undefined;
	return input > 200_000
		? { input: 4, output: 18, cacheRead: 0.4, cacheWrite: 0 }
		: { input: 2, output: 12, cacheRead: 0.2, cacheWrite: 0 };
}

function addTotal(total: QuotaUsageTotal, existing?: QuotaUsageTotal): QuotaUsageTotal {
	if (!existing) return total;
	return {
		tokens: total.tokens + existing.tokens,
		weight: total.weight + existing.weight,
		unpricedTokens: total.unpricedTokens + existing.unpricedTokens
	};
}

function compareUsage(a: QuotaUsageTotal, b: QuotaUsageTotal) {
	return b.weight - a.weight || b.tokens - a.tokens;
}
