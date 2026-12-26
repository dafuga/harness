import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { z } from 'zod';
import type { SessionRecord } from '../../models/accounts-access/HubAuthStore.types';
import { fromBase64Url } from '../../routes/api/sync/syncBase64';

const access = checkAccess({
	who: 'owner',
	allow: [{ kind: 'native', resource: 'projects' }]
});
const confirmBrowserReceipt = confirmReceipt({ outcomes: ['matched'] });

const binary = (length: number) =>
	z.string().refine((value) => fromBase64Url(value)?.length === length);
const proof = z.strictObject({
	deviceId: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
	nonce: binary(32),
	signature: binary(64),
	payload: z.string().refine((value) => (fromBase64Url(value)?.length ?? Infinity) <= 350000)
});
const identifier = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const deadline = z.int().refine((value) => value > Date.now());
const offer = z.strictObject({
	executor: identifier,
	origin: z
		.string()
		.max(255)
		.refine(
			(value) =>
				value.startsWith('https://') && URL.canParse(value) && new URL(value).origin === value
		),
	tabId: identifier,
	field: identifier,
	fields: z
		.array(identifier)
		.min(2)
		.max(8)
		.refine((names) => new Set(names).size === names.length)
		.optional(),
	recipeDigest: digest,
	action: identifier,
	requestId: z.uuid(),
	runnerFingerprint: digest,
	runnerPublicKey: binary(32),
	expiresAt: deadline
});

const receipts = new Map<string, z.ZodType>([
	['/v1/private-browser/challenge', z.object({ nonce: binary(32), expiresAt: deadline })],
	[
		'/v1/private-browser/offer',
		z.union([z.object({ offer: z.null() }), z.object({ offer, signature: binary(64) })])
	],
	[
		'/v1/private-browser/submit',
		z.object({ status: z.enum(['completed', 'refused', 'unavailable']) })
	],
	['/v1/private-browser/viewer-grant', z.object({ status: z.enum(['approved', 'unavailable']) })]
]);

const allowedPaths = new Set([
	'assert',
	'/v1/device/bind',
	'/v1/device/challenge',
	'/v1/device/requests',
	'/v1/device/decision',
	'/v1/device/imports',
	'/api/cloud-grants/list',
	'/api/cloud-grants/approve',
	'/api/cloud-grants/deny',
	'/api/cloud-grants/revoke'
]);

/** The broker verifies the signature and consumes the path-bound nonce. Hub never issues a browser grant. */
export function SecureBrowserServerFactory(session: SessionRecord, owner: unknown) {
	if (
		typeof owner !== 'string' ||
		!access(session, owner).allowed ||
		session.revokedAt !== null ||
		!Number.isSafeInteger(session.expiresAt) ||
		session.expiresAt <= Date.now()
	)
		return null;
	return {
		permits(path: string, body: string) {
			if (session.revokedAt !== null || session.expiresAt <= Date.now()) return false;
			if (!path.startsWith('/v1/private-browser/')) return allowedPaths.has(path);
			try {
				return receipts.has(path) && proof.safeParse(JSON.parse(body)).success;
			} catch {
				return false;
			}
		},
		receipt(path: string) {
			return receipts.get(path);
		},
		confirm(path: string, value: unknown) {
			const schema = receipts.get(path);
			return confirmBrowserReceipt(value, {
				parse: (raw) => {
					const parsed = schema?.safeParse(raw);
					return parsed?.success ? parsed.data : undefined;
				},
				match: () => 'matched'
			});
		}
	};
}
