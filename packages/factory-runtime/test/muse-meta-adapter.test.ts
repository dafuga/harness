import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
	DEFAULT_MUSE_META_CAP_USD,
	MuseMetaAdapter,
	MuseMetaError,
	MuseSpendCapTracker,
	estimateMuseCostUsd,
	isMuseModel
} from '../src/index';

const dirs: string[] = [];
function makeTmpDir(): string {
	const dir = mkdtempSync(join(tmpdir(), 'muse-meta-test-'));
	dirs.push(dir);
	return dir;
}

afterEach(() => {
	while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

it('meters token cost accurately for muse-ember-1.1 and muse-spark-1.1', () => {
	expect(isMuseModel('muse-ember-1.1')).toBe(true);
	expect(isMuseModel('claude-haiku-5-5')).toBe(false);
	expect(
		estimateMuseCostUsd('muse-ember-1.1', {
			inputTokens: 1_000_000,
			cachedInputTokens: 0,
			outputTokens: 1_000_000
		})
	).toBeCloseTo(0.42);
	expect(
		estimateMuseCostUsd('muse-spark-1.1', {
			inputTokens: 1_000_000,
			cachedInputTokens: 500_000,
			outputTokens: 100_000
		})
	).toBeCloseTo(0.625 + 0.075 + 0.425);
});

it('refuses calls in mock or HARNESS_OFFLINE mode without touching key or network', async () => {
	const fetchImpl = vi.fn();
	const adapter = new MuseMetaAdapter({
		keyFilePath: '/nonexistent/key',
		mock: true,
		fetchImpl: fetchImpl as unknown as typeof globalThis.fetch
	});
	await expect(
		adapter.callStructured({ model: 'muse-ember-1.1', prompt: 'hi' })
	).rejects.toMatchObject({ code: 'E_PAID_CALL_IN_MOCK' });
	expect(fetchImpl).not.toHaveBeenCalled();
});

it('reads key from 0600 file, validates structured JSON, meters cost, and enforces $10 cap', async () => {
	const dir = makeTmpDir();
	const keyFilePath = join(dir, 'meta-api-key');
	const ledgerPath = join(dir, 'spend.json');
	writeFileSync(keyFilePath, 'test-muse-secret-token\n', { mode: 0o600 });

	const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
		expect((init?.headers as Record<string, string>).Authorization).toBe(
			'Bearer test-muse-secret-token'
		);
		return new Response(
			JSON.stringify({
				model: 'muse-ember-1.1',
				choices: [{ message: { content: JSON.stringify({ plan: 'ok' }) } }],
				usage: { prompt_tokens: 1000, completion_tokens: 500 }
			}),
			{ status: 200, headers: { 'Content-Type': 'application/json' } }
		);
	});

	const tracker = new MuseSpendCapTracker({ capUsd: DEFAULT_MUSE_META_CAP_USD, ledgerPath });
	const adapter = new MuseMetaAdapter({
		keyFilePath,
		spendCap: tracker,
		fetchImpl: fetchImpl as unknown as typeof globalThis.fetch,
		env: {}
	});

	const res = await adapter.callStructured({
		model: 'muse-ember-1.1',
		prompt: 'Make a plan',
		schema: z.object({ plan: z.string() })
	});
	expect(res.data).toEqual({ plan: 'ok' });
	expect(res.costUsd).toBeCloseTo(0.000245, 6);
	expect(res.spend.capUsd).toBe(10);
	expect(res.spend.capWarning).toBe(false);

	const reloaded = new MuseSpendCapTracker({ capUsd: 10, ledgerPath });
	expect(reloaded.status().spentUsd).toBeCloseTo(0.000245, 6);
	reloaded.recordSpend(8.5);
	expect(reloaded.status().capWarning).toBe(true);
	reloaded.recordSpend(1.5);
	expect(reloaded.status().capReached).toBe(true);

	const capped = new MuseMetaAdapter({
		keyFilePath,
		spendCap: reloaded,
		fetchImpl: fetchImpl as unknown as typeof globalThis.fetch,
		env: {}
	});
	fetchImpl.mockClear();
	await expect(
		capped.callStructured({ model: 'muse-ember-1.1', prompt: 'blocked' })
	).rejects.toMatchObject({ code: 'E_MUSE_CAP_REACHED' });
	expect(fetchImpl).not.toHaveBeenCalled();
});

it('fails cleanly with E_MUSE_KEY_MISSING when key file is absent', async () => {
	const adapter = new MuseMetaAdapter({
		keyFilePath: join(makeTmpDir(), 'missing-key'),
		env: {}
	});
	await expect(
		adapter.callStructured({ model: 'muse-ember-1.1', prompt: 'hi' })
	).rejects.toBeInstanceOf(MuseMetaError);
});

it('defaults max_tokens to 131072, forwards temperature/systemPrompt, and supports raw text/HTML mode', async () => {
	const keyFilePath = join(makeTmpDir(), 'meta-api-key');
	writeFileSync(keyFilePath, 'test-muse-secret-token\n', { mode: 0o600 });

	const sentBodies: Array<Record<string, unknown>> = [];
	const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
		const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
		sentBodies.push(parsed);
		const content =
			'response_format' in parsed ? '{"ok":true}' : '<!doctype html><html><body>OK</body></html>';
		return new Response(
			JSON.stringify({
				model: 'muse-ember-1.1',
				choices: [{ message: { content } }],
				usage: { prompt_tokens: 200, completion_tokens: 100 }
			}),
			{ status: 200, headers: { 'Content-Type': 'application/json' } }
		);
	});

	const adapter = new MuseMetaAdapter({
		keyFilePath,
		fetchImpl: fetchImpl as unknown as typeof globalThis.fetch,
		env: {}
	});
	const raw = await adapter.callText({
		model: 'muse-ember-1.1',
		systemPrompt: 'You are a page designer.',
		prompt: 'Draw the landing page HTML.',
		temperature: 0.2
	});
	expect(raw.data).toBe('<!doctype html><html><body>OK</body></html>');
	expect(raw.rawText).toBe('<!doctype html><html><body>OK</body></html>');
	expect(sentBodies[0]).toEqual({
		model: 'muse-ember-1.1',
		messages: [
			{ role: 'system', content: 'You are a page designer.' },
			{ role: 'user', content: 'Draw the landing page HTML.' }
		],
		max_tokens: 131072,
		temperature: 0.2
	});
	expect(sentBodies[0]).not.toHaveProperty('response_format');

	const json = await adapter.callStructured({ model: 'muse-ember-1.1', prompt: 'Return JSON' });
	expect(json.data).toEqual({ ok: true });
	expect(sentBodies[1]).toMatchObject({
		max_tokens: 131072,
		response_format: { type: 'json_object' }
	});
});
