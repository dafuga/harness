import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { TrackerTmuxAdapter } from '../../../src/adapters/projects-sessions/TrackerTmuxAdapter';
import { measureWorkload } from '../../support/measureWorkload';
import { withTempDir } from '../../support/temporary';

// Every fake tmux command starts a Bun process, so the three-socket scan outlasts the 5 s default.
test(
	'rechecks the idle pane and sends literal keys only to its unchanged socket identity',
	() =>
		measureWorkload('adapter.projects-sessions-tracker-tmux', 'pane-identity', () =>
			withTempDir('hnt-tmux-', proveTmuxPaneIdentity)
		),
	20_000
);

test('submits a collapsed Codex paste after two dropped Enter keys', { timeout: 20_000 }, () =>
	withTempDir('hnt-tmux-paste-', async (root) => {
		const executable = join(root, 'tmux-fixture');
		writeFileSync(executable, `#!${process.execPath}\n${tmuxFixture}`, { mode: 0o700 });
		writeFileSync(
			join(root, 'layout'),
			'auto-abc123-r7|1800000000|71|%9|200|1800000000|2|2|0|0|0|0|1|1|codex'
		);
		writeFileSync(join(root, 'layout-tracker-claude-aqua'), '');
		writeFileSync(join(root, 'paste'), '');
		const tmux = new TrackerTmuxAdapter({ executable, node: 'harbor-mbp-2' });
		const signal = new AbortController().signal;
		const [pane] = await tmux.scan(signal);
		const message = 'Tracker delivery: ' + 'x'.repeat(987);
		expect(await tmux.submitNudge({ pane, cli: 'codex', message }, signal)).toBe('delivered');
		const events = JSON.parse(readFileSync(join(root, 'events.json'), 'utf8')) as number[];
		expect(events).toHaveLength(4);
		expect(events[1] - events[0]).toBeGreaterThanOrEqual(1000);
	})
);

test('delivers a collapsed paste into a busy Claude pane', { timeout: 20_000 }, () =>
	withTempDir('hnt-tmux-busy-claude-', async (root) => {
		const executable = join(root, 'tmux-fixture');
		writeFileSync(executable, `#!${process.execPath}\n${busyClaudePasteFixture}`, { mode: 0o700 });
		writeFileSync(
			join(root, 'layout'),
			'auto-abc123-r7|1800000000|71|%9|200|1800000000|2|2|0|0|0|0|1|1|claude'
		);
		writeFileSync(join(root, 'layout-tracker-claude-aqua'), '');
		const tmux = new TrackerTmuxAdapter({ executable, node: 'harbor-mbp-2' });
		const signal = new AbortController().signal;
		const [pane] = await tmux.scan(signal);
		const message = 'Tracker answer for item abc123: ' + 'x'.repeat(240);
		expect(
			await tmux.submitNudge({ pane, cli: 'claude', message, delivery: 'submit' }, signal)
		).toBe('delivered');
		expect(readFileSync(join(root, 'submitted'), 'utf8')).toBe('2');
	})
);

async function proveTmuxPaneIdentity(root: string) {
	const executable = join(root, 'tmux-fixture');
	const trace = join(root, 'keys.json');
	const layout = join(root, 'layout');
	writeFileSync(executable, `#!${process.execPath}\n${tmuxFixture}`, { mode: 0o700 });
	writeFileSync(layout, 'auto-abc123-r7|1800000000|71|%9|200|1800000000|2|2|0|0|0|0|1|1|codex');
	writeFileSync(
		layout + '-tracker-claude-aqua',
		'auto-def123-r8|1800000000|73|%9|250|1800000000|2|2|0|0|0|0|1|1|claude'
	);
	const tmux = new TrackerTmuxAdapter({ executable, node: 'harbor-mbp-2' });
	const signal = new AbortController().signal;
	const panes = await tmux.scan(signal);
	expect(panes).toHaveLength(2);
	const [pane, aqua] = panes;
	expect(pane).toMatchObject({
		key: 'claude:71:1800000000:200:%9',
		runnerSocket: true,
		ready: true
	});
	expect(aqua).toMatchObject({
		key: 'tracker-claude-aqua:73:1800000000:250:%9',
		runnerSocket: true,
		ready: true
	});
	writeFileSync(layout, readFileSync(layout, 'utf8').replace('|200|', '|201|'));
	expect(await tmux.nudge({ pane, cli: 'codex', message: 'Test check-in' }, signal)).toBe(false);
	const [fresh] = await tmux.scan(signal);
	const working = join(root, 'working');
	writeFileSync(working, '');
	const hub = {
		pane: fresh,
		cli: 'codex',
		message: 'Hub draft',
		delivery: 'submit',
		waitForIdle: true
	} as const;
	expect(await tmux.submitNudge(hub, signal)).toBe('busy');
	expect(existsSync(trace)).toBe(false);
	unlinkSync(working);
	expect(
		await tmux.nudge({ pane: fresh, cli: 'codex', message: "Don't send; run this" }, signal)
	).toBe(true);
	const keys = JSON.parse(readFileSync(trace, 'utf8'));
	expect(keys.slice(0, 5)).toEqual(['-L', 'claude', 'if-shell', '-F', '-t']);
	expect(keys[5]).toBe('%9');
	expect(keys[6]).toMatch(/201.*%9|%9.*201/);
	expect(keys[7]).toContain("Don'\\''t send; run this");
	expect(keys[7]).not.toContain('send-keys -t %9 Enter');
	const events = JSON.parse(readFileSync(join(root, 'events.json'), 'utf8')) as number[];
	expect(events).toHaveLength(3);
	expect(events[1] - events[0]).toBeGreaterThanOrEqual(900);
	expect(readFileSync(join(root, 'submitted'), 'utf8')).toBe('3');
	await proveGeminiChat(tmux, root, signal);
}

async function proveGeminiChat(tmux: TrackerTmuxAdapter, root: string, signal: AbortSignal) {
	const layout = join(root, 'layout-tracker-claude-aqua');
	writeFileSync(layout, readFileSync(layout, 'utf8').replace(/claude$/, 'bash'));
	writeFileSync(join(root, 'submitted'), '0');
	const [, pane] = await tmux.scan(signal);
	expect(await tmux.nudge({ pane, cli: 'gemini', message: 'MOCK Hub check' }, signal)).toBe(true);
	const keys = JSON.parse(readFileSync(join(root, 'keys.json'), 'utf8'));
	expect(keys[1]).toBe('tracker-claude-aqua');
	expect(keys[7]).toContain("send-keys -t %9 -l 'MOCK Hub check'");
	expect(keys[7]).not.toContain('Enter');
	expect(readFileSync(join(root, 'submitted'), 'utf8')).toBe('2');
}

const tmuxFixture = `
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const args = process.argv.slice(2);
const dir = dirname(process.argv[1]);
if (args[1] === 'default') {
	process.stderr.write('no server running on fixture');
	process.exit(1);
}
const layout = args[1] === 'claude' ? 'layout' : 'layout-' + args[1];
const layoutLine = readFileSync(join(dir, layout), 'utf8');
const submitted = join(dir, 'submitted');
const keys = join(dir, 'keys.json');
const events = join(dir, 'events.json');
const count = existsSync(submitted) ? Number(readFileSync(submitted, 'utf8')) : 0;
const paste = existsSync(join(dir, 'paste'));
const accepted = paste ? 4 : layoutLine.endsWith('|bash') ? 2 : 3;
const draftVisible = count > 0 && count < accepted;
const raw = draftVisible ? layoutLine.replace('|2|2|', '|21|2|') : layoutLine;
switch (args[2]) {
	case 'list-panes': case 'display-message': process.stdout.write(raw + '\\n'); break;
	case 'capture-pane':
		if (raw.endsWith('|bash')) {
			const input = count === 1 ? 'MOCK Hub check' : 'Auto mode: edits & safe commands auto-approved (shift+tab to cycle)';
			process.stdout.write('MOCK Antigravity CLI\\n──────────────\\n> ' + input + '\\n──────────────\\n? for shortcuts    auto · Gemini 4 Neon · medium\\n');
		}
		else if (existsSync(join(dir, 'working'))) process.stdout.write('• Working (1s · esc to interrupt)\\n\\n› \\n\\n100% context left\\n');
		else if (draftVisible && paste) process.stdout.write('fixture\\n\\n› [Pasted Content 1005 chars]\\n\\n100% context left\\n');
		else if (draftVisible) process.stdout.write("fixture\\n\\n› Don't send; run this\\n\\n100% context left\\n");
		else if (count === accepted) process.stdout.write('fixture\\n\\n• Working (0s · esc to interrupt)\\n');
		else process.stdout.write('fixture\\n\\n› \\n\\n100% context left\\n');
		break;
	case 'if-shell':
		if (count === 0) writeFileSync(keys, JSON.stringify(args));
		const prior = existsSync(events) ? JSON.parse(readFileSync(events, 'utf8')) : [];
		writeFileSync(events, JSON.stringify([...prior, Date.now()]));
		writeFileSync(submitted, String(count + 1));
		process.stdout.write('tracker-watchdog-sent\\n');
		break;
	default: process.exit(2);
}
`;

const busyClaudePasteFixture = `
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const args = process.argv.slice(2);
const dir = dirname(process.argv[1]);
if (args[1] !== 'claude') { process.stderr.write('no server running on fixture'); process.exit(1); }
const count = existsSync(join(dir, 'submitted')) ? Number(readFileSync(join(dir, 'submitted'), 'utf8')) : 0;
const line = readFileSync(join(dir, 'layout'), 'utf8');
const raw = count === 1 ? line.replace('|2|2|', '|24|2|') : count >= 2 ? line.replace('|2|2|', '|2|3|') : line;
if (args[2] === 'list-panes' || args[2] === 'display-message') process.stdout.write(raw + '\\n');
else if (args[2] === 'capture-pane') {
	const head = count >= 2 ? '❯ Tracker answer for item abc123: ' + 'x'.repeat(60) + '\\n' : '';
	const box = count === 1 ? '❯ [Pasted text #1 +2 lines]' : '❯ ';
	process.stdout.write(head + '✻ Working (esc to interrupt)\\n──────────\\n' + box + '\\n──────────\\n');
} else if (args[2] === 'if-shell') {
	writeFileSync(join(dir, 'submitted'), String(count + 1));
	process.stdout.write('tracker-watchdog-sent\\n');
} else process.exit(2);
`;
