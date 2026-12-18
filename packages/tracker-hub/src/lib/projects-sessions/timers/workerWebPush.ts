import type { WebPushConfig } from '../../../../../../src/services/projects-sessions/tracker-web-push-service/webPush.types';
import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import type { WebPushSink } from './timers.types';
import { encryptWebPush } from '../../../../../../src/services/projects-sessions/tracker-web-push-service/encryptWebPush';
import { isWebPushEndpoint } from '../../../../../../src/utils/projects-sessions/isWebPushEndpoint';
import { webPushContract } from '../../../../../../src/utils/projects-sessions/webPushContract';

function pushConfig(env: TrackerHubEnv): WebPushConfig {
	try {
		const config = JSON.parse(String(env.TRACKER_WEB_PUSH_CONFIG));
		const url = new URL(config.hubOrigin);
		if (
			config.version === 1 &&
			url.protocol === 'https:' &&
			url.origin === config.hubOrigin &&
			typeof config.publicKey === 'string' &&
			/^[\w-]{87}$/.test(config.publicKey) &&
			typeof config.privateKey === 'string' &&
			/^[\w-]{43}$/.test(config.privateKey)
		)
			return config;
	} catch {
		/* Never include the input in the persisted failure. */
	}
	throw new Error('Web Push configuration unavailable');
}

const encode = (input: unknown) => Buffer.from(JSON.stringify(input)).toString('base64url');

async function signature(config: WebPushConfig, endpoint?: string) {
	const point = Buffer.from(config.publicKey, 'base64url');
	const key = await crypto.subtle.importKey(
		'jwk',
		{
			kty: 'EC',
			crv: 'P-256',
			x: point.subarray(1, 33).toString('base64url'),
			y: point.subarray(33).toString('base64url'),
			d: config.privateKey
		},
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['sign']
	);
	const iat = Math.floor(Date.now() / 1000);
	const claims = endpoint
		? { aud: new URL(endpoint).origin, exp: iat + 3600, sub: config.hubOrigin }
		: { aud: config.hubOrigin, sub: webPushContract.senderSubject, iat, exp: iat + 120 };
	const header = { typ: endpoint ? 'JWT' : webPushContract.senderTokenType, alg: 'ES256' };
	const body = encode(header) + '.' + encode(claims);
	const signed = await crypto.subtle.sign(
		{ name: 'ECDSA', hash: 'SHA-256' },
		key,
		new TextEncoder().encode(body)
	);
	return body + '.' + Buffer.from(signed).toString('base64url');
}

async function sender(config: WebPushConfig, report?: unknown) {
	const response = await fetch(config.hubOrigin + '/api/push/sender', {
		method: report ? 'POST' : 'GET',
		body: JSON.stringify(report),
		redirect: 'manual',
		headers: {
			authorization: 'Bearer ' + (await signature(config)),
			'content-type': 'application/json'
		},
		signal: AbortSignal.timeout(10000)
	});
	if (!response.ok) throw new Error('Push sender request failed');
	return response;
}

export function workerWebPush(env: TrackerHubEnv): WebPushSink {
	return {
		readSenderView: () => readView(env),
		async send({ endpoint, keys }, { title, body, itemIds }) {
			try {
				if (!isWebPushEndpoint(endpoint)) return 'failed';
				const config = pushConfig(env);
				const needs = itemIds.length === 1 ? itemIds[0] : 'all';
				const sealed = encryptWebPush(Buffer.from(JSON.stringify({ title, body, needs })), keys);
				const response = await fetch(endpoint, {
					method: 'POST',
					redirect: 'manual',
					signal: AbortSignal.timeout(10000),
					body: new Uint8Array(sealed),
					headers: {
						authorization:
							'vapid t=' + (await signature(config, endpoint)) + ', k=' + config.publicKey,
						'content-encoding': 'aes128gcm',
						'content-type': 'application/octet-stream',
						ttl: '900',
						topic: 'harness-needs-you',
						urgency: 'high'
					}
				});
				await response.body?.cancel();
				if (response.status === 404 || response.status === 410) return 'gone';
				return response.ok ? 'delivered' : 'failed';
			} catch {
				return 'failed';
			}
		},
		async reportDelivery(report) {
			await (await sender(pushConfig(env), report)).body?.cancel();
		}
	};
}

async function readView(env: TrackerHubEnv) {
	try {
		const view = await (
			await sender(pushConfig(env))
		).json<Awaited<ReturnType<WebPushSink['readSenderView']>>>();
		const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
		if (
			typeof view.quiet.enabled !== 'boolean' ||
			!clock.test(view.quiet.start) ||
			!clock.test(view.quiet.end) ||
			!Array.isArray(view.subscriptions) ||
			view.subscriptions.length > webPushContract.maxSubscriptions ||
			!view.subscriptions.every(
				({ endpoint, keys }) =>
					typeof endpoint === 'string' &&
					isWebPushEndpoint(endpoint) &&
					typeof keys.p256dh === 'string' &&
					keys.p256dh.length <= 200 &&
					typeof keys.auth === 'string' &&
					keys.auth.length <= 100
			)
		)
			throw new Error('Invalid sender response');
		return view;
	} catch {
		throw new Error('Web Push sender unavailable');
	}
}
