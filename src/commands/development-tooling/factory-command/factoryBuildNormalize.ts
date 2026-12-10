// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { FactoryRowSamples, FactoryStepReply } from './factoryBuild.types';
import { isRetryableSchemaError } from './factoryPlanNormalize';

export const codeSchema = z.object({
	code: z.string(),
	samples: z.record(z.string(), z.record(z.string(), z.unknown())).optional()
});

export const looseMuseCodeSchema = z.object({}).passthrough();

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function stripCodeFences(raw: string): string {
	const fenced = raw.trim().match(/^```(?:ts|typescript|js|javascript)?\s*\n([\s\S]*?)\n```$/i);
	return fenced ? fenced[1] : raw;
}

function cleanSamples(raw: unknown): FactoryRowSamples | undefined {
	if (!isPlainObject(raw)) return undefined;
	const entries = Object.entries(raw).filter(([, v]) => isPlainObject(v)) as [
		string,
		Record<string, unknown>
	][];
	return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** Normalize a live or Muse build-step reply into `{ code, samples? }`. */
export function normalizeStepReply(data: unknown): FactoryStepReply | undefined {
	if (!isPlainObject(data) || typeof data.code !== 'string') return undefined;
	return { code: stripCodeFences(data.code), samples: cleanSamples(data.samples) };
}

export function isPaidInMockError(error: unknown): boolean {
	return (error as { code?: string } | null)?.code === 'E_PAID_CALL_IN_MOCK';
}

export function buildCodeRetryPrompt(basePrompt: string, detail: string): string {
	return [
		basePrompt,
		`Your previous JSON reply failed schema validation: ${detail}`,
		'Return ONLY a JSON object with keys {"code": "<typescript module source>", "samples": {"<rowId>": { ... }}}.'
	].join('\n');
}

export function shouldRetryMuseCodeError(error: unknown, muse: boolean, hasMoreTries: boolean) {
	if (!muse || !hasMoreTries) return false;
	return isRetryableSchemaError(error as Error | { code?: string; message?: string });
}
