// @harness-uid u_dmrprh2qpw
import type {
	HomeLimit,
	HomeSubscription
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import {
	creditsLabel,
	providerNames,
	quotaProvidersFor,
	staleReading,
	warningFor,
	warningLabel
} from './hubHomePresentation';
import { resetClock } from './hubHomeTime';

export const shortNames = { claude: 'Claude', codex: 'Codex', gemini: 'Gemini' } as const;
const products = {
	claude: 'Anthropic Claude Code subscription',
	codex: 'OpenAI Codex subscription',
	gemini: 'Google Antigravity subscription'
} as const;

function windowName(limit: HomeLimit) {
	if (limit.id === 'session-claude-gpt') return '5h Claude and GPT';
	if (limit.id === 'weekly' && limit.label === 'Weekly · Gemini') return 'weekly';
	if (/^5-hour/i.test(limit.label)) return '5h';
	return limit.label.charAt(0).toLowerCase() + limit.label.slice(1);
}

function windowMeaning(name: string) {
	if (name === '5h') return '5-hour limit';
	const model = /^weekly (.+)$/.exec(name)?.[1];
	return model ? `weekly limit for ${model}` : `${name} limit`;
}

/**
 * A model's own weekly limit joins the pill only once it runs low, and then leads it. The weekly
 * limit comes next and the 5-hour one after it.
 */
function pillLimits(limits: HomeLimit[]) {
	const place = (limit: HomeLimit) => {
		if (limit.id.startsWith('weekly-')) return 0;
		return windowName(limit) === '5h' ? 2 : 1;
	};
	return limits
		.filter((limit) => !/^(weekly-|session-claude-gpt$)/.test(limit.id) || warningFor(limit.left))
		.sort((a, b) => place(a) - place(b) || a.left - b.left);
}

function limitText(limit: HomeLimit, now: number) {
	const state = limit.left <= 0 ? `· ${resetClock(limit.resetsAt, now)}` : `${limit.left}% left`;
	return `${windowName(limit)} ${state}`;
}

function unknownPill(id: string, provider: HomeSubscription['provider']) {
	const name = shortNames[provider];
	return {
		id,
		provider,
		level: null,
		word: null,
		text: `${name} usage unknown`,
		meaning: `${name}: no ${providerNames[provider]} reading from the last hour, so what is left is unknown.`
	};
}

function readingPill(subscription: HomeSubscription, now: number) {
	const { id, provider } = subscription;
	const limits = pillLimits(subscription.limits);
	if (!limits.length || staleReading(subscription.readAt, now)) return unknownPill(id, provider);
	const name = shortNames[provider];
	const [worst] = [...limits].sort((a, b) => a.left - b.left);
	const tone = warningFor(worst.left);
	const credits = subscription.credits ? creditsLabel(subscription.credits) : null;
	const parts = [
		...limits.map((limit) => limitText(limit, now)),
		...(credits ? [`${credits} credits`] : [])
	];
	return {
		id,
		provider,
		level: worst.left <= 0 ? ('out' as const) : tone,
		word: tone ? warningLabel(worst) : null,
		text: `${name} ${parts.join(' · ')}`,
		meaning: [
			...limits
				.map(windowName)
				.map((window) => `${name} ${window}: ${products[provider]} ${windowMeaning(window)}.`),
			...(credits ? [`${name} credits balance: ${credits}.`] : [])
		].join(' ')
	};
}

/** One header pill per subscription, Claude first; a provider with no reading still has one. */
export function quotaPills(subscriptions: HomeSubscription[], now: number) {
	return quotaProvidersFor(subscriptions).flatMap((provider) => {
		const own = subscriptions.filter((subscription) => subscription.provider === provider);
		if (!own.length) return [unknownPill(`missing-${provider}`, provider)];
		return own.map((subscription) => readingPill(subscription, now));
	});
}
