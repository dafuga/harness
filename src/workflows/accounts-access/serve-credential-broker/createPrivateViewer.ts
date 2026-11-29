// @harness-uid u_ydbpwntlfp
import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { PrivateBrowserGateService } from '../../../services/execution-runtimes/PrivateBrowserGateService';
import { PrivateBrowserViewerService } from '../../../services/execution-runtimes/PrivateBrowserViewerService';
import type { PrivateBrowserViewerDriver } from '../serveCredentialBroker.types';

const run = promisify(execFile);

export function createPrivateViewer(
	driver: PrivateBrowserViewerDriver,
	gate: PrivateBrowserGateService,
	deviceId: string
) {
	const { port, prepare, tracker, remote, pairedDevice } = driver;
	if (
		!Number.isInteger(port) ||
		port < 0 ||
		port > 65535 ||
		typeof prepare !== 'function' ||
		(pairedDevice !== 'vault' && !/^[a-f0-9]{64}$/u.test(pairedDevice))
	) {
		throw new ExpectedCliError(
			'Private viewer requires a port, paired device and reviewed preparation.'
		);
	}
	const notice = trackerViewerNotice(tracker, remote?.host ?? '');
	const service = new PrivateBrowserViewerService({ ...driver, gate, deviceId });
	return {
		service,
		port,
		prepare,
		grant:
			pairedDevice === 'vault'
				? {
						deviceId,
						approve: (code: string) => remote.devices.approve(code, 'exclusive')
					}
				: undefined,
		show: async (requestId: string) => {
			if (!service.show(requestId)) return false;
			await notice();
			return true;
		}
	};
}

function trackerViewerNotice(tracker: PrivateBrowserViewerDriver['tracker'], host: string) {
	if (
		!tracker ||
		!isAbsolute(tracker.executable) ||
		!/^[a-z0-9]{6,24}$/u.test(tracker.item) ||
		!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/u.test(host)
	) {
		throw new ExpectedCliError(
			'Private viewer requires a Tracker item, executable and Access host.'
		);
	}
	const question = `Open the private browser to enter the requested information and tap Done. https://${host}/`;
	return async () => {
		await run(
			tracker.executable,
			[
				'flag',
				tracker.item,
				question,
				'--option',
				'Use the private viewer=Follow the viewer link and tap Done there.',
				'--option',
				'Skip this request=Let the private window expire without submitting.',
				'--recommend',
				'1'
			],
			{ timeout: 15_000, maxBuffer: 16_384 }
		);
	};
}
