/* global document, CSSStyleSheet, MutationObserver */
// Runs before page scripts on each document in the task-owned tab.
export function installPrivacyMask() {
	const cover = new CSSStyleSheet();
	cover.replaceSync('* { visibility: hidden !important; } ::backdrop { opacity: 0 !important; }');
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, cover];
	const mask = () => {
		const root = document.documentElement;
		if (!root) return;
		if (!document.adoptedStyleSheets.includes(cover))
			document.adoptedStyleSheets = [...document.adoptedStyleSheets, cover];
		if (
			root.style.getPropertyValue('opacity') !== '0' ||
			root.style.getPropertyPriority('opacity') !== 'important'
		)
			root.style.setProperty('opacity', '0', 'important');
		if (root.getAttribute('aria-hidden') !== 'true') root.setAttribute('aria-hidden', 'true');
	};
	new MutationObserver(mask).observe(document, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['style', 'aria-hidden']
	});
	mask();
}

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
	const { send, listen } = await connect(socket);
	let targetId;
	try {
		({ targetId } = await send('Target.createTarget', { url: 'about:blank', background: true }));
		const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
		return {
			send: (method, params) => send(method, params, sessionId),
			listen: (method, handler) => listen(sessionId, method, handler),
			openBlankTab: () => openPrivateTab(port),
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
	const events = new Map();
	socket.onmessage = ({ data }) => {
		const response = JSON.parse(data);
		pending.get(response.id)?.(response);
		events.get(response.sessionId + ':' + response.method)?.(response.params);
	};
	const send = (method, params, sessionId) =>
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
	return {
		send,
		listen(sessionId, method, handler) {
			events.set(sessionId + ':' + method, handler);
		}
	};
}
