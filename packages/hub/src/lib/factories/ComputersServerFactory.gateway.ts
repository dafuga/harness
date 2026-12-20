import { z } from 'zod';
import type { ComputersGatewayConfig, ComputersServerDeps } from './ComputersServerFactory.types';

const NODE_NAME = /^[a-z0-9][a-z0-9.-]{0,79}$/;
const encoder = new TextEncoder();

const cleanOrigin = z.url({ protocol: /^https$/ }).refine((value) => {
	const url = new URL(value);
	return !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
});
const accessValue = z
	.string()
	.min(1)
	.max(4096)
	.regex(/^[\x21-\x7e]+$/);
const gatewaySchema = z.strictObject({
	origin: cleanOrigin,
	node: z.string().regex(NODE_NAME),
	key: z.string().min(32).max(4096),
	access: z.object({ id: accessValue, secret: accessValue }).optional()
});
const modeActionSchema = z.enum(['pause', 'drain', 'resume']);
const operatingModeSchema = z.enum(['active', 'draining', 'paused']);

export const computerLabelSchema = z.string().trim().min(1).max(180);
export const computerModeBodySchema = z.strictObject({
	mode: modeActionSchema,
	project: computerLabelSchema,
	revision: z.number().int().nonnegative().safe(),
	requestId: computerLabelSchema
});
const projectionRowSchema = z.object({
	id: z.string().min(1),
	project: z.string().nullable(),
	status: z.enum(['online', 'draining', 'paused', 'offline']),
	mode: operatingModeSchema,
	revision: z.number().int().nonnegative(),
	online: z.boolean(),
	lastSeenAt: z.number().nullable(),
	load: z.object({
		cpu: z.number().nullable(),
		memory: z.number().nullable(),
		disk: z.number().nullable()
	}),
	activeAgents: z.number().int().nonnegative(),
	activeTests: z.number().int().nonnegative(),
	testSlots: z.object({ used: z.number().int().nonnegative(), limit: z.number().nullable() }),
	testParts: z.array(
		z.object({ id: z.string(), role: z.string().optional(), status: z.string().optional() })
	),
	timersOwned: z.array(z.string())
});
export const computerListPayloadSchema = z.object({
	ok: z.literal(true),
	computers: z.array(projectionRowSchema)
});
export const computerModeSuccessSchema = z.object({
	ok: z.literal(true),
	computerId: z.string().min(1),
	project: z.string().min(1),
	mode: operatingModeSchema,
	previousMode: operatingModeSchema,
	revision: z.number().int().nonnegative(),
	idempotentReplay: z.boolean(),
	acceptedForDelivery: z.literal(true),
	requestId: z.string().min(1)
});
export const computerErrorPayloadSchema = z.object({
	ok: z.literal(false),
	code: z.string().min(1),
	error: z.string().min(1),
	mode: operatingModeSchema.optional(),
	revision: z.number().int().nonnegative().optional()
});

/** Parse the strict JSON configuration for the Tracker hub computers gateway. */
export function computersGateway(input: unknown): ComputersGatewayConfig | null {
	if (typeof input !== 'string') return null;
	try {
		return gatewaySchema.safeParse(JSON.parse(input)).data ?? null;
	} catch {
		return null;
	}
}

/** Sign and send an owner-scoped request to the Tracker hub using TrackerHMAC. */
export async function signedComputersFetch(
	method: 'GET' | 'POST',
	pathAndQuery: string,
	body: string,
	deps: ComputersServerDeps
): Promise<Response> {
	const binding = deps.gateway!;
	const digest = toHex(await crypto.subtle.digest('SHA-256', encoder.encode(body)));
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(binding.key),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const message = `${method}\n${pathAndQuery}\n${deps.now}\n${digest}`;
	const sig = toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
	return deps.fetcher(new URL(pathAndQuery, binding.origin), {
		method,
		...(method === 'POST' ? { body } : {}),
		headers: {
			authorization: `TrackerHMAC ts=${deps.now},sig=${sig}`,
			'x-tracker-node': binding.node,
			accept: 'application/json',
			...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
			...(binding.access
				? {
						'CF-Access-Client-Id': binding.access.id,
						'CF-Access-Client-Secret': binding.access.secret
					}
				: {})
		},
		redirect: 'error',
		signal: AbortSignal.timeout(18_000)
	});
}

function toHex(buffer: ArrayBuffer): string {
	return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
