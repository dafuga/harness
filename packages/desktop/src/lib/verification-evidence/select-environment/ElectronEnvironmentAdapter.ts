// @harness-uid u_qpli4rkgw2
import type { ElectronEnvironmentAdapterConfig } from './ElectronEnvironmentAdapter.types';
import type {
	Environment,
	RemoteDesktopControl
} from '../../../models/development-tooling/Environment.types';

const control: (keyof RemoteDesktopControl)[] = [
	'status',
	'enable',
	'disable',
	'approvePairing',
	'denyPairing',
	'revokeDevice',
	'onStatus'
];

/**
 * The desktop app. The preload owns both objects and what is behind them, a local WebSocket to
 * the main process. The page takes them as they are and offers phone access only when the
 * control port is whole.
 */
export class ElectronEnvironmentAdapter {
	constructor(private readonly config: ElectronEnvironmentAdapterConfig) {}

	connect(): Environment {
		const { harness, harnessRemote } = this.config.host;
		const whole = control.every((name) => typeof harnessRemote?.[name] === 'function');
		return {
			kind: 'electron',
			bridge: harness,
			trackerHome:
				harness?.homeSnapshot && harness.homeChat
					? {
							read: harness.homeSnapshot,
							send: harness.homeChat,
							outgoing: harness.homeOutgoing,
							startDeviceLogin: harness.homeDeviceLogin
						}
					: undefined,
			local: true,
			host: whole ? (harnessRemote as RemoteDesktopControl) : undefined
		};
	}
}

export type { ElectronEnvironmentAdapterConfig } from './ElectronEnvironmentAdapter.types';
