import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerManagedHostLauncher } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedHostLauncher';
import { trackerManagedToken } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { confirmManagedStartupAbsent } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedWorkerProcess';
import { stopManagedRun } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerTmuxClose';
import { attemptKey } from '../../../src/services/agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import { managedFixtureBindings } from '../../support/trackerManagedProcessFixture';
import { withTempRepo } from '../../support/temporary';
import { seedManagedFixtureOrigin } from '../../support/trackerManagedGitFixture';

const mockAgy = `if (process.argv[2] === 'models') process.stdout.write('gemini-4-neon-low Gemini 4 Neon (Low)\\n');`;

/** MB2's `claude` tmux server cannot read the Keychain, so agy there reports signed out. */
test('a Gemini run on MB2 starts on the GUI-session tmux socket, as Claude runs do', () =>
	withTempRepo(async (repo) => {
		const { root } = repo;
		seedManagedFixtureOrigin(repo);
		const { config } = managedFixtureBindings(root);
		const agy = join(root, 'agy');
		writeFileSync(agy, `#!${process.execPath}\n${mockAgy}`, { mode: 0o700 });
		const node = 'harbor-mbp-2';
		const launcher = trackerManagedHostLauncher(
			{ ...config, native: { ...config.native, agy } },
			{ client: { node, role: 'spoke' as const, apiPort: 49282 }, platform: 'darwin' }
		);
		const input = {
			node,
			itemId: 'gemini0003',
			key: JSON.stringify(['gemini0003', 'mock-socket', 1]),
			runId: 1,
			repo: root,
			platform: 'macos',
			backend: 'native',
			brief: 'MOCK Gemini fixture. Do not use the network.',
			queuedAt: Date.now(),
			selection: { provider: 'gemini', model: 'gemini-4-neon', intelligence: 'low' }
		} as const;
		await expect(launcher.start(input, new AbortController().signal)).resolves.toMatchObject({
			status: 'started'
		});
		expect(readFileSync(join(root, 'launch-sockets'), 'utf8').trim()).toBe('tracker-claude-aqua');
	}));

test('stopManagedRun and confirmManagedStartupAbsent handle missing receipts across sockets and dead panes', () =>
	withTempRepo(async ({ root }) => {
		const signal = new AbortController().signal;
		const directory = join(root, 'managed');
		mkdirSync(directory, { mode: 0o700 });
		const mb2Run = makeSocketRun('harbor-mbp-2', 'mb2run0001', 1);
		const primaryRun = makeSocketRun('daniel-primary-mbp', 'primrun001', 2);
		const deadPaneRun = makeSocketRun('daniel-primary-mbp', 'deadpane01', 3);
		const partialDir = join(directory, deadPaneRun.session_id!);
		mkdirSync(partialDir, { mode: 0o700 });
		writeFileSync(join(partialDir, 'started'), deadPaneRun.session_id! + '\n', { mode: 0o600 });
		const { fakeTmux, stateFile } = createFakeTmux(root, { mb2Run, primaryRun, deadPaneRun });
		await expect(stopManagedRun({ directory, tmux: fakeTmux }, mb2Run, signal)).resolves.toBe(true);
		await expect(stopManagedRun({ directory, tmux: fakeTmux }, primaryRun, signal)).resolves.toBe(
			true
		);
		expect(JSON.parse(readFileSync(stateFile, 'utf8')).killed).toEqual([
			`tracker-claude-aqua:${mb2Run.tmux}`,
			`default:${primaryRun.tmux}`
		]);
		await expect(
			confirmManagedStartupAbsent({ directory, tmux: fakeTmux }, deadPaneRun, signal)
		).resolves.toBe(true);
	}));

function makeSocketRun(node: string, itemId: string, id: number): TrackerRunReceipt {
	const base: TrackerRunReceipt = {
		id,
		item_id: itemId,
		node,
		auto_token: `tok-${id}`,
		launch_source: 'manual',
		attempt: 1,
		escalated_from: null,
		rung: 'sol',
		cli: 'codex',
		model: 'gpt-6.2-sol',
		effort: 'medium',
		pinned: false,
		kind: 'task',
		project: 'Harness',
		reason: null,
		state: 'running',
		queued_at: 1,
		started_at: 2,
		ended_at: null,
		eta_at: null,
		outcome: null,
		failure_reason: null,
		revision: 1,
		tmux: `auto-${itemId.slice(0, 6)}-r${id}`
	};
	return { ...base, session_id: trackerManagedToken(node, attemptKey(base)) };
}

function createFakeTmux(
	root: string,
	runs: { mb2Run: TrackerRunReceipt; primaryRun: TrackerRunReceipt; deadPaneRun: TrackerRunReceipt }
) {
	const stateFile = join(root, 'tmux-state.json');
	writeFileSync(
		stateFile,
		JSON.stringify({
			live: {
				[`tracker-claude-aqua:${runs.mb2Run.tmux}`]: runs.mb2Run.session_id,
				[`default:${runs.primaryRun.tmux}`]: runs.primaryRun.session_id
			},
			dead: { [`default:${runs.deadPaneRun.tmux}`]: runs.deadPaneRun.session_id },
			killed: []
		})
	);
	const fakeTmux = join(root, 'fake-tmux');
	writeFileSync(
		fakeTmux,
		`#!${process.execPath}
const fs = require('node:fs');
const state = JSON.parse(fs.readFileSync(${JSON.stringify(stateFile)}, 'utf8'));
const args = process.argv.slice(2);
const socket = args[args.indexOf('-L') + 1];
const cmd = args[args.indexOf('-L') + 2];
const target = (args[args.indexOf('-t') + 1] || '').replace(/^=/, '').replace(/:$/, '');
const key = socket + ':' + target;
if (cmd === 'show-environment') {
  const token = state.live[key] || state.dead[key];
  if (!token) { process.stderr.write('can\\'t find session: =' + target + '\\n'); process.exit(1); }
  process.stdout.write('HARNESS_TRACKER_ATTEMPT=' + token + '\\n'); process.exit(0);
}
if (cmd === 'list-panes') {
  process.stdout.write(args.some((a) => a.includes('#{pane_id}')) ? '%1 0\\n' : state.dead[key] ? '1\\n' : '0\\n'); process.exit(0);
}
if (cmd === 'if-shell') {
  const full = socket + ':' + args.find((a) => a.includes('kill-session')).split('kill-session -t =')[1];
  delete state.live[full]; state.killed.push(full);
  fs.writeFileSync(${JSON.stringify(stateFile)}, JSON.stringify(state));
  process.stdout.write('tracker-session-stopped\\n'); process.exit(0);
}
process.exit(1);
`,
		{ mode: 0o700 }
	);
	return { fakeTmux, stateFile };
}
