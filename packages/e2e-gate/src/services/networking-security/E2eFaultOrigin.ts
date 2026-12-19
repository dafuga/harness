import { appendFileSync } from 'node:fs';
import {
	createServer,
	request as httpRequest,
	type IncomingMessage,
	type Server,
	type ServerResponse
} from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { AddressInfo } from 'node:net';
import { E2eConfigError } from '../../validators/verification-evidence/E2eConfigError';
import { validateTargetUrl } from '../../validators/verification-evidence/e2eTargetAllowlist';
import { applyJsonTransforms } from './faultTransform';
import type {
	E2eFaultOriginOptions,
	ForwardRequestOptions,
	MissingRuleState
} from './gateInternal.types';
import { seededRandom } from './networkProfiles';
import type {
	Fault503Rule,
	FaultOriginConfig,
	JsonTransformRule,
	OriginRequestLogEntry
} from './networkProfiles.types';

function logRequest(logFile: string | undefined, entry: OriginRequestLogEntry): void {
	if (!logFile) return;
	appendFileSync(logFile, `${JSON.stringify(entry)}\n`, 'utf8');
}

function shouldTransform(contentType: string, transforms: readonly JsonTransformRule[]): boolean {
	if (transforms.length === 0) return false;
	return contentType.includes('json') || contentType.includes('ndjson');
}

function forwardToUpstream(opts: ForwardRequestOptions): void {
	const reqFn = opts.upstream.protocol === 'https:' ? httpsRequest : httpRequest;
	const port = opts.upstream.port || (opts.upstream.protocol === 'https:' ? 443 : 80);
	const upstreamReq = reqFn(
		{
			hostname: opts.upstream.hostname,
			port,
			path: opts.req.url ?? '/',
			method: opts.req.method,
			headers: { ...opts.req.headers, host: opts.upstream.host, 'accept-encoding': 'identity' }
		},
		(upstreamRes) => {
			const status = upstreamRes.statusCode ?? 502;
			const contentType = String(upstreamRes.headers['content-type'] ?? '');
			if (!shouldTransform(contentType, opts.transforms)) {
				opts.res.writeHead(status, upstreamRes.headers);
				upstreamRes.pipe(opts.res);
				upstreamRes.on('end', () => opts.onDone(status, null));
				return;
			}
			const chunks: Buffer[] = [];
			upstreamRes.on('data', (chunk: Buffer) => chunks.push(chunk));
			upstreamRes.on('end', () => {
				const transformed = applyJsonTransforms(
					Buffer.concat(chunks).toString('utf8'),
					contentType,
					opts.transforms
				);
				const headers = { ...upstreamRes.headers };
				delete headers['content-length'];
				delete headers['transfer-encoding'];
				opts.res.writeHead(status, {
					...headers,
					'content-length': Buffer.byteLength(transformed.body)
				});
				opts.res.end(transformed.body);
				opts.onDone(status, transformed.applied ? 'json-transform' : null);
			});
		}
	);
	upstreamReq.on('error', () => {
		if (!opts.res.headersSent) opts.res.writeHead(502);
		opts.res.end('Bad Gateway');
		opts.onDone(502, null);
	});
	opts.req.pipe(upstreamReq);
}

function matchMissingRule(
	rules: MissingRuleState[],
	pathname: string,
	res: ServerResponse
): { status: number; injected: string } | null {
	for (const rule of rules) {
		if (!pathname.includes(rule.pathPattern)) continue;
		if (rule.remaining !== null && rule.remaining <= 0) continue;
		if (rule.remaining !== null) rule.remaining -= 1;
		res.writeHead(rule.status, { 'content-type': 'application/json' });
		res.end(JSON.stringify({ message: `Injected E2E missing file (${rule.status})` }));
		return { status: rule.status, injected: `missing-${rule.status}` };
	}
	return null;
}

function match503Rule(
	rule: Fault503Rule | null | undefined,
	method: string,
	pathname: string,
	random: () => number
): { status: number; headers: Record<string, string> } | null {
	if (!rule || !pathname.startsWith(rule.pathPrefix)) return null;
	if (rule.method && rule.method.toUpperCase() !== method.toUpperCase()) return null;
	if (random() >= rule.rate) return null;
	const status = rule.status ?? 503;
	const headers: Record<string, string> = { 'content-type': 'application/json' };
	if (rule.retryAfterSeconds !== undefined) {
		headers['retry-after'] = String(rule.retryAfterSeconds);
	}
	return { status, headers };
}

/** Local reverse-proxy origin for 503 and missing-file fault injection with safe NDJSON logging. */
export class E2eFaultOrigin {
	private readonly upstream: URL;
	private readonly host: string;
	private readonly requestedPort: number;
	private readonly logFile?: string;
	private server: Server | null = null;
	private config: FaultOriginConfig = {};
	private missingStates: MissingRuleState[] = [];
	private random503: () => number = seededRandom(1);
	public port = 0;

	constructor(options: E2eFaultOriginOptions) {
		const checked = validateTargetUrl(options.targetName ?? 'local', options.upstreamUrl);
		if (!checked.ok) throw new E2eConfigError(checked.reason);
		this.upstream = new URL(options.upstreamUrl);
		this.host = options.host ?? '127.0.0.1';
		this.requestedPort = options.port ?? 3345;
		this.logFile = options.logFile;
		if (options.initialFaults) this.setFaults(options.initialFaults);
	}

	setFaults(config: FaultOriginConfig): void {
		this.config = { ...config };
		this.missingStates = (config.missingFiles ?? []).map((rule) => ({
			...rule,
			remaining: rule.times ?? null
		}));
		this.random503 = seededRandom(config.http503?.seed ?? 1);
	}

	private maybeInject(method: string, pathname: string, res: ServerResponse) {
		const missing = matchMissingRule(this.missingStates, pathname, res);
		if (missing) return missing;
		const hit503 = match503Rule(this.config.http503, method, pathname, this.random503);
		if (!hit503) return null;
		res.writeHead(hit503.status, hit503.headers);
		res.end(JSON.stringify({ message: 'Injected E2E 503' }));
		return { status: hit503.status, injected: `http-${hit503.status}` };
	}

	private handleRequest(req: IncomingMessage, res: ServerResponse): void {
		const startedAt = Date.now();
		const method = req.method ?? 'GET';
		const [pathname, query = ''] = (req.url ?? '/').split('?');
		const record = (status: number, injected: string | null) =>
			logRequest(this.logFile, {
				t: new Date().toISOString(),
				method,
				path: pathname,
				query,
				status,
				durationMs: Date.now() - startedAt,
				injected
			});
		const injected = this.maybeInject(method, pathname, res);
		if (injected) {
			record(injected.status, injected.injected);
			return;
		}
		const transforms = (this.config.jsonTransforms ?? []).filter((r) =>
			pathname.includes(r.pathPattern)
		);
		forwardToUpstream({ req, res, upstream: this.upstream, transforms, onDone: record });
	}

	async start(): Promise<number> {
		this.server = createServer((req, res) => this.handleRequest(req, res));
		this.port = await new Promise<number>((resolve, reject) => {
			this.server!.once('error', reject);
			this.server!.listen(this.requestedPort, this.host, () => {
				this.server!.off('error', reject);
				resolve((this.server!.address() as AddressInfo).port);
			});
		});
		return this.port;
	}

	async stop(): Promise<void> {
		if (!this.server) return;
		await new Promise<void>((resolve) => this.server!.close(() => resolve()));
		this.server = null;
	}
}
