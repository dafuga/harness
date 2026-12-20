import { request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { connect as netConnect, type Socket } from 'node:net';
import {
	effectivePort,
	isAllowedProxyTarget
} from '../../validators/verification-evidence/e2eTargetAllowlist';
import type { GateRequestEnv, ShapingContext } from './gateInternal.types';
import type { NetworkShapeRule } from './networkProfiles.types';
import { computeShapeDecision, pipeShapedSocket } from './socketShaper';

function parseConnectTarget(raw: string): { host: string; port: number } | null {
	const idx = raw.lastIndexOf(':');
	if (idx <= 0) return null;
	const host = raw.slice(0, idx).replace(/^\[|\]$/g, '');
	const port = Number(raw.slice(idx + 1));
	if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
	return { host, port };
}

function findMatchingRule(
	urlPath: string,
	rules: readonly NetworkShapeRule[]
): NetworkShapeRule | undefined {
	return rules.find((rule) => urlPath.includes(rule.pathPattern));
}

function bridgeTunnel(
	clientSocket: Socket,
	upstream: Socket,
	head: Buffer,
	shape: { ctx: ShapingContext; dropAfterBytes: number | null }
): void {
	const { ctx, dropAfterBytes } = shape;
	clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
	if (head.length > 0) upstream.write(head);
	pipeShapedSocket({
		source: clientSocket,
		target: upstream,
		limiter: ctx.upLimiter,
		direction: 'up',
		dropAfterBytes: null,
		stats: ctx.stats
	});
	pipeShapedSocket({
		source: upstream,
		target: clientSocket,
		limiter: ctx.downLimiter,
		direction: 'down',
		dropAfterBytes,
		stats: ctx.stats
	});
}

/** Handle an HTTP CONNECT tunnel request through the network gate. */
export function handleProxyConnect(
	req: IncomingMessage,
	clientSocket: Socket,
	head: Buffer,
	env: GateRequestEnv
): void {
	const ctx = env.getContext();
	ctx.stats.requests += 1;
	env.trackSocket(clientSocket);

	const target = parseConnectTarget(req.url ?? '');
	if (!target || !isAllowedProxyTarget(target.host, target.port, env.allowedOrigins)) {
		ctx.stats.dropped += 1;
		clientSocket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
		return;
	}
	if (env.isOffline()) {
		ctx.stats.dropped += 1;
		clientSocket.destroy();
		return;
	}
	const decision = computeShapeDecision(ctx);
	if (decision.hang) return;

	const openTunnel = () => {
		if (clientSocket.destroyed || env.isOffline()) {
			clientSocket.destroy();
			return;
		}
		const upstream = netConnect(target.port, target.host, () => {
			env.trackSocket(upstream);
			bridgeTunnel(clientSocket, upstream, head, { ctx, dropAfterBytes: decision.dropAfterBytes });
		});
		upstream.on('error', () => clientSocket.destroy());
	};

	if (decision.delayMs > 0) setTimeout(openTunnel, decision.delayMs);
	else openTunnel();
}

function forwardHttp(
	req: IncomingMessage,
	res: ServerResponse,
	targetUrl: URL,
	ctx: ShapingContext
): void {
	const upstreamReq = httpRequest(
		{
			hostname: targetUrl.hostname,
			port: targetUrl.port || 80,
			path: `${targetUrl.pathname}${targetUrl.search}`,
			method: req.method,
			headers: { ...req.headers, host: targetUrl.host }
		},
		(upstreamRes) => {
			res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
			upstreamRes.on('data', (chunk: Buffer) => {
				ctx.stats.bytesDown += chunk.length;
			});
			upstreamRes.pipe(res);
		}
	);
	upstreamReq.on('error', () => {
		if (!res.headersSent) res.writeHead(502);
		res.end('Bad Gateway');
	});
	req.on('data', (chunk: Buffer) => {
		ctx.stats.bytesUp += chunk.length;
	});
	req.pipe(upstreamReq);
}

function parseProxyUrl(raw: string | undefined): URL | null {
	try {
		return new URL(raw ?? '');
	} catch {
		return null;
	}
}

function applyRuleOverride(
	rule: NetworkShapeRule | undefined,
	req: IncomingMessage,
	res: ServerResponse,
	ctx: ShapingContext
): boolean {
	if (!rule) return false;
	if (rule.drop) {
		ctx.stats.dropped += 1;
		req.socket.destroy();
		return true;
	}
	if (rule.status) {
		ctx.stats.shaped += 1;
		res.writeHead(rule.status, { 'content-type': 'application/json' });
		res.end(JSON.stringify({ message: `Injected E2E status ${rule.status}` }));
		return true;
	}
	return false;
}

/** Handle a plain HTTP proxy request through the network gate. */
export function handleProxyHttp(
	req: IncomingMessage,
	res: ServerResponse,
	env: GateRequestEnv
): void {
	const ctx = env.getContext();
	ctx.stats.requests += 1;

	const targetUrl = parseProxyUrl(req.url);
	if (!targetUrl) {
		res.writeHead(400);
		res.end('Invalid proxy URL');
		return;
	}
	if (!isAllowedProxyTarget(targetUrl.hostname, effectivePort(targetUrl), env.allowedOrigins)) {
		ctx.stats.dropped += 1;
		res.writeHead(403);
		res.end('Target not in E2E allowlist');
		return;
	}
	if (env.isOffline()) {
		ctx.stats.dropped += 1;
		req.socket.destroy();
		return;
	}
	const rule = findMatchingRule(targetUrl.pathname, env.getRules());
	if (applyRuleOverride(rule, req, res, ctx)) return;
	const decision = computeShapeDecision(ctx);
	if (decision.hang) return;
	const delayMs = rule?.latencyMs ?? decision.delayMs;
	if (delayMs > 0) setTimeout(() => forwardHttp(req, res, targetUrl, ctx), delayMs);
	else forwardHttp(req, res, targetUrl, ctx);
}
