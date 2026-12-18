// @harness-uid u_zr3oefn6in
import { randomBytes } from 'node:crypto';
import { linkSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type { VaultDevice } from './VaultDeviceRepository.types';

const record = z.strictObject({
	id: z.string().min(1),
	ownerSubject: z
		.string()
		.regex(/^\d{10,32}$/u)
		.optional(),
	role: z.literal('approver'),
	signingKey: z.string().min(1),
	decisionKey: z.string().min(1).optional()
});

/**
 * The one phone bound to a protected browser, in an executor-owned file. The first save wins:
 * replacing the phone means removing the primary record and its optional .upgrade file in the administrator step.
 */
export class VaultPhoneBindingRepository {
	constructor(private readonly file: string) {}

	find(): VaultDevice | undefined {
		const held = this.stored();
		if (!held) return undefined;
		return record.omit({ ownerSubject: true }).strip().parse(held);
	}
	private stored() {
		const primary = this.load(this.file);
		if (!primary || primary.decisionKey) return primary;
		const upgrade = this.load(this.file + '.upgrade');
		if (!upgrade) return primary;
		if (
			!upgrade.decisionKey ||
			upgrade.id !== primary.id ||
			upgrade.signingKey !== primary.signingKey
		)
			throw new ExpectedCliError('The bound phone record is unreadable.');
		return upgrade;
	}

	private load(file: string): z.infer<typeof record> | undefined {
		const text = this.read(file);
		if (text === undefined) return undefined;
		try {
			return record.parse(JSON.parse(text));
		} catch {
			throw new ExpectedCliError('The bound phone record is unreadable.');
		}
	}

	/** Returns the phone that holds the binding, which is an earlier one when it exists. */
	save(device: VaultDevice, ownerSubject?: string): VaultDevice {
		const draft = `${this.file}.${randomBytes(8).toString('hex')}`;
		writeFileSync(draft, JSON.stringify(record.parse({ ...device, ownerSubject })), {
			flag: 'wx',
			mode: 0o600
		});
		try {
			// A hard link publishes a complete record and fails when one is already there.
			linkSync(draft, this.file);
		} catch (error) {
			if ((error as { code?: string }).code !== 'EEXIST') throw error;
			if (device.decisionKey) this.upgrade(draft, device);
		} finally {
			rmSync(draft, { force: true });
		}
		if (ownerSubject && this.stored()?.ownerSubject !== ownerSubject)
			throw new ExpectedCliError('The bound owner does not match.');
		return this.find()!;
	}

	// Publish a verified second key once, and only for the original polling key.
	private upgrade(draft: string, device: VaultDevice): void {
		const held = this.find();
		if (!held || held.decisionKey || held.id !== device.id || held.signingKey !== device.signingKey)
			return;
		// The link itself commits the first pin. No lock or rename remains to finish on restart.
		try {
			linkSync(draft, this.file + '.upgrade');
		} catch (error) {
			if ((error as { code?: string }).code !== 'EEXIST') throw error;
		}
	}

	private read(file: string): string | undefined {
		try {
			return readFileSync(file, 'utf8');
		} catch (error) {
			if ((error as { code?: string }).code === 'ENOENT') return undefined;
			throw error;
		}
	}
}
