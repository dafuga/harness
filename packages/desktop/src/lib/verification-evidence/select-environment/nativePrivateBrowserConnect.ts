import type {
	PrivateBrowserConnect,
	PrivateBrowserHooks,
	PrivateBrowserPeer
} from '$reports/components/projects-sessions/hub-home/PrivateBrowserViewer.types';
import type { RemoteNativePlugin } from '../../../models/development-tooling/Environment.types';

async function openNativePeer(
	plugin: RemoteNativePlugin,
	hostId: string,
	hooks: PrivateBrowserHooks
): Promise<PrivateBrowserPeer> {
	hooks.signal.throwIfAborted();
	let sessionId = '';
	let closed = false;
	const codeHandle = plugin.addListener('privateBrowserCode', (ev) => {
		if (!closed && (!sessionId || ev.sessionId === sessionId)) hooks.code(ev.code ?? undefined);
	});
	const lostHandle = plugin.addListener('privateBrowserLost', (ev) => {
		if (!closed && sessionId && ev.sessionId === sessionId) {
			closed = true;
			cleanup();
			hooks.lost();
		}
	});
	const cleanup = () => {
		void codeHandle.then((h) => h.remove());
		void lostHandle.then((h) => h.remove());
	};
	const onAbort = () => {
		if (closed) return;
		closed = true;
		cleanup();
		void plugin.privateBrowserClose?.(sessionId ? { sessionId } : {});
	};
	hooks.signal.addEventListener('abort', onAbort, { once: true });
	try {
		const reply = await plugin.privateBrowserOpen!({ hostId });
		sessionId = reply.sessionId;
		if (closed || hooks.signal.aborted) {
			void plugin.privateBrowserClose?.({ sessionId });
			throw new Error('Private browser connection cancelled.');
		}
		hooks.signal.removeEventListener('abort', onAbort);
		return {
			request: async (method, input = {}) =>
				(await plugin.privateBrowserRequest!({ sessionId, method, input })).value,
			close: () => {
				if (closed) return;
				closed = true;
				cleanup();
				void plugin.privateBrowserClose?.({ sessionId });
			}
		};
	} catch (error) {
		hooks.signal.removeEventListener('abort', onAbort);
		cleanup();
		throw error;
	}
}

/** Native iOS private-browser viewer connector backed by HarnessRemotePlugin. */
export function nativePrivateBrowserConnect(
	plugin: RemoteNativePlugin
): PrivateBrowserConnect | undefined {
	if (!plugin.privateBrowserOpen || !plugin.privateBrowserRequest || !plugin.privateBrowserClose) {
		return undefined;
	}
	return ({ hostId }, hooks) => openNativePeer(plugin, hostId, hooks);
}
