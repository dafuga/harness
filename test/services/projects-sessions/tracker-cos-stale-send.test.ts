import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { trackerWatchdogPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import { claudePaneFixture } from '../../support/claudePaneFixture';
import { withTempDir } from '../../support/temporary';

test('tmuxPort.send skips delivery when stillCurrent becomes false after pane scan', () =>
	withTempDir('hnt-cos-stale-scan-', async (root) => {
		const tmux = join(root, 'tmux');
		writeFileSync(tmux, `#!${process.execPath}\n${claudePaneFixture}`, { mode: 0o700 });
		const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 10, 27, 15));
		try {
			const port = trackerWatchdogPort({ tmux, chiefOfStaff: true }, 'daniel-primary-mbp');
			const alert = {
				id: 'a1',
				item_id: 'item001',
				kind: 'overdue',
				host: 'daniel-primary-mbp',
				identity: 'i',
				key: 'k',
				reason: 'Stale?',
				at: Date.UTC(2026, 10, 27, 15)
			};
			await expect(
				port.send([alert], new AbortController().signal, {
					backlog: false,
					stillCurrent: () => false
				})
			).resolves.toBe(false);
			expect(existsSync(join(root, 'commands'))).toBe(false);
		} finally {
			nowSpy.mockRestore();
		}
	}));
