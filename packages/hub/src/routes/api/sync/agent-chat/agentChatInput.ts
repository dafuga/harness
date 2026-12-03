// @harness-uid u_tnedxvyxhw
import { recordHeader } from '../syncEnvelope';
import { isDeviceId } from '../syncHttp';
import type { AgentChatCall } from './agentChatCall.types';

const envelopeLimit = 180_000;

function envelopeBody(body: unknown) {
	if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
	const value = body as Record<string, unknown>;
	if (Object.keys(value).some((key) => key !== 'envelope' && key !== 'target')) return null;
	const { envelope, target } = value;
	if (typeof envelope !== 'string' || envelope.length > envelopeLimit) return null;
	return { envelope, target };
}

function activeEnvelope(call: AgentChatCall, envelope: string) {
	const scope = call.chain.scopes[call.scope];
	if (!scope || scope.stale) return null;
	const header = recordHeader(envelope);
	if (!header || !header.revision || header.scope !== call.scope || header.epoch !== scope.epoch)
		return null;
	return header;
}

export function namedChatEnvelope(call: AgentChatCall, expectedId?: string) {
	const body = envelopeBody(call.body);
	if (!body) return null;
	const { envelope, target } = body;
	const header = activeEnvelope(call, envelope);
	if (!header || (expectedId !== undefined && header.objectId !== expectedId)) return null;
	if (target === undefined) return { envelope, header, target: null };
	return canDeliverTo(call, target) ? { envelope, header, target } : null;
}

function canDeliverTo(call: AgentChatCall, target: unknown): target is string {
	if (!isDeviceId(target)) return false;
	const device = call.chain.devices[target];
	return !!device?.active && device.role !== 'recovery' && device.scopes.includes(call.scope);
}
