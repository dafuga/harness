// @harness-uid u_rw64iex44n
import { createHash } from 'node:crypto';
import { inputTokens } from './pictureInputTokens';
import type { CountInputTokens, InputPart, RequestContext } from './requestContext.types';

/** Fingerprint request input in memory and reuse the estimate for unchanged content. */
export function requestContext(
	body: string,
	prior: RequestContext | undefined,
	count: CountInputTokens
): RequestContext | undefined {
	const payload = JSON.parse(body) as Record<string, unknown> | null;
	if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
	const { input, messages, ...metadata } = payload;
	const content = input ?? messages;
	if (typeof content !== 'string' && !Array.isArray(content)) return undefined;
	const incremental = typeof payload.previous_response_id === 'string';
	const items = Array.isArray(content) ? content : [content];
	const fields = Object.entries(metadata).map(
		([key, value]) => [key, fingerprint([key, value], prior?.fields.get(key), count)] as const
	);
	return {
		fields: new Map(fields),
		items: items.map((value, index) => fingerprint(value, prior?.items[index], count)),
		incremental,
		tokens: !prior || incremental ? inputTokens(payload, count) : 0
	};
}

export function resetsContext(next: RequestContext, prior?: RequestContext): boolean {
	return Boolean(prior && !next.incremental && sharedPrefix(next, prior) === 0);
}

export function pendingInputTokens(next: RequestContext, prior?: RequestContext): number {
	if (!prior || next.incremental) return next.tokens;
	const shared = sharedPrefix(next, prior);
	if (shared === 0) {
		const parts = [...next.items, ...next.fields.values()];
		return parts.reduce((tokens, part) => tokens + part.tokens + 1, 0);
	}
	const changed = Array.from(next.fields).filter(
		([key, part]) => prior.fields.get(key)?.hash !== part.hash
	);
	const parts = [...next.items.slice(shared), ...changed.map(([, part]) => part)];
	return parts.reduce((tokens, part) => tokens + part.tokens + 1, 0);
}

function sharedPrefix(next: RequestContext, prior: RequestContext): number {
	let shared = 0;
	while (shared < next.items.length && next.items[shared].hash === prior.items[shared]?.hash)
		shared++;
	return shared;
}

function fingerprint(
	value: unknown,
	prior: InputPart | undefined,
	count: CountInputTokens
): InputPart {
	const text = JSON.stringify(value, (key, item) => (key === 'cache_control' ? undefined : item));
	const hash = createHash('sha256')
		.update(text ?? '')
		.digest('hex');
	return prior?.hash === hash ? prior : { hash, tokens: inputTokens(value, count) };
}

export async function inputTokenCounter(): Promise<CountInputTokens> {
	const { countTokens } = await import('gpt-tokenizer/encoding/o200k_base');
	const options = { disallowedSpecial: new Set<string>() };
	return (text) => countTokens(text, options);
}
