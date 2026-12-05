// @harness-uid u_kyxkdgahxj
import {
	createPrivateKey,
	createPublicKey,
	generateKeyPairSync,
	randomBytes,
	sign,
	type KeyObject
} from 'node:crypto';
import { linkSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type { VaultExecutorSigner } from './VaultExecutorKeyRepository.types';

const unusable =
	'The private browser executor key is missing or unprotected. Create it in the install step.';

/**
 * The protected browser executor's long-term signing key. The phone app pins its public half,
 * so offers stay trustworthy whatever carries them. Replacing it means a new app pin.
 */
export class VaultExecutorKeyRepository {
	private readonly file: string;

	constructor(private readonly state: string) {
		this.file = join(state, 'executor-key.pem');
	}

	/** Makes the key unless one is installed, and returns its public key (x9.63, base64url). */
	create(): string {
		mkdirSync(this.state, { recursive: true, mode: 0o700 });
		const draft = `${this.file}.${randomBytes(8).toString('hex')}`;
		const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
		const pem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
		writeFileSync(draft, pem, { flag: 'wx', mode: 0o600 });
		try {
			// A hard link publishes a complete key and fails when one is already there.
			linkSync(draft, this.file);
		} catch (error) {
			if ((error as { code?: string }).code !== 'EEXIST') throw error;
		} finally {
			rmSync(draft, { force: true });
		}
		return publicPoint(this.load());
	}

	/** The installed key as a signer; the private half never leaves this repository. */
	signer(): VaultExecutorSigner {
		const key = this.load();
		return (bytes) =>
			sign('sha256', bytes, { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
	}

	private load(): KeyObject {
		try {
			const entry = lstatSync(this.file);
			const owned = entry.uid === process.getuid?.() && (entry.mode & 0o077) === 0;
			if (entry.isFile() && owned) {
				const key = createPrivateKey(readFileSync(this.file));
				if (key.asymmetricKeyDetails?.namedCurve === 'prime256v1') return key;
			}
		} catch {
			// A read or parse failure could quote the file, so report one fixed diagnostic.
		}
		throw new ExpectedCliError(unusable);
	}
}

function publicPoint(key: KeyObject): string {
	const jwk = createPublicKey(key).export({ format: 'jwk' });
	const point = [jwk.x!, jwk.y!].map((part) => Buffer.from(part, 'base64url'));
	return Buffer.concat([Buffer.from([4]), ...point]).toString('base64url');
}

export type { VaultExecutorSigner } from './VaultExecutorKeyRepository.types';
