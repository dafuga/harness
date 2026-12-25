// @harness-uid u_k43lg2h23e
import { remoteKeys, type RemoteKeyPair } from '../../../../remote/src/index';

const database = 'harness-browser-device';
const store = 'keys';

function request<T>(source: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		source.addEventListener('success', () => resolve(source.result), { once: true });
		source.addEventListener('error', () => reject(source.error), { once: true });
	});
}

async function open(): Promise<IDBDatabase> {
	const opening = indexedDB.open(database, 1);
	opening.addEventListener('upgradeneeded', () => opening.result.createObjectStore(store));
	return request(opening);
}

/**
 * The key pair this browser presents to one of the account's computers. It is kept so a reload
 * is the same device and replaces its own session, instead of adding another device each time.
 * Without storage a fresh pair is used and nothing is remembered.
 */
export async function browserDeviceKeys(actor: string, hostId: string): Promise<RemoteKeyPair> {
	const name = `${actor}|${hostId}`;
	try {
		const db = await open();
		try {
			const kept = await request(db.transaction(store).objectStore(store).get(name));
			if (kept?.publicKey instanceof Uint8Array && kept.privateKey instanceof CryptoKey)
				return kept as RemoteKeyPair;
			const fresh = await remoteKeys();
			await request(db.transaction(store, 'readwrite').objectStore(store).put(fresh, name));
			return fresh;
		} finally {
			db.close();
		}
	} catch {
		return remoteKeys();
	}
}

const shownHere = new Set<string>();
const shownName = (actor: string, hostId: string) => `${actor}|${hostId}|code`;

/** This device showed the computer's code to a person. Kept beside the keys and lost with them. */
export async function keepShownCode(actor: string, hostId: string): Promise<void> {
	const name = shownName(actor, hostId);
	shownHere.add(name);
	try {
		const db = await open();
		try {
			await request(db.transaction(store, 'readwrite').objectStore(store).put(true, name));
		} finally {
			db.close();
		}
	} catch {
		// Without storage the keys are new next time too, so a new code is asked for anyway.
	}
}

export async function knowsShownCode(actor: string, hostId: string): Promise<boolean> {
	const name = shownName(actor, hostId);
	if (shownHere.has(name)) return true;
	try {
		const db = await open();
		try {
			return (await request(db.transaction(store).objectStore(store).get(name))) === true;
		} finally {
			db.close();
		}
	} catch {
		return false;
	}
}
