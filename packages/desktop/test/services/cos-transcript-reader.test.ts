import { afterEach, expect, test, vi } from 'vitest';
import { createCosTranscriptReader } from '../../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createCosTranscriptReader';

const { session, transcript } = vi.hoisted(() => ({
	session: vi.fn(async () => ({ id: 'fixture-session', path: '/unused' })),
	transcript: vi.fn(async () => [])
}));

vi.mock('node:fs', async (load) => ({
	...(await load<typeof import('node:fs')>()),
	existsSync: () => true
}));
vi.mock('../../../../src/adapters/projects-sessions/TrackerTmuxAdapter', () => ({
	TrackerTmuxAdapter: class {
		async inventory() {
			return [{}];
		}
	}
}));
vi.mock(
	'../../../../src/adapters/projects-sessions/tracker-tmux-adapter/resolveCosClaudeSession',
	() => ({
		resolveCosClaudeSession: session
	})
);
vi.mock(
	'../../../../src/adapters/projects-sessions/tracker-tmux-adapter/readCosClaudeTranscript',
	() => ({
		readCosClaudeTranscript: transcript
	})
);

afterEach(() => {
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

test('a non-owner never reaches the Tracker or Claude process', async () => {
	const fetcher = vi.fn();
	vi.stubGlobal('fetch', fetcher);
	const read = createCosTranscriptReader({ owner: 'owner', principal: async () => 'different' });
	expect(await read()).toBeUndefined();
	expect(fetcher).not.toHaveBeenCalled();
	expect(session).not.toHaveBeenCalled();
});

test('the owner reads only on the primary Mac and a change of account suppresses an in-flight result', async () => {
	const fetcher = vi.fn(async () => Response.json({ node: 'harbor-mbp-2' }));
	vi.stubGlobal('fetch', fetcher);
	const principal = vi.fn(async () => 'owner');
	const read = createCosTranscriptReader({ owner: 'owner', principal });
	expect(await read()).toBeUndefined();
	expect(session).not.toHaveBeenCalled();

	fetcher.mockImplementation(async () => Response.json({ node: 'daniel-primary-mbp' }));
	expect(await read()).toEqual({ connected: true, entries: [] });
	principal.mockResolvedValueOnce('owner').mockResolvedValueOnce('different');
	expect(await read()).toBeUndefined();
	expect(transcript).toHaveBeenCalledTimes(2);
});
