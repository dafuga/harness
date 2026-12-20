import * as fs from 'node:fs/promises';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { trackerGeminiCommand } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedGeminiCommand';
import { trackerManagedGeminiUsage } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedGeminiUsage';
import { trackerManagedToken } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/trackerManagedLaunchReceipt';
import { readQuotaTranscriptUsage } from '../../../src/adapters/projects-sessions/tracker-quota-usage/readQuotaTranscriptUsage';
import { attemptKey } from '../../../src/services/agents-providers/tracker-dispatcher-service/launchEligibility';
import { monitorRun } from '../../../src/services/agents-providers/tracker-dispatcher-service/runMonitor';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import {
	trackerContextLimit,
	trackerHardContextLimit
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHandoffTarget';
import {
	sampleTrackerContexts,
	trackerContextCheckpointPrefix
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogContext';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../src/utils/agents-providers/parseTrackerModelSpec';

vi.mock(import('node:fs/promises'), async (original) => {
	const actual = await original();
	return { ...actual, opendir: vi.fn(actual.opendir) };
});

const tempDirs: string[] = [];
afterEach(async () => {
	while (tempDirs.length) await rm(tempDirs.pop()!, { recursive: true, force: true });
});

async function makeTempDir() {
	const dir = await mkdtemp(join(tmpdir(), 'harness-gemini-quota-'));
	tempDirs.push(dir);
	return dir;
}

async function writeAgyTranscript(root: string, convId: string, lines: readonly object[]) {
	const logsDir = join(root, convId, '.system_generated', 'logs');
	await mkdir(logsDir, { recursive: true });
	const body = lines.map((row) => JSON.stringify(row)).join('\n');
	await writeFile(join(logsDir, 'transcript.jsonl'), body);
	await writeFile(join(logsDir, 'transcript_full.jsonl'), body);
}

function makeGeminiRun(now: number): { run: TrackerRunReceipt; attempt: string } {
	const run = {
		node: 'daniel-primary-mbp',
		id: 1856,
		item_id: '41q3488phd',
		auto_token: 'tok-1',
		attempt: 1,
		cli: 'gemini',
		model: 'gemini-4-neon',
		effort: 'medium',
		started_at: now - 5_000,
		queued_at: now - 6_000,
		session_id: ''
	} as unknown as TrackerRunReceipt;
	const attempt = trackerManagedToken(run.node, attemptKey(run));
	run.session_id = attempt;
	return { run, attempt };
}

test('defaults omitted Gemini effort to medium in model spec and agy command', () => {
	const rung = parseTrackerModelSpec('gemini-4-neon', ladderFrom());
	expect(rung).toMatchObject({ cli: 'gemini', model: 'gemini-4-neon', effort: 'medium' });
	expect(parseTrackerModelSpec('gemini-4-neon:high', ladderFrom()).effort).toBe('high');

	const command = trackerGeminiCommand(
		{ agy: '/bin/agy', codex: '/bin/codex', claude: '/bin/claude', profile: '/tmp/p' },
		{
			itemId: '41q3488phd',
			selection: { cli: 'gemini', model: 'gemini-4-neon', intelligence: undefined }
		} as unknown as Parameters<typeof trackerGeminiCommand>[1],
		'Read brief'
	);
	expect(command?.argv).toContain('gemini-4-neon-medium');
});

test('reads Gemini run token usage and quota events from agy brain transcript.jsonl', async () => {
	const root = await makeTempDir();
	const now = Date.now();
	const { run, attempt } = makeGeminiRun(now);
	await writeAgyTranscript(root, 'conv-1234', [
		{
			step_index: 0,
			type: 'USER_INPUT',
			created_at: new Date(now - 4_000).toISOString(),
			content: `Read your brief at /tmp/attempts/${attempt}/brief.md and do that work.`
		},
		{
			step_index: 1,
			type: 'PLANNER_RESPONSE',
			created_at: new Date(now - 3_000).toISOString(),
			model: 'gemini-4-neon-medium',
			input_tokens: 10_000,
			cache_read_tokens: 0,
			output_tokens: 250
		},
		{
			step_index: 4,
			type: 'PLANNER_RESPONSE',
			created_at: new Date(now - 2_000).toISOString(),
			model: 'gemini-4-neon-medium',
			input_tokens: 5_000,
			cache_read_tokens: 10_000,
			output_tokens: 300
		}
	]);

	const usage = await trackerManagedGeminiUsage(root)(run, new AbortController().signal);
	expect(usage).toEqual({
		input_tokens: 15_000,
		cache_read_tokens: 10_000,
		cache_write_tokens: 0,
		output_tokens: 550
	});

	const quota = await readQuotaTranscriptUsage(
		{ claude: [], codex: [], gemini: [root] },
		new Map([[attempt, { itemId: '41q3488phd', model: 'gemini-4-neon' }]]),
		now
	);
	expect(quota.sources).toContain('gemini');
	expect(quota.day.models[0]).toMatchObject({ model: 'Gemini', tokens: 25_550 });
	expect(quota.day.consumers[0]?.itemId).toBe('41q3488phd');
});

test('samples agy context tokens against 150k/170k limits', async () => {
	expect(trackerContextLimit).toBe(150_000);
	expect(trackerHardContextLimit).toBe(170_000);
	expect(trackerContextCheckpointPrefix).toBe('stopped: watchdog context handoff; resume from:');

	const root = await makeTempDir();
	const now = Date.now();
	await writeAgyTranscript(root, 'conv-ctx', [
		{
			step_index: 0,
			type: 'USER_INPUT',
			created_at: new Date(now - 2_000).toISOString(),
			content: 'Read your brief at /tmp/attempts/abc123/brief.md and do that work.'
		},
		{
			step_index: 2,
			type: 'PLANNER_RESPONSE',
			created_at: new Date(now - 1_000).toISOString(),
			model: 'gemini-4-neon-medium',
			input_tokens: 12_500,
			cache_read_tokens: 72_000,
			output_tokens: 400
		}
	]);

	const walk = vi.mocked(fs.opendir).mockClear();
	const [sampled] = await sampleTrackerContexts(
		[
			{
				key: 'pane-1',
				name: 'auto-41q348-r1856',
				live: true,
				attached: false,
				cwd: '/tmp/attempts/abc123/worktree',
				createdAt: now - 3_000,
				activity: now - 500,
				x: 0,
				y: 0,
				screen: '',
				runnerSocket: false,
				readable: true,
				ready: true
			}
		],
		[root],
		new AbortController().signal,
		root
	);
	expect(walk).not.toHaveBeenCalled();
	expect(sampled).toMatchObject({
		contextTokens: 84_500,
		model: 'gemini-4-neon-medium',
		effort: 'medium'
	});
});

test('preserves Gemini token usage on contextHandoff abandon', () => {
	const now = Date.now();
	const receipt = {
		node: 'daniel-primary-mbp',
		id: 1856,
		item_id: '41q3488phd',
		state: 'running',
		outcome: null,
		queued_at: now - 10_000,
		started_at: now - 9_000,
		revision: 1
	} as unknown as TrackerRunReceipt;
	const usage = {
		input_tokens: 12_500,
		cache_read_tokens: 72_000,
		cache_write_tokens: 0,
		output_tokens: 400
	};
	const decision = monitorRun(
		{
			item: { id: '41q3488phd', status: 'in_progress', deleted: false } as never,
			runs: [receipt],
			nextRunId: 1857
		},
		receipt,
		{ type: 'monitor', session: 'exited', exitCode: 0, contextHandoff: true, usage },
		{ policy: { node: 'daniel-primary-mbp' } as never, now }
	);
	expect(decision.result.status).toBe('recorded');
	expect(decision.writes?.runs?.[0]).toMatchObject({
		outcome: 'abandoned',
		input_tokens: 12_500,
		cache_read_tokens: 72_000,
		output_tokens: 400
	});
});
