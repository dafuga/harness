// @harness-uid u_eltmiglca4
import { z } from 'zod';
import {
	privateBrowserPhonePaths,
	type PrivateBrowserPhoneService
} from '../../../services/execution-runtimes/PrivateBrowserPhoneService';
import {
	vaultPurchaseRoutes,
	vaultPurchaseProof
} from '../../../validators/accounts-access/VaultPaymentValidator';
import {
	VaultWireValidator,
	vaultChallenge,
	vaultLeaseCall,
	vaultLeaseIssue,
	vaultProof,
	vaultSessionRequest,
	vaultTicket
} from '../../../validators/accounts-access/VaultWireValidator';
import type {
	VaultBrokerRoute as Route,
	VaultBrokerServerConfig
} from '../VaultBrokerServerAdapter.types';

export const wire = new VaultWireValidator();
const queueChallengePath = '/v1/device/challenge';
const phoneQueuePath = '/v1/device/requests';
const queueChallenge = z.strictObject({
	path: z.literal(phoneQueuePath),
	expiresAt: z.number().int()
});

/** Session, device-decision and payment routes on the broker's owner-only socket. */
export function brokerRoutes(
	config: VaultBrokerServerConfig,
	browserRoutes: Record<string, Route>
): Record<string, Route> {
	const { broker, keeper, devices, payments } = config;
	const routes: Record<string, Route> = {
		'/v1/session/requests': route(vaultSessionRequest, (body, uid) => broker.create(body, uid)),
		'/v1/session/status': route(vaultTicket, (body, uid) => ({
			status: broker.status(body, uid)
		})),
		'/v1/session/claim': route(vaultTicket, (body, uid) => broker.claim(body, uid)),
		'/v1/session/cancel': route(vaultTicket, (body, uid) => ({
			status: broker.cancel(body, uid)
		})),
		'/v1/session/lease': route(vaultLeaseIssue, ({ teardown, ...ticket }, uid) =>
			keeper.issue(ticket, uid, teardown)
		),
		'/v1/session/attach': route(vaultLeaseCall, (body, uid) =>
			keeper.attach(body.lease, body.session, uid)
		),
		'/v1/session/finish': route(vaultLeaseCall, (body, uid) =>
			keeper.finish(body.lease, body.session, uid)
		),
		'/v1/device/decision': route(vaultProof, (body) => ({ status: broker.decide(body) })),
		[queueChallengePath]: route(vaultChallenge, (body) => devices.issue(body.deviceId)),
		[phoneQueuePath]: route(vaultProof, (body) => broker.queue(body)),
		...browserRoutes
	};
	if (payments) {
		routes[vaultPurchaseRoutes.queue] = route(vaultPurchaseProof, (body) => payments.queue(body));
		routes[vaultPurchaseRoutes.decision] = route(vaultPurchaseProof, (body) => ({
			status: payments.decide(body)
		}));
	}
	return routes;
}

function route<T>(schema: z.ZodType<T>, run: (body: T, uid: number | null) => unknown): Route {
	return { schema, run };
}

export function nativeQueueRoutes(
	devices: VaultBrokerServerConfig['devices'],
	signIn: VaultBrokerServerConfig['phoneSignIn']
): Record<string, Route> {
	return {
		...(signIn && { '/v1/device/bind': route(z.unknown(), (body) => signIn.bind(body)) }),
		[queueChallengePath]: route(vaultProof, (proof) => {
			const { path, expiresAt } = wire.json(
				queueChallenge,
				Buffer.from(proof.payload, 'base64url'),
				'device challenge'
			);
			return devices.issueSigned(proof, {
				requestPath: queueChallengePath,
				responsePath: path,
				expiresAt
			});
		}),
		[phoneQueuePath]: route(vaultProof, (proof) => {
			devices.authenticate(phoneQueuePath, proof, 'required');
			return { serverTime: Date.now(), requests: [] };
		})
	};
}

export function privateRoutes(delivery: PrivateBrowserPhoneService): Record<string, Route> {
	return {
		[privateBrowserPhonePaths.challenge]: route(vaultProof, (proof) => delivery.challenge(proof)),
		[privateBrowserPhonePaths.offer]: route(vaultProof, (proof) => delivery.signedOffer(proof)),
		[privateBrowserPhonePaths.submit]: route(vaultProof, async (proof) => ({
			status: (await delivery.submit(proof)) ? 'completed' : 'unavailable'
		})),
		[privateBrowserPhonePaths.viewerGrant]: route(vaultProof, (proof) => ({
			status: delivery.grantViewer(proof) ? 'approved' : 'unavailable'
		}))
	};
}
