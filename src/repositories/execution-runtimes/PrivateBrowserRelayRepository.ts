import { z } from 'zod';
import {
	credentialHash,
	randomCredential,
	remoteIdentity,
	remotePatterns
} from '../../../packages/remote/src/utils/networking-security/remoteIdentity';
import {
	exportRemoteKeys,
	importRemoteKeys,
	remoteKeys
} from '../../../packages/remote/src/utils/networking-security/remoteKeys';
import {
	readPrivateFile,
	writePrivateFile
} from '../../adapters/execution-runtimes/mythos-secret-store/privateFileStore';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type {
	PrivateBrowserRelayDevice,
	PrivateBrowserRelayRegistration,
	PrivateBrowserRelayState
} from './PrivateBrowserRelayRepository.types';

const maxBytes = 64 * 1024;
const maxDevices = 32;
const schema = z.strictObject({
	hostId: z.string().regex(remotePatterns.hostId),
	keys: z.strictObject({
		d: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
		publicKey: z.string().regex(remotePatterns.key)
	}),
	credential: z.string().regex(remotePatterns.credential),
	devices: z
		.array(
			z.strictObject({
				deviceId: z.string().regex(remotePatterns.deviceId),
				deviceKey: z.string().regex(remotePatterns.key),
				name: z.string().min(1).max(80),
				generation: z.number().int().positive(),
				approvedAt: z.string()
			})
		)
		.max(maxDevices),
	revoked: z.array(z.string().regex(remotePatterns.deviceId))
});

/** The identity file's name in the executor's private state folder. */
export const viewerRelayFile = 'viewer-relay.json';

/**
 * Who the browser's computer is at the relay, and which devices the iPhone Vault let watch. The
 * private key and the credential stay in this owner-only file.
 */
export class PrivateBrowserRelayRepository {
	private constructor(
		private readonly path: string,
		private state: PrivateBrowserRelayState
	) {}

	/** Opens the installed identity. One that is missing, unprotected or altered stops the start. */
	static open(path: string): PrivateBrowserRelayRepository {
		try {
			const text = readPrivateFile(path, maxBytes);
			if (text) return new PrivateBrowserRelayRepository(path, schema.parse(JSON.parse(text)));
		} catch {
			// A read or parse failure could quote the file, so report one fixed diagnostic.
		}
		throw new ExpectedCliError(
			'The private browser relay identity is missing or unprotected. Create it in the install step.'
		);
	}

	/** The installed identity, or a new one when there is no file yet. */
	static async create(path: string): Promise<PrivateBrowserRelayRepository> {
		if (readPrivateFile(path, maxBytes) === null) {
			const pair = await remoteKeys();
			const state = {
				hostId: await remoteIdentity(pair.publicKey),
				keys: await exportRemoteKeys(pair),
				credential: randomCredential(),
				devices: [],
				revoked: []
			};
			writePrivateFile(path, JSON.stringify(state));
		}
		return PrivateBrowserRelayRepository.open(path);
	}

	async registration(): Promise<PrivateBrowserRelayRegistration> {
		const { hostId, credential, keys } = this.state;
		const hash = await credentialHash({ role: 'host', hostId, credential });
		return { hostId, hostKey: keys.publicKey, credentialHash: hash };
	}

	async identity() {
		const { hostId, credential, keys } = this.state;
		return { hostId, credential, keys: await importRemoteKeys(keys) };
	}

	device(deviceId: string): PrivateBrowserRelayDevice | undefined {
		return this.state.devices.find((device) => device.deviceId === deviceId);
	}

	/** False when there is no room for another device. */
	keep(device: PrivateBrowserRelayDevice): boolean {
		const others = this.others(device.deviceId);
		if (others.length >= maxDevices) return false;
		const revoked = this.state.revoked.filter((id) => id !== device.deviceId);
		this.save({ devices: [...others, device], revoked });
		return true;
	}

	/** It is forgotten here first, so a failed write cannot leave it approved until a restart. */
	forget(deviceId: string): void {
		if (this.device(deviceId)) this.save({ devices: this.others(deviceId) });
	}

	/** Forgets a device and keeps in mind that the relay must hear of it, also after a restart. */
	revoke(deviceId: string): void {
		const revoked = [...new Set([...this.state.revoked, deviceId])];
		this.save({ devices: this.others(deviceId), revoked });
	}

	/** What the relay was not told yet. */
	owed(): readonly string[] {
		return this.state.revoked;
	}

	settle(deviceId: string): void {
		this.save({ revoked: this.state.revoked.filter((id) => id !== deviceId) });
	}

	private others(deviceId: string): PrivateBrowserRelayDevice[] {
		return this.state.devices.filter((device) => device.deviceId !== deviceId);
	}

	private save(change: Partial<Pick<PrivateBrowserRelayState, 'devices' | 'revoked'>>): void {
		const before = this.state;
		this.state = { ...before, ...change };
		try {
			writePrivateFile(this.path, JSON.stringify(this.state));
		} catch (error) {
			if (this.state.devices.length > before.devices.length) this.state = before;
			throw error;
		}
	}
}
