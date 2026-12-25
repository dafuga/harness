import {
	RemoteFailure,
	remoteIdentity,
	shownViewerCode,
	type DeviceConnectionService,
	type RemoteAttachment
} from '../../../../remote/src/index';
import type {
	PrivateBrowserHooks,
	PrivateBrowserPeer,
	PrivateBrowserWay
} from './admitPrivateBrowser.types';

/** A code lasts two minutes and the computer allows ten tries in ten minutes. */
const rounds = 5;

const offers = ({ methods }: RemoteAttachment, method: string) =>
	(methods as readonly string[]).includes(method);

function ended(connection: DeviceConnectionService, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		connection.onStatus((state) => {
			if (state !== 'online') resolve();
		});
		signal.addEventListener('abort', () => resolve(), { once: true });
	});
}

/** Shows the code until the computer ends the wait: approved, refused or too late. */
async function showCode(
	way: PrivateBrowserWay,
	credentials: Awaited<ReturnType<PrivateBrowserWay['pair']>>,
	connection: DeviceConnectionService,
	{ code, signal }: PrivateBrowserHooks
): Promise<void> {
	const over = ended(connection, signal);
	const value = await shownViewerCode(credentials, (method, input) =>
		connection.wire.request(method as never, input)
	);
	await way.shown.keep();
	if (!signal.aborted) code(value);
	await over;
	if (!signal.aborted) code(undefined);
}

function peerOf(connection: DeviceConnectionService, hooks: PrivateBrowserHooks) {
	let over = false;
	connection.onStatus((state) => {
		if (state === 'online' || over) return;
		over = true;
		if (!hooks.signal.aborted) hooks.lost();
	});
	const peer: PrivateBrowserPeer = {
		request: (method, input) => connection.wire.request(method as never, input),
		close: () => {
			over = true;
			connection.close();
			connection.wire.close();
		}
	};
	return peer;
}

/**
 * Connects to the browser's computer. A device it does not know shows a code first and sees nothing
 * until the iPhone Vault confirmed it. A computer that opens without ever having asked this device
 * for a code is refused, because a false one could show a false page and collect what is typed.
 */
export async function admitPrivateBrowser(
	hostId: string,
	way: PrivateBrowserWay,
	hooks: PrivateBrowserHooks
): Promise<PrivateBrowserPeer> {
	let admitted = false;
	for (let round = 0; round < rounds; round++) {
		hooks.signal.throwIfAborted();
		const credentials = await way.pair();
		if ((await remoteIdentity(credentials.hostKey)) !== hostId)
			throw new RemoteFailure('failed', 'The Hub answered for a different computer.');
		const open = async () => {
			hooks.signal.throwIfAborted();
			const connection = way.open(credentials);
			// Once it is let in, only `close` ends it, so control can still be handed back first.
			const leave = () => admitted || connection.close();
			hooks.signal.addEventListener('abort', leave, { once: true });
			return { connection, attached: await connection.connect() };
		};
		let { connection, attached } = await open();
		if (offers(attached, 'browserPair')) {
			await showCode(way, credentials, connection, hooks);
			connection.close();
			const next = await open().catch(() => undefined);
			if (!next) continue;
			({ connection, attached } = next);
		}
		if (offers(attached, 'browserFrame')) {
			admitted = await way.shown.known();
			if (admitted) return peerOf(connection, hooks);
			connection.close();
			throw new RemoteFailure('failed', 'This computer never asked for a code.');
		}
		connection.close();
	}
	throw new RemoteFailure('failed', 'Nobody approved this device.');
}
