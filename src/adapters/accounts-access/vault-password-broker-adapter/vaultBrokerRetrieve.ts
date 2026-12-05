// @harness-uid u_pr75uaifwo
import { setTimeout as delay } from 'node:timers/promises';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { VaultSealAdapter } from '../VaultSealAdapter';
import type {
	VaultPasswordBrokerConfig,
	VaultPasswordRetrieveRequest,
	VaultPasswordRetrieveResult,
	VaultPinnedDevice
} from '../VaultPasswordBrokerAdapter.types';
import {
	approvalPayloadSchema,
	brokerSocketPost,
	claimSchema,
	loadVaultDevicePins,
	okaySchema,
	requestStatusSchema,
	requestTicketSchema
} from './vaultBrokerWire';

const seal = new VaultSealAdapter();

/** Requests sealed credential delivery over the Credential Broker Unix socket and opens it in-process. */
export async function retrieveBrokerPassword(
	config: VaultPasswordBrokerConfig,
	input: VaultPasswordRetrieveRequest
): Promise<VaultPasswordRetrieveResult> {
	const now = config.now ?? Date.now;
	const pollMs = config.pollIntervalMs ?? 750;
	const pins = loadVaultDevicePins(config.devicesFile);
	const runner = seal.runnerKey();
	const command = config.command ?? {
		executable: process.execPath,
		args: ['harness', 'vault', 'fill-password']
	};
	const ticket = await brokerSocketPost({
		socketPath: config.socketPath,
		endpoint: '/v1/session/request',
		payload: buildRequestPayload(input, runner.publicKey, command),
		schema: requestTicketSchema,
		signal: input.signal
	});
	const receipt = { requestId: ticket.requestId, receipt: ticket.receipt };
	try {
		input.onWaiting?.({
			referenceId: ticket.requestId,
			fingerprint: runner.fingerprint,
			site: input.site,
			service: input.service,
			mock: false
		});
		const claimed = await waitAndClaim({
			socketPath: config.socketPath,
			receipt,
			expiresAt: ticket.expiresAt,
			pollMs,
			now,
			signal: input.signal
		});
		const password = openApprovedPassword(claimed.approval, {
			origin: config.origin,
			pins,
			requestId: ticket.requestId,
			expectedAccount: input.account,
			open: runner.open
		});
		return { password, referenceId: ticket.requestId, backend: 'broker', mock: false };
	} finally {
		await cancelRequestQuietly(config.socketPath, receipt);
	}
}

async function waitAndClaim(ctx: {
	socketPath: string;
	receipt: { requestId: string; receipt: string };
	expiresAt: number;
	pollMs: number;
	now: () => number;
	signal?: AbortSignal;
}) {
	while (ctx.now() < ctx.expiresAt) {
		ctx.signal?.throwIfAborted();
		const { status } = await brokerSocketPost({
			socketPath: ctx.socketPath,
			endpoint: '/v1/session/status',
			payload: ctx.receipt,
			schema: requestStatusSchema,
			signal: ctx.signal
		});
		if (status === 'approved') {
			return brokerSocketPost({
				socketPath: ctx.socketPath,
				endpoint: '/v1/session/claim',
				payload: ctx.receipt,
				schema: claimSchema,
				signal: ctx.signal
			});
		}
		if (status !== 'pending') {
			throw new ExpectedCliError(`Vault credential request ended with status ${status}.`);
		}
		await delay(ctx.pollMs, undefined, { signal: ctx.signal });
	}
	throw new ExpectedCliError('Vault credential request expired before approval.');
}

function openApprovedPassword(
	approval: { deviceId: string; nonce: string; payload: string; signature: string },
	ctx: {
		origin: string;
		pins: Map<string, VaultPinnedDevice>;
		requestId: string;
		expectedAccount: string;
		open: ReturnType<VaultSealAdapter['runnerKey']>['open'];
	}
): Buffer {
	const pin = ctx.pins.get(approval.deviceId);
	const signingInput = seal.deviceSigningInput(ctx.origin, '/v1/device/decision', approval);
	const authentic =
		pin?.role === 'approver' &&
		seal.isAuthentic(seal.signingKey(pin.signingKey), signingInput, approval.signature);
	if (!authentic) {
		throw new ExpectedCliError('Vault approval signature is not from a trusted approver device.');
	}
	const parsed = approvalPayloadSchema.safeParse(
		JSON.parse(Buffer.from(approval.payload, 'base64url').toString('utf8'))
	);
	if (!parsed.success || parsed.data.requestId !== ctx.requestId) {
		throw new ExpectedCliError('Vault approval payload did not match the pending request.');
	}
	const plain = ctx.open(ctx.requestId, parsed.data.sealed);
	try {
		const secret = JSON.parse(plain.toString('utf8')) as { username?: unknown; password?: unknown };
		if (typeof secret.password !== 'string' || secret.password.length === 0) {
			throw new ExpectedCliError('Vault approval did not contain a valid password.');
		}
		if (typeof secret.username === 'string' && secret.username !== ctx.expectedAccount) {
			throw new ExpectedCliError('Vault approval username did not match the requested account.');
		}
		return Buffer.from(secret.password, 'utf8');
	} finally {
		plain.fill(0);
	}
}

function buildRequestPayload(
	input: VaultPasswordRetrieveRequest,
	sessionPublicKey: string,
	command: { executable: string; args: string[] }
) {
	return {
		itemId: input.item,
		session: input.session,
		service: input.service,
		action: input.action,
		reason: input.reason,
		websiteDomain: input.site,
		sessionPublicKey,
		command
	};
}

async function cancelRequestQuietly(
	socketPath: string,
	receipt: { requestId: string; receipt: string }
): Promise<void> {
	await brokerSocketPost({
		socketPath,
		endpoint: '/v1/session/cancel',
		payload: receipt,
		schema: okaySchema,
		signal: AbortSignal.timeout(1_500)
	}).catch(() => undefined);
}
