// @harness-uid u_m5tdxbzwqx
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type {
	MuseMetaAdapterOptions,
	MuseSpendCapTrackerLike,
	MuseStructuredRequest,
	MuseStructuredResponse,
	MuseTokenUsage
} from './MuseMeta.types';
import { MuseMetaError } from './MuseMetaError';
import {
	DEFAULT_MUSE_META_CAP_USD,
	MuseSpendCapTracker,
	estimateMuseCostUsd
} from './MuseSpendCap';

export const DEFAULT_MUSE_API_BASE_URL = 'https://api.meta.ai/v1';
export const DEFAULT_MUSE_MAX_TOKENS = 131_072;
export const DESIGN_STEP_MUSE_TEMPERATURE = 0.2;

/** True when a model ID routes to the Muse / Meta Model API. */
export function isMuseModel(model: string): boolean {
	return model.trim().startsWith('muse-');
}

/** Default 0600 key path (`~/.config/muse/meta-api-key`). Never log or echo its contents. */
export function defaultMuseKeyPath(home: string = homedir()): string {
	return join(home, '.config', 'muse', 'meta-api-key');
}

function readMuseKey(keyFilePath: string): string {
	if (!existsSync(keyFilePath)) {
		throw new MuseMetaError(
			'E_MUSE_KEY_MISSING',
			`Muse API key file not found at ${keyFilePath}. Provision a 0600 copy via the approved vault/secret path.`
		);
	}
	const key = readFileSync(keyFilePath, 'utf8').trim();
	if (!key) {
		throw new MuseMetaError('E_MUSE_KEY_MISSING', `Muse API key file at ${keyFilePath} is empty.`);
	}
	return key;
}

function toCount(value: unknown): number {
	const num = Number(value);
	return Number.isFinite(num) && num > 0 ? num : 0;
}

function extractUsage(raw: unknown): MuseTokenUsage {
	const u = (raw as Record<string, unknown> | undefined) ?? {};
	const details = (u.prompt_tokens_details as Record<string, unknown> | undefined) ?? {};
	return {
		inputTokens: toCount(u.prompt_tokens ?? u.input_tokens),
		cachedInputTokens: toCount(details.cached_tokens ?? u.cached_input_tokens),
		outputTokens: toCount(u.completion_tokens ?? u.output_tokens)
	};
}

function extractContent(body: Record<string, unknown>): string {
	const choices = Array.isArray(body.choices) ? body.choices : [];
	const first = (choices[0] as Record<string, unknown> | undefined) ?? {};
	const msg = (first.message as Record<string, unknown> | undefined) ?? {};
	const content = msg.content;
	if (typeof content === 'string' && content.trim().length > 0) return content.trim();
	throw new MuseMetaError(
		'E_MUSE_BAD_OUTPUT',
		'Meta Model API returned empty message content.',
		true
	);
}

function parseJsonContent(text: string): unknown {
	const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
	const candidate = fenced ? fenced[1].trim() : text;
	try {
		return JSON.parse(candidate);
	} catch {
		throw new MuseMetaError('E_MUSE_BAD_OUTPUT', 'Meta Model API reply was not valid JSON.', true);
	}
}

function classifyHttpFailure(status: number, detail: string): MuseMetaError {
	if (status === 402 || /spend|budget|cap|credit/i.test(detail)) {
		return new MuseMetaError(
			'E_MUSE_CAP_REACHED',
			`Meta Model API spend/credit limit (HTTP ${status}).`
		);
	}
	if (status === 429) {
		return new MuseMetaError('E_MUSE_RATE_LIMIT', 'Meta Model API rate limited (HTTP 429).', true);
	}
	return new MuseMetaError(
		'E_MUSE_HTTP_ERROR',
		`Meta Model API request failed with HTTP ${status}.`,
		status >= 500
	);
}

function buildPayload(request: MuseStructuredRequest): string {
	const messages = [
		...(request.systemPrompt ? [{ role: 'system', content: request.systemPrompt }] : []),
		{ role: 'user', content: request.prompt }
	];
	return JSON.stringify({
		model: request.model,
		messages,
		...(request.outputMode !== 'text' ? { response_format: { type: 'json_object' } } : {}),
		max_tokens: request.maxTokens ?? DEFAULT_MUSE_MAX_TOKENS,
		...(request.temperature !== undefined ? { temperature: request.temperature } : {})
	});
}

/** Provider adapter for Meta Model API (`muse-ember-1.1`, `muse-spark-1.1`) with cost metering and $10 cap awareness. */
export class MuseMetaAdapter {
	private readonly keyFilePath: string;
	private readonly baseUrl: string;
	private readonly spendCap: MuseSpendCapTrackerLike;
	private readonly fetchImpl: typeof globalThis.fetch;
	private readonly mock: boolean;
	private readonly env: Record<string, string | undefined>;

	constructor(options: MuseMetaAdapterOptions = {}) {
		this.keyFilePath = options.keyFilePath ?? defaultMuseKeyPath();
		this.baseUrl = (options.baseUrl ?? DEFAULT_MUSE_API_BASE_URL).replace(/\/+$/, '');
		this.spendCap =
			options.spendCap ??
			new MuseSpendCapTracker({ capUsd: options.capUsd ?? DEFAULT_MUSE_META_CAP_USD });
		this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
		this.mock = options.mock === true;
		this.env = options.env ?? globalThis.process?.env ?? {};
	}

	spendStatus() {
		return this.spendCap.status();
	}

	async callStructured<T = unknown>(
		request: MuseStructuredRequest<T>
	): Promise<MuseStructuredResponse<T>> {
		if (this.mock || this.env.HARNESS_OFFLINE === '1') {
			throw new MuseMetaError(
				'E_PAID_CALL_IN_MOCK',
				`Refused paid Muse call for ${request.model} in mock/offline mode.`
			);
		}
		this.spendCap.assertCanSpend(0);
		const body = await this.postCompletion(request, readMuseKey(this.keyFilePath));
		const rawText = extractContent(body);
		const usage = extractUsage(body.usage);
		const model = typeof body.model === 'string' && body.model ? body.model : request.model;
		const costUsd = estimateMuseCostUsd(model, usage);
		const spend = this.spendCap.recordSpend(costUsd);
		const parsed = request.outputMode === 'text' ? rawText : parseJsonContent(rawText);
		const data = request.schema ? this.validateSchema(request.schema, parsed) : (parsed as T);
		return { model, data, rawText, usage, costUsd, spend };
	}

	async callText(
		request: Omit<MuseStructuredRequest<string>, 'outputMode' | 'schema'>
	): Promise<MuseStructuredResponse<string>> {
		return this.callStructured<string>({ ...request, outputMode: 'text' });
	}

	private async postCompletion(
		request: MuseStructuredRequest,
		apiKey: string
	): Promise<Record<string, unknown>> {
		const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
			body: buildPayload(request),
			signal: request.signal
		});
		if (!response.ok) {
			const detail = await response.text().catch(() => '');
			throw classifyHttpFailure(response.status, detail.slice(0, 200));
		}
		return (await response.json()) as Record<string, unknown>;
	}

	private validateSchema<T>(
		schema: NonNullable<MuseStructuredRequest<T>['schema']>,
		data: unknown
	): T {
		const checked = schema.safeParse(data);
		if (!checked.success) {
			throw new MuseMetaError(
				'E_MUSE_BAD_OUTPUT',
				`Muse output failed schema check: ${checked.error.issues[0]?.message ?? 'invalid shape'}`,
				true
			);
		}
		return checked.data;
	}
}
