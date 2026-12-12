import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Command } from 'commander';
import { expect, onTestFinished, test, vi } from 'vitest';
import { XCommand } from '../../../src/commands/agents-providers/XCommand';
import { XFeedService, xFeedRequest } from '../../../src/services/agents-providers/XFeedService';
import type { XFeedProvider } from '../../../src/services/agents-providers/x-feed-service/xFeed.types';

function fixture() {
	const root = mkdtempSync(join(tmpdir(), 'feed-cache-'));
	onTestFinished(() => rmSync(root, { recursive: true, force: true }));
	const stateDir = join(root, 'state');
	const readFeed = vi.fn<XFeedProvider['readFeed']>().mockResolvedValue([]);
	const now = () => new Date('2026-12-06T10:00:00Z');
	const service = new XFeedService({ provider: { mock: false, readFeed }, now, stateDir });
	return { root, stateDir, readFeed, service };
}

test('the CLI and strict broker request can ask for freshness but cannot choose private files', () => {
	const program = new Command();
	new XCommand().register(program);
	const feed = program.commands[0].commands[0];
	feed.parseOptions(['--fresh']);
	expect(feed.opts().fresh).toBe(true);
	expect(xFeedRequest({ fresh: true })).toEqual({ source: 'all', fresh: true });
	expect(xFeedRequest({ fresh: 'true' })).toBeUndefined();
	expect(xFeedRequest({ stateDir: '/tmp' })).toBeUndefined();
});

test('one pass caps each source, deduplicates all and shares only requested posts', async () => {
	const { service, readFeed } = fixture();
	readFeed.mockImplementation(async (source, _now, limits) => {
		expect(Object.isFrozen(limits)).toBe(true);
		const pause = limits.pauseMs();
		expect(pause).toBeGreaterThanOrEqual(2000);
		expect(pause).toBeLessThanOrEqual(4000);
		return Array.from({ length: 50 }, (_, i) => ({
			author: 'demo',
			name: 'Demo',
			text: source,
			counts: '',
			id: String(i)
		}));
	});
	expect((await service.read('all')).posts).toHaveLength(40);
	expect(readFeed.mock.calls.map(([source]) => source)).toEqual([
		'following',
		'forYou',
		'mentions'
	]);
	const mentions = await service.read('mentions');
	expect(mentions.cached).toBe(true);
	expect(mentions.posts).toHaveLength(40);
	expect(mentions.posts.every((post) => post.text === 'mentions')).toBe(true);
	await expect(service.read('list')).rejects.toMatchObject({ code: 'invalid-argument' });
	expect(readFeed).toHaveBeenCalledTimes(3);
});

test('a site check mid-pass stops the next source and publishes no partial result', async () => {
	const { service, readFeed, stateDir } = fixture();
	readFeed.mockResolvedValueOnce([]).mockResolvedValueOnce({ status: 'site-check' });
	await expect(service.read('all')).rejects.toMatchObject({ code: 'site-check' });
	await expect(service.read({ source: 'following', fresh: true })).rejects.toMatchObject({
		code: 'site-check'
	});
	expect(readFeed).toHaveBeenCalledTimes(2);
	expect(existsSync(join(stateDir, 'cache.json'))).toBe(false);
});

test('an unreadable guard cannot silently reset the cooldown', async () => {
	const { service, readFeed, stateDir } = fixture();
	mkdirSync(stateDir, { mode: 0o700 });
	writeFileSync(join(stateDir, 'guard.json'), '{');
	await expect(service.read('all')).rejects.toMatchObject({ code: 'unavailable' });
	expect(readFeed).not.toHaveBeenCalled();
});

test('a repo or a symlink cannot redirect private state', async () => {
	const { service, readFeed, stateDir, root } = fixture();
	writeFileSync(join(root, '.git'), 'gitdir: elsewhere');
	await expect(service.read('all')).rejects.toMatchObject({ code: 'unavailable' });
	expect(existsSync(stateDir)).toBe(false);
	rmSync(join(root, '.git'));
	mkdirSync(stateDir, { mode: 0o700 });
	const sibling = join(root, 'sibling');
	writeFileSync(sibling, 'safe');
	symlinkSync(sibling, join(stateDir, 'cache.json'));
	await expect(service.read('following')).rejects.toMatchObject({ code: 'unavailable' });
	expect(readFileSync(sibling, 'utf8')).toBe('safe');
	expect(readFeed).not.toHaveBeenCalled();
});
