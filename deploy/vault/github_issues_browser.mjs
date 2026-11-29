/** Private transport for one task-owned automation Chrome tab. */
export async function openPrivateTab(port = 9333) {
	const endpoint = `http://127.0.0.1:${port}`;
	const response = await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(5_000) });
	const socketUrl = new URL((await response.json()).webSocketDebuggerUrl);
	if (
		socketUrl.origin !== `ws://127.0.0.1:${port}` ||
		!socketUrl.pathname.startsWith('/devtools/browser/')
	)
		throw new Error();
	const socket = new WebSocket(socketUrl);
	const send = await connect(socket);
	let targetId;
	try {
		({ targetId } = await send('Target.createTarget', { url: 'about:blank', background: true }));
		const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
		return {
			send: (method, params) => send(method, params, sessionId),
			async close() {
				try {
					const { success } = await send('Target.closeTarget', { targetId });
					return success === true || (await closeTarget(endpoint, targetId));
				} catch {
					return await closeTarget(endpoint, targetId);
				} finally {
					socket.close();
				}
			}
		};
	} catch {
		if (targetId) await closeTarget(endpoint, targetId);
		socket.close();
		throw new Error();
	}
}

async function closeTarget(endpoint, targetId) {
	const response = await fetch(endpoint + '/json/close/' + encodeURIComponent(targetId), {
		signal: AbortSignal.timeout(5_000)
	}).catch(() => null);
	return response?.ok === true;
}

async function connect(socket) {
	const ready = Promise.withResolvers();
	const timer = setTimeout(ready.reject, 5_000);
	socket.onopen = ready.resolve;
	socket.onerror = ready.reject;
	try {
		await ready.promise;
	} catch {
		socket.close();
		throw new Error();
	} finally {
		clearTimeout(timer);
	}
	let sequence = 0;
	const pending = new Map();
	socket.onmessage = ({ data }) => {
		const response = JSON.parse(data);
		pending.get(response.id)?.(response);
	};
	return (method, params, sessionId) =>
		new Promise((resolve, reject) => {
			const id = ++sequence;
			const timeout = setTimeout(() => {
				pending.delete(id);
				reject(new Error());
			}, 5_000);
			pending.set(id, ({ error, result }) => {
				clearTimeout(timeout);
				pending.delete(id);
				if (error) reject(new Error());
				else resolve(result);
			});
			socket.send(JSON.stringify({ id, method, params, sessionId }));
		});
}
