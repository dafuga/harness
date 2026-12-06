// @harness-uid u_zr3oefn6in
import { randomBytes } from 'node:crypto';
import { linkSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type { VaultDevice } from './VaultDeviceRepository.types';

const record = z.strictObject({
	id: z.string().min(1),
	role: z.literal('approver'),
	signingKey: z.string().min(1)
});

/**
 * The one phone bound to a protected browser, in an executor-owned file. The first save wins:
 * replacing the phone means removing the file in the administrator step.
 */
export class VaultPhoneBindingRepository {
	constructor(private readonly file: string) {}

	find(): VaultDevice | undefined {
		const text = this.read();
		if (text === undefined) return undefined;
		try {
			return record.parse(JSON.parse(text));
		} catch {
			throw new ExpectedCliError('The bound phone record is unreadable.');
		}
	}

	/** Returns the phone that holds the binding, which is an earlier one when it exists. */
	save(device: VaultDevice): VaultDevice {
		const draft = `${this.file}.${randomBytes(8).toString('hex')}`;
		writeFileSync(draft, JSON.stringify(record.parse(device)), { flag: 'wx', mode: 0o600 });
		try {
			// A hard link publishes a complete record and fails when one is already there.
			linkSync(draft, this.file);
		} catch (error) {
			if ((error as { code?: string }).code !== 'EEXIST') throw error;
		} finally {
			rmSync(draft, { force: true });
		}
		return this.find()!;
	}

	private read(): string | undefined {
		try {
			return readFileSync(this.file, 'utf8');
		} catch (error) {
			if ((error as { code?: string }).code === 'ENOENT') return undefined;
			throw error;
		}
	}
}
