// @harness-uid u_u4zrbwr3os
import { z } from 'zod';
import type { DeviceSignInRecord } from './trackerDeviceSignIn.types';

export const deviceSignInLifetimeMs = 15 * 60_000;
const resultLifetimeMs = 5 * 60_000;
export const deviceSignInProvider = z.enum(['codex', 'claude', 'github', 'google', 'npm']);
const expiresAt = z.iso.datetime();
export const trackerDeviceLoginIntentMs = 120_000;
export const trackerDeviceLoginProvider = z.enum(['codex', 'github']);
export const deviceLoginIntent = z.strictObject({
	id: z.uuid(),
	node: z.string().min(1).max(128),
	provider: trackerDeviceLoginProvider,
	expiresAt
});
const itemId = z
	.string()
	.regex(/^[a-z0-9][a-z0-9-]{5,63}$/i)
	.optional();
const promptFields = { expiresAt, itemId };
const attempt = { id: z.uuid(), provider: deviceSignInProvider, ...promptFields };

export const deviceSignInLabels = {
	codex: 'Codex',
	claude: 'Claude Code',
	github: 'GitHub CLI',
	google: 'Google',
	npm: 'npm CLI'
};
const codexCode = z
	.string()
	.regex(/^[A-Z0-9]{3,8}(?:-[A-Z0-9]{3,8})?$/i)
	.max(15);
const googleCode = z
	.string()
	.regex(/^[A-Z0-9]{2,8}(?:[ -][A-Z0-9]{2,8})?$/)
	.max(15);
const codexPage = 'https://auth.openai.com/codex/device';
const githubPage = 'https://github.com/login/device';
const githubCode = z.string().regex(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
const googlePage = 'https://www.google.com/device';
const claudePages = new Set([
	'https://claude.com/cai/oauth/authorize',
	'https://claude.ai/oauth/authorize',
	'https://platform.claude.com/oauth/authorize',
	'https://auth.claude.com/oauth/authorize'
]);
const claudeCallbacks = new Set([
	'https://platform.claude.com/oauth/code/callback',
	'https://platform.claude.com/auth/code/callback',
	'https://console.anthropic.com/oauth/code/callback'
]);
const signedRequestValue = /^[A-Za-z0-9_-]{43}$/;

const claudeRequest = z.strictObject({
	code: z.literal('true'),
	client_id: z.literal('9d1c250a-e61b-44d9-88ed-5944d1962f5e'),
	response_type: z.literal('code'),
	redirect_uri: z.string().refine((value) => claudeCallbacks.has(value)),
	scope: z
		.string()
		.max(250)
		.regex(/^(?:(?:org|user):[a-z_]+(?::[a-z_]+)?)(?: (?:org|user):[a-z_]+(?::[a-z_]+)?)*$/),
	code_challenge_method: z.literal('S256'),
	code_challenge: z.string().regex(signedRequestValue),
	state: z.string().regex(signedRequestValue)
});

const claudePage = z.string().max(1024).refine(isClaudeDeviceSignInPage);

function isClaudeDeviceSignInPage(href: string): boolean {
	let url: URL;
	try {
		url = new URL(href);
	} catch {
		return false;
	}
	if (url.username || url.password || url.hash) return false;
	if (!claudePages.has(url.origin + url.pathname)) return false;
	const pairs = [...url.searchParams];
	const fields = Object.fromEntries(pairs);
	return Object.keys(fields).length === pairs.length && claudeRequest.safeParse(fields).success;
}

/** The native shell admits just the approval pages the shared Home renderer can display. */
export function isDeviceSignInPage(href: string): boolean {
	return (
		href === codexPage ||
		href === githubPage ||
		href === googlePage ||
		npmPage.safeParse(href).success ||
		claudePage.safeParse(href).success
	);
}

const npmContinuation = /^\/login\/cli\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const npmPage = z
	.url()
	.max(200)
	.refine((href) => {
		if (!URL.canParse(href)) return false;
		const url = new URL(href);
		if (url.origin !== 'https://www.npmjs.com' || url.username || url.password || url.hash)
			return false;
		if (url.pathname === '/login' && [...url.searchParams].length === 1)
			return npmContinuation.test(url.searchParams.get('next') ?? '');
		return !url.search && npmContinuation.test(url.pathname);
	});

export const deviceSignInPrompt = z.discriminatedUnion('provider', [
	z.strictObject({ provider: z.literal('codex'), code: codexCode, ...promptFields }),
	z.strictObject({ provider: z.literal('google'), code: googleCode, ...promptFields }),
	z.strictObject({ provider: z.literal('github'), code: githubCode, ...promptFields }),
	z.strictObject({ provider: z.literal('claude'), approvalUrl: claudePage, ...promptFields }),
	z.strictObject({
		provider: z.literal('npm'),
		approvalUrl: npmPage,
		...promptFields,
		itemId: itemId.unwrap()
	})
]);

export const deviceProviderInventory = z
	.array(
		z.strictObject({
			provider: deviceSignInProvider,
			status: z.enum(['signed-in', 'missing', 'unavailable', 'unknown']),
			checkedAt: expiresAt,
			canStart: z.literal(true).optional()
		})
	)
	.max(deviceSignInProvider.options.length)
	.refine((entries) => new Set(entries.map(({ provider }) => provider)).size === entries.length);

export const deviceSignInRecord = z.union([
	z.discriminatedUnion('provider', [
		z.strictObject({
			...attempt,
			state: z.literal('waiting'),
			provider: z.literal('codex'),
			code: codexCode
		}),
		z.strictObject({
			...attempt,
			state: z.literal('waiting'),
			provider: z.literal('github'),
			code: githubCode
		}),
		z.strictObject({
			...attempt,
			state: z.literal('waiting'),
			provider: z.literal('google'),
			code: googleCode
		}),
		z.strictObject({
			...attempt,
			state: z.literal('waiting'),
			provider: z.literal('claude'),
			approvalUrl: claudePage
		}),
		z.strictObject({
			...attempt,
			state: z.literal('waiting'),
			provider: z.literal('npm'),
			approvalUrl: npmPage
		})
	]),
	z.strictObject({ ...attempt, state: z.literal('starting') }),
	z.strictObject({
		...attempt,
		state: z.enum(['approved', 'expired', 'failed']),
		settledAt: expiresAt
	})
]);

export const deviceSignInList = z
	.array(deviceSignInRecord)
	.max(deviceSignInProvider.options.length)
	.refine((entries) => new Set(entries.map(({ provider }) => provider)).size === entries.length)
	.refine((entries) => new Set(entries.map(({ id }) => id)).size === entries.length);

export function deviceSignInHref(entry: Extract<DeviceSignInRecord, { state: 'waiting' }>): string {
	if (entry.provider === 'codex') return codexPage;
	if (entry.provider === 'github') return githubPage;
	return entry.provider === 'google' ? googlePage : entry.approvalUrl;
}

/** Read replicas and idle renderers against their own clock, even when the producer is down. */
export function currentDeviceSignIn(
	entry: DeviceSignInRecord,
	now: number
): DeviceSignInRecord | undefined {
	const { state, expiresAt, id, provider, itemId } = entry;
	const expiry = Date.parse(expiresAt);
	if (expiry > now + deviceSignInLifetimeMs) return undefined;
	const running = state === 'waiting' || state === 'starting';
	if (running && now < expiry) return entry;
	const settled = running ? expiry : Date.parse(entry.settledAt);
	if (settled > expiry || now - settled >= resultLifetimeMs) return undefined;
	return running
		? { id, provider, expiresAt, ...(itemId && { itemId }), settledAt: expiresAt, state: 'expired' }
		: entry;
}
