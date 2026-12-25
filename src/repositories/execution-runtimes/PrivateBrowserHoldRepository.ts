import { closeSync, fsyncSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import {
	readPrivateFile,
	writePrivateFile
} from '../../adapters/execution-runtimes/mythos-secret-store/privateFileStore';
import type { PrivateBrowserHold } from '../../services/execution-runtimes/PrivateBrowserGateService.types';

const released = 'released\n';

/**
 * Whether the agent must stay out until a person's page is checked. That one fact is all it stores,
 * so it survives an executor restart. A missing, unreadable or altered file counts as held.
 */
export class PrivateBrowserHoldRepository implements PrivateBrowserHold {
	private value: boolean;

	constructor(private readonly path: string) {
		this.value = !this.saysReleased();
	}

	get held(): boolean {
		return this.value;
	}

	keep(): boolean {
		this.value = true;
		return this.write('held\n');
	}

	release(): void {
		this.value = !(this.write(released) && this.saysReleased());
	}

	private saysReleased(): boolean {
		try {
			return readPrivateFile(this.path, 16) === released;
		} catch {
			return false;
		}
	}

	/** True once it would also survive a power cut. */
	private write(text: string): boolean {
		try {
			writePrivateFile(this.path, text);
			const directory = openSync(dirname(this.path), 'r');
			try {
				fsyncSync(directory);
			} finally {
				closeSync(directory);
			}
			return true;
		} catch {
			return false;
		}
	}
}
