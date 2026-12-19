import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { sampleTrackerContexts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogContext';
import {
	idleScreen,
	resumePane,
	resumeSession,
	resumeStart
} from '../../support/trackerContextResumeFixture';
import { withTempDir } from '../../support/temporary';

const minute = 60_000;
const resumePrompt = expect.stringMatching(
	/read your brief at \/state\/attempts\/f00d\/brief\.md.*tracker show abc123def4.*stopped: watchdog context handoff; resume from:/i
);

test('clears an idle Claude pane after its hand-off note and resumes the item in it', async () => {
	const session = resumeSession();
	session.handOff(5);
	await session.scan(7);
	expect(session.typed()).toEqual(['/clear']);
	// The new conversation has no usage yet; the resume prompt must not depend on a reading.
	await session.scan(8, { contextTokens: undefined, activity: resumeStart + 7 * minute });
	expect(session.typed()).toEqual(['/clear', resumePrompt]);
	expect(session.close).not.toHaveBeenCalled();
	expect(session.alert()).toBeUndefined();
	expect(session.notes().join('\n')).toContain('cleared and resumed session auto-abc123-r1');
});

test('an old hand-off note never clears again; the next one does', async () => {
	const session = resumeSession();
	session.handOff(5);
	await session.scan(7);
	await session.scan(8);
	await session.scan(30, { contextTokens: 30_000 });
	await session.scan(31, { contextTokens: undefined });
	expect(session.nudge).toHaveBeenCalledTimes(2);
	session.handOff(40);
	await session.scan(42, { contextTokens: 151_000 });
	expect(session.typed().at(-1)).toBe('/clear');
	expect(session.nudge).toHaveBeenCalledTimes(3);
});

for (const [state, pane] of [
	['running a tool', { screen: idleScreen.replace('(shift+tab to cycle)', '· esc to interrupt') }],
	['holding a typed draft', { screen: idleScreen.replace('❯ ', '❯ half a thought'), x: 16 }],
	['attached', { attached: true }],
	['printing a moment ago', { activity: resumeStart + 7 * minute - 10_000 }]
] as const)
	test(`waits, without an alert, while the handed-off pane is ${state}`, async () => {
		const session = resumeSession();
		session.handOff(5);
		await session.scan(7, pane);
		expect(session.nudge).not.toHaveBeenCalled();
		expect(session.close).not.toHaveBeenCalled();
		expect(session.alert()).toBeUndefined();
		await session.scan(9);
		expect(session.typed()).toEqual(['/clear']);
	});

test('tells Chief of Staff when a saved hand-off cannot be resumed for ten minutes', async () => {
	const session = resumeSession();
	session.handOff(5);
	await session.scan(16, { attached: true });
	expect(session.nudge).not.toHaveBeenCalled();
	expect(session.alert()).toContain('could not clear');
});

test('a saved hand-off at the hard cap is cleared in place, not force closed', async () => {
	const session = resumeSession();
	session.handOff(5);
	await session.scan(7, { contextTokens: 175_000 });
	expect(session.typed()).toEqual(['/clear']);
	expect(session.close).not.toHaveBeenCalled();
});

test('retries a refused command and alerts after three tries', async () => {
	const session = resumeSession();
	session.nudge.mockResolvedValue(false);
	session.handOff(5);
	for (const at of [7, 9, 11]) await session.scan(at);
	expect(session.typed()).toEqual(['/clear', '/clear', '/clear']);
	await session.scan(13);
	expect(session.nudge).toHaveBeenCalledTimes(3);
	expect(session.alert()).toContain('could not clear');
});

test('drops a pending resume when the item stops being in progress', async () => {
	const session = resumeSession();
	session.handOff(5);
	await session.scan(7);
	session.set({ status: 'done' });
	const handled = await session.scan(8);
	expect(session.typed()).toEqual(['/clear']);
	expect(handled.size).toBe(0);
});

test('reads the conversation started by the clear as the pane context', () =>
	withTempDir('hnt-clear-', async (root) => {
		const cwd = join(root, 'work');
		mkdirSync(cwd);
		const write = (name: string, at: number, tokens: number) => {
			const rows = [
				{ cwd, timestamp: new Date(at).toISOString(), type: 'user' },
				{ type: 'assistant', message: { usage: { input_tokens: tokens } } }
			];
			const file = join(root, `${name}.jsonl`);
			writeFileSync(file, rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
			utimesSync(file, new Date(at), new Date(at));
		};
		write('00000000-0000-0000-0000-000000000001', resumeStart, 160_000);
		write('00000000-0000-0000-0000-000000000002', resumeStart + 7 * minute, 31_000);
		const pane = {
			...resumePane,
			cwd,
			contextTokens: undefined,
			contextSince: resumeStart + 7 * minute
		};
		expect(await sampleTrackerContexts([pane], [root], new AbortController().signal)).toMatchObject(
			[{ contextTokens: 31_000 }]
		);
	}));
