// @harness-uid u_gyoq72bc3g
import {
	controlledTrackerExecutable,
	runTrackerHostCommand
} from '../../projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import type { TelegramTransport } from '../TelegramAdapter.types';
import { TelegramAdapterError } from './TelegramAdapterError';

/** Uses a Vault-owned driver pinned to one installation. Its stdin and stdout contain no token. */
export function telegramVaultTransport(driver: string): TelegramTransport {
	const executable = controlledTrackerExecutable(driver);
	return {
		async call(method, body, signal) {
			const result = await runTrackerHostCommand(executable, [], signal, {
				input: JSON.stringify({ method, body }),
				maxBuffer: 2 * 1024 * 1024
			});
			if (result.code !== 0) throw new TelegramAdapterError('Telegram Vault transport unavailable');
			try {
				return JSON.parse(result.stdout) as unknown;
			} catch {
				throw new TelegramAdapterError('Telegram Vault transport returned an invalid response');
			}
		}
	};
}
