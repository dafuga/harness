import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { readCosClaudeTranscript } from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/readCosClaudeTranscript';
import {
	cosProcessTree,
	readCosProcessSession
} from '../../../src/adapters/projects-sessions/tracker-tmux-adapter/resolveCosClaudeSession';
import { trackerCosTranscript } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosTranscript';

const first = '00000000-0000-4000-8000-000000000001';
const second = '00000000-0000-4000-8000-000000000002';
const third = '00000000-0000-4000-8000-000000000003';
const timestamp = '2026-11-29T17:00:00.000Z';
const prompt = (sessionId: string, uuid: string, text: string) =>
	JSON.stringify({
		sessionId,
		uuid,
		timestamp,
		type: 'user',
		message: { role: 'user', content: text }
	});

test('the pane process tree excludes a different Claude session in the same project', () => {
	expect(cosProcessTree(' 7 1\n 42 7\n 104 42\n 69 1\n 71 69\n', 42)).toEqual([42, 104]);
	expect(cosProcessTree(' 104 42\n', 42)).toEqual([]);
});

test('a changed process registry entry follows /clear and retains earlier chat', async () => {
	const root = await mkdtemp(join(tmpdir(), 'harness-cos-'));
	const cwd = '/tmp/cos fixture';
	const registry = join(root, 'sessions', '104.json');
	const directory = join(root, 'projects', '-tmp-cos-fixture');
	const register = (sessionId: string) =>
		writeFile(registry, JSON.stringify({ pid: 104, cwd, sessionId, startedAt: 3000 }));
	const read = vi.fn(readCosClaudeTranscript);
	const source = trackerCosTranscript({
		session: () => readCosProcessSession(root, 104, 2000),
		read
	});
	try {
		await mkdir(join(root, 'sessions'));
		await mkdir(directory, { recursive: true });
		await register(first);
		await writeFile(
			join(directory, first + '.jsonl'),
			prompt(first, third, 'Earlier') + '\n{"partial":'
		);
		await writeFile(join(directory, third + '.jsonl'), prompt(third, first, 'Unrelated') + '\n');
		const [before, duplicate] = await Promise.all([source(), source()]);
		expect(before).toEqual(duplicate);
		expect(read).toHaveBeenCalledTimes(1);
		expect(before.entries.map((entry) => entry.text)).toEqual(['Earlier']);
		expect(await readCosProcessSession(root, 104, 5000)).toBeUndefined();

		await register(second);
		await writeFile(join(directory, second + '.jsonl'), prompt(second, first, 'Current') + '\n');
		const after = await source();
		expect(after.connected).toBe(true);
		expect(after.entries.map(({ kind, text }) => [kind, text])).toEqual([
			['daniel', 'Earlier'],
			['reset', 'Chief of Staff started a new session'],
			['daniel', 'Current']
		]);
		await rm(registry);
		expect(await source()).toEqual({ connected: false, entries: after.entries });
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
