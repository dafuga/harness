import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { trackerAutolaunchAdmin } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerAutolaunchAdmin';
import {
	activeTrackerProviderPreference,
	trackerClaudePreferredUntil,
	trackerGeminiPreferredUntil
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerProviderPreference';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { pickTrackerModel } from '../../../src/utils/agents-providers/pickTrackerModel';
import { redirectTrackerRung } from '../../../src/utils/agents-providers/redirectTrackerRung';

const now = Date.parse('2026-12-01T12:00:00Z');
const until = '2026-12-03T10:39:00Z';

function memoryStore() {
	return new TrackerPersistenceService(new DatabaseSync(':memory:'), 'daniel-primary-mbp', {
		now: () => now
	});
}

test('tracker autolaunch prefer gemini --until <ISO> parses and stores Gemini preference', () => {
	const parsed = nativeTrackerArgs(['autolaunch', 'prefer', 'gemini', '--until', until]);
	expect(parsed.request).toEqual({
		method: 'POST',
		path: '/autolaunch/prefer',
		body: { provider: 'gemini', until }
	});

	const store = memoryStore();
	const admin = trackerAutolaunchAdmin(store, { role: 'hub', now: () => now });
	const result = admin.prefer({ provider: 'gemini', until });
	expect(result.provider_preference).toMatchObject({
		provider: 'gemini',
		until: '2026-12-03T10:39:00.000Z'
	});
	expect(trackerGeminiPreferredUntil(store, now)).toBe('2026-12-03T10:39:00.000Z');
	expect(trackerClaudePreferredUntil(store, now)).toBeUndefined();
	expect(activeTrackerProviderPreference(store, now)?.provider).toBe('gemini');
});

test('prefer gemini picks Neon medium when available and falls back to Claude when unavailable', () => {
	const item = { title: 'Fix quota routing', project: 'harness', status: 'open' };
	const neon = pickTrackerModel(item, { now, geminiPreferredUntil: until });
	expect(neon.rung).toMatchObject({ cli: 'gemini', model: 'gemini-4-neon', effort: 'medium' });
	expect(neon.reason).toContain('Gemini preferred until');

	const fallback = pickTrackerModel(item, {
		now,
		geminiPreferredUntil: until,
		geminiPreferredFallback: true
	});
	expect(fallback.rung.cli).toBe('claude');
	expect(fallback.reason).toContain('Claude fallback while Gemini is unavailable');
});

test('prefer gemini redirects earlier Codex picks and Codex pins to Neon medium or Claude fallback', () => {
	const item = { title: 'Add feature', project: 'harness', status: 'in_progress' };
	const codexChoice = { cli: 'codex', model: 'gpt-6.2-sol', effort: 'medium' };
	const toGemini = redirectTrackerRung(item, codexChoice, {
		now,
		geminiPreferredUntil: until
	});
	expect(toGemini?.rung).toMatchObject({ cli: 'gemini', model: 'gemini-4-neon', effort: 'medium' });

	const toClaude = redirectTrackerRung(item, codexChoice, {
		now,
		geminiPreferredUntil: until,
		geminiPreferredFallback: true
	});
	expect(toClaude?.rung.cli).toBe('claude');

	const pinnedCodex = pickTrackerModel(
		{ ...item, model: 'sol:high', modelNamedAt: now - 60_000 },
		{ now, geminiPreferredUntil: until, claudePreferredSince: now - 10_000 }
	);
	expect(pinnedCodex.rung).toMatchObject({
		cli: 'gemini',
		model: 'gemini-4-neon',
		effort: 'medium'
	});

	const claudeChoice = { cli: 'claude', model: 'claude-sonnet-5-5', effort: 'medium' };
	const claudeToGemini = redirectTrackerRung(item, claudeChoice, {
		now,
		geminiPreferredUntil: until
	});
	expect(claudeToGemini?.rung).toMatchObject({
		cli: 'gemini',
		model: 'gemini-4-neon',
		effort: 'medium'
	});
});

test('prefer gemini wins over subscription allowance order for simple and default tasks', () => {
	const allowanceOrder = { partner: true, codex: true, claude: true, gemini: true };
	for (const item of [
		{ title: 'Fix typo in README', project: 'harness', status: 'open', type: 'simple' as const },
		{ title: 'Add pause claude switch', project: 'harness', status: 'open' }
	]) {
		const picked = pickTrackerModel(item, {
			now,
			geminiPreferredUntil: until,
			allowanceOrder
		});
		expect(picked.rung).toMatchObject({
			cli: 'gemini',
			model: 'gemini-4-neon',
			effort: 'medium'
		});
		expect(picked.reason).toContain('Gemini preferred until');
	}
});
