// @harness-uid u_gaz4okqakj
import { readFileSync } from 'node:fs';
import { request, type IncomingMessage } from 'node:http';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { VaultPinnedDevice } from '../VaultPasswordBrokerAdapter.types';

const b64u = z.string().regex(/^[A-Za-z0-9_-]+$/u);
const hexId = z.string().regex(/^[0-9a-f]{32}$/u);
const proof = z.strictObject({
	deviceId: z.string().min(1).max(64),
	nonce: b64u,
	payload: b64u.or(z.literal('')),
	signature: b64u
});

export const addRecipientSchema = z.strictObject({ proof });
export const addKeySchema = z.strictObject({
	vaultAddImportKey: b64u,
	validUntil: z.number().int().positive()
});
export const addTicketSchema = z.strictObject({
	addId: hexId,
	receipt: b64u,
	expiresAt: z.number().int().positive()
});
export const addStatusSchema = z.strictObject({
	status: z.enum([
		'staging',
		'pending',
		'delivered',
		'stored',
		'denied',
		'expired',
		'canceled',
		'already-exists',
		'missing-entry'
	])
});
export const okaySchema = z.strictObject({ ok: z.literal(true) });

export const requestTicketSchema = z.object({
	requestId: hexId,
	receipt: b64u,
	expiresAt: z.number().int().positive()
});
export const requestStatusSchema = z.object({
	status: z.enum(['pending', 'approved', 'denied', 'delivered', 'expired', 'canceled'])
});
export const claimSchema = z.object({ approval: proof });
export const approvalPayloadSchema = z.object({
	requestId: hexId,
	decision: z.literal('approve'),
	expiresAt: z.number().int().positive(),
	sealed: z.strictObject({
		senderPublicKey: b64u,
		salt: b64u,
		ciphertext: b64u
	})
});

const devicesSchema = z.object({
	devices: z.array(
		z.object({
			id: z.string().min(1),
			role: z.enum(['approver', 'recovery']),
			signingKey: b64u
		})
	)
});

/** Loads pinned approver devices from a credential-broker devices.json file. */
export function loadVaultDevicePins(devicesFile: string): Map<string, VaultPinnedDevice> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(devicesFile, 'utf8'));
	} catch {
		throw new ExpectedCliError('Could not read Vault pinned devices file.');
	}
	const result = devicesSchema.safeParse(parsed);
	if (!result.success) throw new ExpectedCliError('Invalid Vault pinned devices file.');
	return new Map(result.data.devices.map((device) => [device.id, device]));
}

/** Sends a JSON POST request over the credential-broker owner-only Unix socket. */
export function brokerSocketPost<T>(call: {
	socketPath: string;
	endpoint: string;
	payload: Record<string, unknown>;
	schema: z.ZodType<T>;
	signal?: AbortSignal;
}): Promise<T> {
	return new Promise((resolve, reject) => {
		const body = Buffer.from(JSON.stringify(call.payload), 'utf8');
		const req = request(
			{
				socketPath: call.socketPath,
				path: call.endpoint,
				method: 'POST',
				agent: false,
				signal: call.signal,
				headers: {
					'Content-Type': 'application/json',
					'Content-Length': body.length
				}
			},
			(res) => collectBrokerResponse(res, call.endpoint, call.schema, { resolve, reject })
		);
		req.setTimeout(8_000, () => req.destroy(new ExpectedCliError('Vault broker timed out.')));
		req.once('error', (error: unknown) => reject(mapBrokerSocketError(error, call.endpoint)));
		req.end(body);
	});
}

function collectBrokerResponse<T>(
	res: IncomingMessage,
	endpoint: string,
	schema: z.ZodType<T>,
	sink: { resolve: (value: T) => void; reject: (error: Error) => void }
): void {
	const status = res.statusCode ?? 503;
	const chunks: Buffer[] = [];
	let total = 0;
	res.on('data', (chunk: Buffer) => {
		total += chunk.length;
		if (total > 64 * 1024) res.destroy(new ExpectedCliError('Vault broker response too large.'));
		else chunks.push(chunk);
	});
	res.once('error', () => sink.reject(new ExpectedCliError('Vault broker channel failed.')));
	res.once('end', () => {
		const raw = Buffer.concat(chunks, total).toString('utf8');
		if (status !== 200 && status !== 201) {
			sink.reject(mapBrokerHttpError(status, endpoint, raw));
			return;
		}
		try {
			sink.resolve(schema.parse(JSON.parse(raw)));
		} catch {
			sink.reject(new ExpectedCliError(`Unexpected Vault broker response for ${endpoint}.`));
		}
	});
}

function mapBrokerHttpError(status: number, endpoint: string, raw: string): ExpectedCliError {
	let message = '';
	try {
		const parsed = JSON.parse(raw) as { error?: unknown };
		if (typeof parsed.error === 'string') message = parsed.error;
	} catch {
		// Ignore unparseable body.
	}
	if (status === 409 && endpoint.endsWith('vault-add/recipient')) {
		return new ExpectedCliError(
			'Open Harness Vault -> Requests on your paired iPhone so it publishes its vault-add key, then retry.'
		);
	}
	if (status === 75 || status === 503) {
		return new ExpectedCliError(message || 'Vault broker or Cloudflare tunnel is unavailable.');
	}
	return new ExpectedCliError(message || `Vault broker rejected ${endpoint} (HTTP ${status}).`);
}

function mapBrokerSocketError(error: unknown, endpoint: string): ExpectedCliError {
	if (error instanceof ExpectedCliError) return error;
	const code = (error as { code?: string } | undefined)?.code;
	if (code === 'ENOENT' || code === 'ECONNREFUSED') {
		return new ExpectedCliError(
			`Vault broker socket is unavailable for ${endpoint}. Start the broker or use --mock for local tests.`
		);
	}
	return new ExpectedCliError(`Vault broker request failed for ${endpoint}.`);
}
