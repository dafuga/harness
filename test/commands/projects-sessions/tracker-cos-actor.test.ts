import { chmodSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { channelItem, withTrackerCliChannel } from '../../support/trackerCliChannel';
import type { TrackerCliChannel } from '../../support/trackerCliChannel.types';
import { withTempDir } from '../../support/temporary';

afterEach(() => vi.unstubAllEnvs());

/** The real command line, run from a tmux pane whose session a fake tmux names. */
async function fromPane(session: string, use: (channel: TrackerCliChannel) => Promise<void>) {
	await withTempDir('tracker-cos-pane-', async (directory) => {
		const tmux = join(directory, 'tmux');
		writeFileSync(tmux, `#!/bin/sh\n[ "$4" = "%7" ] && echo '${session}'\n`);
		chmodSync(tmux, 0o700);
		vi.stubEnv('PATH', `${directory}${delimiter}${process.env.PATH}`);
		vi.stubEnv('TMUX_PANE', '%7');
		for (const name of ['TRACKER_AS', 'TRACKER_RUN_ID', 'TRACKER_ITEM_ID']) vi.stubEnv(name, '');
		await withTrackerCliChannel(use);
	});
}

const lastActor = ({ store }: TrackerCliChannel) =>
	(
		store.database.prepare('SELECT actor FROM ops ORDER BY seq DESC LIMIT 1').get() as {
			actor: string;
		}
	).actor;

test.each([
	['block', channelItem, 'waiting on a sample item'],
	['update', channelItem, '--title', 'Sample monitor target renamed']
])('a %s typed in the Chief of Staff pane is made as Chief of Staff', async (...args) => {
	await fromPane('cos', async (channel) => {
		expect((await channel.run(...args)).code).toBe(0);
		expect(lastActor(channel)).toBe('Chief of Staff');
	});
});

test('another pane, or a name given by hand, is not taken for Chief of Staff', async () => {
	await fromPane('auto-sample-r1', async (channel) => {
		await channel.run('block', channelItem, 'waiting on a sample item');
		expect(lastActor(channel)).not.toBe('Chief of Staff');
	});
	await fromPane('cos', async (channel) => {
		await channel.run('block', channelItem, 'waiting on a sample item', '--by', 'sample-worker');
		expect(lastActor(channel)).toBe('sample-worker');
	});
});

test('a flag from the Chief of Staff pane still needs the name before it can publish', async () => {
	await fromPane('cos', async (channel) => {
		await channel.run('flag', channelItem, 'Which sample fixture should we use?');
		expect(lastActor(channel)).not.toBe('Chief of Staff');
	});
});
