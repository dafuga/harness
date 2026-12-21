// @harness-uid u_gvqtr5mdwv

/**
 * Self-contained Worker script so it bundles cleanly into `bun build --compile` binaries
 * with zero external file dependencies. Serves /health immediately and /status within probeMs
 * (falling back to the last published snapshot when the main thread blocks on SQLite/spawn).
 */
export const trackerStatusWorkerScript = `
const host = '127.0.0.1';
const nativePrefix = '/native/v1';
let server;
let cfg;
let cached = null;

function allowedLocal(request, origin) {
	const incoming = request.headers.get('origin');
	return request.headers.get('host') === origin.slice(7) && (!incoming || incoming === origin);
}

function unavailable() {
	return Response.json({ error: 'Tracker service is not ready' }, { status: 503 });
}

function cachedStatus() {
	if (!cached) return unavailable();
	try {
		const data = JSON.parse(cached.body);
		return Response.json({ ...data, status_cached: true, status_age_ms: Math.max(0, Date.now() - cached.at) });
	} catch {
		return unavailable();
	}
}

function backendUrl(url) {
	return 'http://' + host + ':' + cfg.backendPort + url.pathname + url.search;
}

function forwardHeaders(request) {
	const headers = new Headers(request.headers);
	const backendOrigin = 'http://' + host + ':' + cfg.backendPort;
	headers.set('host', backendOrigin.slice(7));
	if (headers.has('origin')) headers.set('origin', backendOrigin);
	return headers;
}

async function handleStatus(request, url) {
	try {
		const res = await fetch(backendUrl(url), {
			method: 'GET',
			headers: forwardHeaders(request),
			redirect: 'manual',
			signal: AbortSignal.any([request.signal, AbortSignal.timeout(cfg.probeMs)])
		});
		if (res.ok) {
			const body = await res.text();
			cached = { body, at: Date.now() };
			return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
		}
		if (cached && res.status === 503) return cachedStatus();
		return new Response(res.body, { status: res.status, headers: res.headers });
	} catch {
		return cachedStatus();
	}
}

async function proxy(request, url) {
	const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
	try {
		const res = await fetch(backendUrl(url), {
			method: request.method,
			headers: forwardHeaders(request),
			body: hasBody ? request.body : undefined,
			redirect: 'manual',
			signal: request.signal
		});
		return new Response(res.body, { status: res.status, headers: res.headers });
	} catch {
		return unavailable();
	}
}

function route(request, activeServer) {
	const origin = 'http://' + host + ':' + activeServer.port;
	if (!allowedLocal(request, origin))
		return Response.json({ error: 'loopback request required' }, { status: 403 });
	const url = new URL(request.url);
	let path = url.pathname;
	const isNative = path.startsWith(nativePrefix + '/');
	if (isNative) path = path.slice(nativePrefix.length);
	if (request.method === 'GET' && (path === '/health' || path === '/status')) {
		if (
			isNative &&
			(request.headers.get('x-harness-tracker-node') !== cfg.node ||
				request.headers.get('x-harness-tracker-role') !== cfg.role)
		) {
			return Response.json({ error: 'Tracker node or role does not match' }, { status: 409 });
		}
		if (path === '/health') {
			return Response.json({
				app: 'tracker',
				version: 'harness-native',
				ok: true,
				pid: cfg.pid,
				node: cfg.node,
				role: cfg.role
			});
		}
		return handleStatus(request, url);
	}
	activeServer.timeout(request, 120);
	return proxy(request, url);
}

self.onmessage = async (event) => {
	const msg = event.data;
	if (msg.type === 'snapshot') {
		cached = { body: msg.body, at: msg.at };
		return;
	}
	if (msg.type === 'start') {
		cfg = msg;
		try {
			server = Bun.serve({
				hostname: host,
				port: msg.port,
				reusePort: false,
				idleTimeout: 60,
				fetch: (request, activeServer) => route(request, activeServer)
			});
			self.postMessage({ type: 'ready', port: server.port });
		} catch (error) {
			self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
		}
		return;
	}
	if (msg.type === 'close') {
		try {
			if (server) await server.stop(true);
		} finally {
			self.postMessage({ type: 'closed' });
		}
	}
};
`;
