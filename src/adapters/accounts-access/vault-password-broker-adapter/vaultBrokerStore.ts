// @harness-uid u_puy6tpdj57
import { setTimeout as delay } from 'node:timers/promises';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { VaultSealAdapter } from '../VaultSealAdapter';
import type {
	VaultPasswordBrokerConfig,
	VaultPasswordStoreReceipt,
	VaultPasswordStoreRequest,
	VaultPinnedDevice
} from '../VaultPasswordBrokerAdapter.types';
import { buildLoginPayloadBuffer, sealVaultAddBox, vaultKeyFingerprint } from './vaultAddSeal';
import {
	addKeySchema,
	addRecipientSchema,
	addStatusSchema,
	addTicketSchema,
	brokerSocketPost,
	loadVaultDevicePins,
	okaySchema
} from './vaultBrokerWire';

const ADD_KEY_MAX_MS = 180_000;
const ADD_MAX_MS = 300_000;
const seal = new VaultSealAdapter();

/** Executes CB-VAULT-ADD-V1 store over the Credential Broker Unix socket. */
export async function storeBrokerPassword(
	config: VaultPasswordBrokerConfig,
	input: VaultPasswordStoreRequest
): Promise<VaultPasswordStoreReceipt> {
	const now = config.now ?? Date.now;
	const pollMs = config.pollIntervalMs ?? 750;
	const pins = loadVaultDevicePins(config.devicesFile);
	const recipient = await verifiedRecipient(config, pins, now, input.signal);
	const target = buildAddTarget(recipient, input);
	const ticket = await brokerSocketPost({
		socketPath: config.socketPath,
		endpoint: '/v1/session/vault-add/start',
		payload: target,
		schema: addTicketSchema,
		signal: input.signal
	});
	const receipt = { addId: ticket.addId, receipt: ticket.receipt };
	try {
		assertAddDeadline(ticket.expiresAt - now());
		await stageBoxes({
			socketPath: config.socketPath,
			binding: {
				...target,
				origin: config.origin,
				addId: ticket.addId,
				expiresAt: ticket.expiresAt
			},
			importKey: recipient.importKey,
			receipt,
			input
		});
		input.onWaiting?.({
			referenceId: ticket.addId,
			site: input.site,
			service: input.service,
			mock: false
		});
		await waitForStored({
			socketPath: config.socketPath,
			receipt,
			expiresAt: ticket.expiresAt,
			pollMs,
			now,
			input
		});
		return { referenceId: ticket.addId, backend: 'broker', mock: false };
	} finally {
		await cancelAddQuietly(config.socketPath, receipt);
	}
}

function buildAddTarget(
	recipient: { deviceId: string; importKey: string },
	input: VaultPasswordStoreRequest
) {
	return {
		recipientDeviceId: recipient.deviceId,
		importKeyFingerprint: vaultKeyFingerprint(recipient.importKey),
		service: input.service,
		domain: input.site,
		...(input.update ? { operation: 'update' as const } : {})
	};
}

function assertAddDeadline(remaining: number): void {
	if (remaining <= 0 || remaining > ADD_MAX_MS) {
		throw new ExpectedCliError('Vault broker returned an invalid vault-add deadline.');
	}
}

async function verifiedRecipient(
	config: VaultPasswordBrokerConfig,
	pins: Map<string, VaultPinnedDevice>,
	now: () => number,
	signal?: AbortSignal
): Promise<{ deviceId: string; importKey: string }> {
	const { proof } = await brokerSocketPost({
		socketPath: config.socketPath,
		endpoint: '/v1/session/vault-add/recipient',
		payload: {},
		schema: addRecipientSchema,
		signal
	});
	const pin = pins.get(proof.deviceId);
	const signingInput = seal.deviceSigningInput(config.origin, '/v1/device/requests', proof);
	const authentic =
		pin?.role === 'approver' &&
		seal.isAuthentic(seal.signingKey(pin.signingKey), signingInput, proof.signature);
	if (!authentic) {
		throw new ExpectedCliError(
			'Vault-add recipient key does not have a valid paired phone signature.'
		);
	}
	const decoded = addKeySchema.safeParse(
		JSON.parse(Buffer.from(proof.payload, 'base64url').toString('utf8'))
	);
	if (!decoded.success) throw new ExpectedCliError('Malformed vault-add import key publication.');
	const remaining = decoded.data.validUntil - now();
	if (
		remaining <= 0 ||
		remaining > ADD_KEY_MAX_MS ||
		decoded.data.vaultAddImportKey === pin.signingKey
	) {
		throw new ExpectedCliError('Paired phone vault-add import key is expired or invalid.');
	}
	return { deviceId: proof.deviceId, importKey: decoded.data.vaultAddImportKey };
}

async function stageBoxes(ctx: {
	socketPath: string;
	binding: Parameters<typeof sealVaultAddBox>[0];
	importKey: string;
	receipt: { addId: string; receipt: string };
	input: VaultPasswordStoreRequest;
}): Promise<void> {
	const previewBuf = buildLoginPayloadBuffer(ctx.input.account);
	const loginBuf = buildLoginPayloadBuffer(ctx.input.account, ctx.input.password);
	try {
		const preview = sealVaultAddBox(ctx.binding, ctx.importKey, 'preview', previewBuf);
		const sealed = sealVaultAddBox(ctx.binding, ctx.importKey, 'login', loginBuf);
		await brokerSocketPost({
			socketPath: ctx.socketPath,
			endpoint: '/v1/session/vault-add/stage',
			payload: { ...ctx.receipt, preview, sealed },
			schema: okaySchema,
			signal: ctx.input.signal
		});
	} finally {
		previewBuf.fill(0);
		loginBuf.fill(0);
	}
}

async function waitForStored(ctx: {
	socketPath: string;
	receipt: { addId: string; receipt: string };
	expiresAt: number;
	pollMs: number;
	now: () => number;
	input: VaultPasswordStoreRequest;
}): Promise<void> {
	while (ctx.now() < ctx.expiresAt) {
		ctx.input.signal?.throwIfAborted();
		const { status } = await brokerSocketPost({
			socketPath: ctx.socketPath,
			endpoint: '/v1/session/vault-add/status',
			payload: ctx.receipt,
			schema: addStatusSchema,
			signal: ctx.input.signal
		});
		if (status === 'stored') return;
		assertPendingStatus(status, ctx.input.service);
		await delay(ctx.pollMs, undefined, { signal: ctx.input.signal });
	}
	throw new ExpectedCliError('Vault store expired before iPhone approval completed.');
}

function assertPendingStatus(status: string, service: string): void {
	if (status === 'pending' || status === 'delivered') return;
	if (status === 'already-exists') {
		throw new ExpectedCliError(
			`Vault entry ${service} already exists. Pass --update to replace it.`
		);
	}
	if (status === 'missing-entry') {
		throw new ExpectedCliError(
			`Vault entry ${service} does not exist. Omit --update to create it.`
		);
	}
	throw new ExpectedCliError(`Vault store ended with status ${status}.`);
}

async function cancelAddQuietly(
	socketPath: string,
	receipt: { addId: string; receipt: string }
): Promise<void> {
	await brokerSocketPost({
		socketPath,
		endpoint: '/v1/session/vault-add/cancel',
		payload: receipt,
		schema: okaySchema,
		signal: AbortSignal.timeout(1_500)
	}).catch(() => undefined);
}
