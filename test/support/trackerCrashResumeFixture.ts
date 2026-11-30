import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import type { RecordedLaunch } from './trackerCrashResumeFixture.types';

export const crashedConversation = '0199c0de-0000-7000-8000-000000000001';

/** A Codex stand-in that records how it was launched and leaves a rollout like the real one. */
export const resumableCodexProgram = `#!${process.execPath}
const fs = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
const prompt = String(args.at(-1));
if (args[0] !== 'resume' && prompt.includes('Your tracker item is recovr1234.')) {
	const day = join(process.env.HOME, '.codex', 'sessions', '2026', '11', '25');
	fs.mkdirSync(day, { recursive: true, mode: 0o700 });
	const id = ${JSON.stringify(crashedConversation)};
	const rows = [
		{ type: 'session_meta', payload: { id, cwd: process.cwd(), timestamp: new Date().toISOString() } },
		{ type: 'response_item', payload: { text: prompt } }
	];
	const path = join(day, 'rollout-2026-11-25T09-00-00-' + id + '.jsonl');
	fs.writeFileSync(path, rows.map((row) => JSON.stringify(row)).join('\\n') + '\\n', { mode: 0o600 });
}
// Recorded last, so a recorded launch already has its conversation on disk.
const launch = { cwd: process.cwd(), args };
fs.appendFileSync(join(__dirname, 'codex-launches'), JSON.stringify(launch) + '\\n');
process.stdout.write('• Working (esc to interrupt)\\n');
setTimeout(() => {}, 120000);
`;

/** A kill before the provider booted would leave no conversation to resume. */
export function crashedSessionBooted(root: string) {
	const booted = () => existsSync(join(root, 'codex-launches')) && itemLaunches(root).length > 0;
	return expect.poll(booted, { timeout: 30_000 }).toBe(true);
}

/** The restart after a real kill keeps the model, the checkout and the conversation. */
export async function verifyCrashRestartResumes(
	root: string,
	database: DatabaseSync,
	restarted: number
) {
	const model = (id: number) =>
		database.prepare('SELECT cli,model,effort FROM runs WHERE id = ?').get(id);
	expect(model(restarted)).toEqual(model(1));
	// The run counts as started before the provider process has finished booting.
	await expect.poll(() => itemLaunches(root).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
	const [first, second] = itemLaunches(root);
	expect(second.cwd).toBe(realpathSync(first.cwd));
	expect(second.args[0]).toBe('resume');
	expect(second.args.at(-2)).toBe(crashedConversation);
	expect(second.args.at(-1)).toContain('Tracker restarted this session');
	expect(second.args.at(-1)).toContain('Your tracker item is recovr1234.');
}

function itemLaunches(root: string): RecordedLaunch[] {
	return readFileSync(join(root, 'codex-launches'), 'utf8')
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line) as RecordedLaunch)
		.filter(({ args }) => String(args.at(-1)).includes('Your tracker item is recovr1234.'));
}
