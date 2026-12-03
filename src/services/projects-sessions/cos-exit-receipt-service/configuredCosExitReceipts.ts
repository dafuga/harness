// @harness-uid u_oyaiboevcm
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerHostEffects } from '../tracker-native-runtime-service/nativeTrackerHostEffects.types';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { CosExitReceiptService } from '../CosExitReceiptService';
import { formatCosExitReceiptSummary } from './cosExitReceiptFormat';
import { createCosTmuxProbe } from './cosTmuxProbe';

export function configuredCosExitReceipts(
	store: TrackerPersistenceService,
	config: NonNullable<TrackerHostEffects['watchdog']>,
	now: () => number
): CosExitReceiptService | undefined {
	if (!('tmux' in config) || config.chiefOfStaff !== true || store.node !== 'daniel-primary-mbp') {
		return undefined;
	}
	const stateDirectory =
		config.cosReceiptDirectory ??
		join(homedir(), '.local', 'state', 'harness', 'tracker-native', 'cos-exit-receipts');
	return new CosExitReceiptService({
		stateDirectory,
		host: store.node,
		sessionName: 'cos',
		probe: createCosTmuxProbe({ tmux: config.tmux, sessionName: 'cos' }),
		now,
		mirror: async (receipt) => {
			recordWatchdogAlert(
				store,
				{
					itemId: 'cos-exit',
					kind: 'cos-exit',
					key: `cos-exit:${receipt.id}`,
					reason: formatCosExitReceiptSummary(receipt),
					identity: receipt.id,
					session: receipt.sessionName,
					localOnly: true
				},
				receipt.firstMissingAt
			);
		}
	});
}
