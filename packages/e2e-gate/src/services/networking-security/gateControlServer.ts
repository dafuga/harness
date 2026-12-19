import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { E2eProfileName } from '../../validators/verification-evidence/E2eConfig.types';
import type { GateControlTarget } from './gateInternal.types';
import { NETWORK_PROFILES } from './networkProfiles';
import type { FaultOriginConfig, NetworkShapeRule } from './networkProfiles.types';

function writeJson(res: ServerResponse, status: number, payload: unknown): void {
	const body = JSON.stringify(payload);
	res.writeHead(status, {
		'content-type': 'application/json',
		'content-length': Buffer.byteLength(body)
	});
	res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
	const chunks: Buffer[] = [];
	for await (const chunk of req) {
		chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
	}
	if (chunks.length === 0) return {};
	try {
		const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
		return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

function handleProfilePost(
	body: Record<string, unknown>,
	target: GateControlTarget,
	res: ServerResponse
): void {
	const name = body.name;
	if (typeof name !== 'string' || !Object.hasOwn(NETWORK_PROFILES, name)) {
		writeJson(res, 400, { error: 'Unknown network profile.' });
		return;
	}
	const seed = typeof body.seed === 'number' && Number.isInteger(body.seed) ? body.seed : undefined;
	target.setProfile(name as E2eProfileName, seed);
	writeJson(res, 200, target.getStats());
}

async function handleControlPost(
	path: string,
	req: IncomingMessage,
	res: ServerResponse,
	target: GateControlTarget
): Promise<void> {
	const body = await readJsonBody(req);
	if (!body) {
		writeJson(res, 400, { error: 'Invalid JSON body.' });
		return;
	}
	if (path === '/stats/reset') {
		target.resetStats();
		writeJson(res, 200, target.getStats());
		return;
	}
	if (path === '/profile') {
		handleProfilePost(body, target, res);
		return;
	}
	if (path === '/offline') {
		target.setOffline(Boolean(body.offline));
		writeJson(res, 200, target.getStats());
		return;
	}
	if (path === '/rules') {
		const rules = Array.isArray(body.rules) ? (body.rules as NetworkShapeRule[]) : [];
		target.setRules(rules);
		writeJson(res, 200, { ok: true, count: rules.length });
		return;
	}
	if (path === '/faults') {
		target.setFaults(body as FaultOriginConfig);
		writeJson(res, 200, { ok: true });
		return;
	}
	writeJson(res, 404, { error: 'Not found.' });
}

/** Create the loopback HTTP control plane server for E2eNetworkGate. */
export function createGateControlServer(target: GateControlTarget): Server {
	return createServer((req, res) => {
		const path = (req.url ?? '/').split('?')[0];
		if (req.method === 'GET' && (path === '/status' || path === '/stats')) {
			writeJson(res, 200, target.getStats());
			return;
		}
		if (req.method === 'POST') {
			void handleControlPost(path, req, res, target);
			return;
		}
		writeJson(res, 404, { error: 'Not found.' });
	});
}
