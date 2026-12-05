// @harness-uid u_wzb5yxnpvg
import { randomBytes } from 'node:crypto';
import {
	closeSync,
	constants,
	fsyncSync,
	mkdirSync,
	openSync,
	readFileSync,
	writeSync
} from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import { hasUnsafeControlChars } from '../../utils/accounts-access/vaultPasswordPolicy';
import type {
	VaultPasswordAuditEntry,
	VaultPasswordAuditInput
} from './VaultPasswordAuditRepository.types';

const safeText = z
	.string()
	.min(1)
	.max(256)
	.refine((value) => !hasUnsafeControlChars(value));

const auditSchema = z.strictObject({
	action: z.enum(['new-password', 'fill-password']),
	outcome: z.enum(['stored-and-filled', 'stored', 'filled', 'failed']),
	actor: safeText,
	item: safeText,
	site: safeText,
	service: safeText,
	account: safeText,
	handle: safeText.refine((value) => value.startsWith('vault://')),
	backend: z.enum(['broker', 'mock']),
	mock: z.boolean(),
	fieldsFilled: z.number().int().min(0).max(16),
	policyLength: z.number().int().min(8).max(128).optional(),
	policySymbols: z.boolean().optional(),
	referenceId: safeText.optional(),
	errorCode: safeText.optional()
});

/**
 * Owner-only append-only audit log for Harness Vault password operations.
 * Rebuilds every record from a strict allowlist of metadata fields so secrets can never be written.
 */
export class VaultPasswordAuditRepository {
	private readonly path: string;

	constructor(directory: string) {
		mkdirSync(directory, { recursive: true, mode: 0o700 });
		this.path = join(directory, 'password-audit.jsonl');
	}

	append(input: VaultPasswordAuditInput): VaultPasswordAuditEntry {
		const parsed = auditSchema.safeParse(this.pick(input));
		if (!parsed.success) {
			throw new ExpectedCliError('Refused a malformed Vault password audit record.');
		}
		const record: VaultPasswordAuditEntry = {
			id: randomBytes(12).toString('hex'),
			time: new Date().toISOString(),
			...parsed.data
		};
		const line = Buffer.from(JSON.stringify(record) + '\n', 'utf8');
		const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND;
		const fd = openSync(this.path, flags, 0o600);
		try {
			if (writeSync(fd, line) !== line.length) {
				throw new ExpectedCliError('Partial Vault password audit write.');
			}
			fsyncSync(fd);
		} finally {
			closeSync(fd);
		}
		return record;
	}

	read(): VaultPasswordAuditEntry[] {
		try {
			const text = readFileSync(this.path, 'utf8');
			return text
				.split('\n')
				.filter(Boolean)
				.map((line) => JSON.parse(line) as VaultPasswordAuditEntry);
		} catch (error) {
			if ((error as { code?: string }).code === 'ENOENT') return [];
			throw error;
		}
	}

	private pick(input: VaultPasswordAuditInput): VaultPasswordAuditInput {
		const record: VaultPasswordAuditInput = {
			action: input.action,
			outcome: input.outcome,
			actor: input.actor,
			item: input.item,
			site: input.site,
			service: input.service,
			account: input.account,
			handle: input.handle,
			backend: input.backend,
			mock: input.mock,
			fieldsFilled: input.fieldsFilled
		};
		if (input.policyLength !== undefined) record.policyLength = input.policyLength;
		if (input.policySymbols !== undefined) record.policySymbols = input.policySymbols;
		if (input.referenceId !== undefined) record.referenceId = input.referenceId;
		if (input.errorCode !== undefined) record.errorCode = input.errorCode;
		return record;
	}
}

export type {
	VaultPasswordAuditEntry,
	VaultPasswordAuditInput
} from './VaultPasswordAuditRepository.types';
