import { closeSync, constants, fsyncSync, openSync, writeSync } from 'node:fs';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type { PrivateBrowserSwitchRecord } from '../../services/execution-runtimes/PrivateBrowserSwitchService.types';

/** The executor's own list of every switch: when, who started it, why and how it ended. */
export class PrivateBrowserSwitchRepository {
	constructor(private readonly path: string) {}

	/** Rebuilt from its named fields, so no address or account can enter the list. */
	append({ at, startedBy, reason, outcome, browser }: PrivateBrowserSwitchRecord): void {
		const line = Buffer.from(JSON.stringify({ at, startedBy, reason, outcome, browser }) + '\n');
		const { O_WRONLY, O_CREAT, O_APPEND, O_NOFOLLOW } = constants;
		const fd = openSync(this.path, O_WRONLY | O_CREAT | O_APPEND | O_NOFOLLOW, 0o600);
		try {
			if (writeSync(fd, line) !== line.length) throw new ExpectedCliError('Partial switch record.');
			fsyncSync(fd);
		} finally {
			closeSync(fd);
		}
	}
}
