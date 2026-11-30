import { describe, expect, it } from 'vitest';
import { createGeminiQuotaSource } from '../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/geminiQuotaSource';

const now = Date.parse('2026-11-29T21:00:00Z');
const screen = `Antigravity CLI 1.5.20
user@example.invalid (Google AI Ultra)
└ Models & Quota
Account: user@example.invalid
GEMINI MODELS
Models within this group: Gemini 4 Neon, Gemini 4 Carbon
  Weekly Limit Remaining
    [██████████████] 99.99%
    Refreshes in 6d 23h 58m
  Five Hour Limit Remaining
    [██████████████] 99.98%
    Refreshes in 4h 58m
CLAUDE AND GPT MODELS
Models within this group: Claude Opus 5.5, Claude Sonnet 5.5
Weekly Limit Remaining
[██████████████] 100.00%
Quota available
Five Hour Limit Remaining
[██████████████] 100.00%
Quota available`;

describe('Gemini quota source', () => {
	it('projects both reported model groups without exporting the account identity', async () => {
		const read = createGeminiQuotaSource(async () => screen);
		await expect(read(now)).resolves.toMatchObject({
			id: 'gemini',
			provider: 'gemini',
			account: null,
			plan: 'Google AI Ultra',
			readAt: '2026-11-29T21:00:00.000Z',
			limits: [
				{ id: 'weekly', left: 99.99, resetsAt: '2026-12-06T20:58:00.000Z' },
				{ id: 'session', left: 99.98, resetsAt: '2026-11-30T01:58:00.000Z' },
				{ id: 'weekly-claude-gpt', left: 100, resetsAt: null },
				{ id: 'session-claude-gpt', left: 100, resetsAt: null }
			]
		});
	});

	it('reports no reading when the quota panel is unavailable or malformed', async () => {
		await expect(
			createGeminiQuotaSource(async () => 'select an authentication method')(now)
		).resolves.toBeNull();
		await expect(
			createGeminiQuotaSource(async () => screen.replaceAll('%', ' credits'))(now)
		).resolves.toBeNull();
	});
});
