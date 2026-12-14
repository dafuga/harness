import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { GeminiDecisionsService } from '../../../src/services/agents-providers/GeminiDecisionsService';

describe('GeminiDecisionsService live wire format', () => {
	it('normalizes multimodal input + score criteria for v1beta/decisions and reads usage.total_input_tokens', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'gemini-decisions-wire-'));
		const quotaLogPath = join(dir, 'gemini-decisions.jsonl');
		const payload = {
			answers: { fidelity: { score: 1.8, confidence: 0.91 } },
			usage: { total_input_tokens: 1241, total_output_tokens: 0 }
		};
		const fetchFn = vi.fn().mockResolvedValueOnce(
			new Response(JSON.stringify(payload), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			})
		);
		const service = new GeminiDecisionsService({
			environment: 'test',
			mock: false,
			apiKey: 'AIza-wire-test',
			quotaLogPath,
			fetchFn: fetchFn as unknown as typeof fetch
		});
		const res = await service.decide({
			trial: 'wire-test',
			input: ['Compare screenshot', { inlineData: { mimeType: 'image/png', data: 'AAAA' } }],
			questions: {
				fidelity: { type: 'score', instructions: 'Rate', criteria: { '1': 'Low', '2': 'High' } }
			}
		});
		expect(res.inputTokens).toBe(1241);
		const body = JSON.parse(String((fetchFn.mock.calls[0]?.[1] as RequestInit).body));
		expect(body.input).toEqual([
			{ type: 'text', text: 'Compare screenshot' },
			{ type: 'image', data: 'AAAA', mime_type: 'image/png' }
		]);
		expect(body.questions.fidelity.criteria).toEqual(['Low', 'High']);
	});
});
