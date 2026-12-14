import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { trackerHostWatchdogConfig } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogConfig';
import { measureWorkload } from '../../support/measureWorkload';

const tmux = '/fixture/bin/tmux';
const roots = ['/fixture/claude/projects'];
/** dcnuc3: a managed launcher whose configuration has no watchdog block. */
const managedLaunch = {
	repositories: {},
	managed: { tmux, stateDirectory: '/fixture/state', trackerBinDirectory: '/fixture/bin' }
};

test('launch recovery and the session watchdog read one resolved host watchdog', () =>
	measureWorkload(
		'service.projects-sessions-tracker-native-runtime',
		'host-watchdog-config',
		() => {
			expect(trackerHostWatchdogConfig({ launch: managedLaunch })).toEqual({ tmux });
			expect(
				trackerHostWatchdogConfig({ launch: managedLaunch, watchdog: { transcriptRoots: roots } })
			).toEqual({ tmux, transcriptRoots: roots });
			const explicit = { driver: '/fixture/watchdog', chiefOfStaff: true } as const;
			expect(trackerHostWatchdogConfig({ launch: managedLaunch, watchdog: explicit })).toBe(
				explicit
			);
			const driverLaunch = { repositories: {}, driver: '/fixture/launcher' };
			expect(trackerHostWatchdogConfig({ launch: driverLaunch })).toBeUndefined();
			expect(trackerHostWatchdogConfig({ watchdog: { transcriptRoots: roots } })).toEqual({
				transcriptRoots: roots
			});
			expect(trackerHostWatchdogConfig(undefined)).toBeUndefined();
		}
	));
