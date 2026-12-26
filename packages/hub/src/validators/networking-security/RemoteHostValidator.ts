// @harness-uid u_fdl627yh3i
import type { Body } from './RemoteHostValidator.types';
import type {
	RelayManagePairingRequest,
	RemoteHostRegisterInput
} from '../../../../remote/src/models/networking-security/RemoteRelay.types';
import { remoteIdentity, remotePatterns } from '../../../../remote/src/utils/remoteIdentity';
import { hubFail } from '../../utils/development-tooling/hubJson';

const NAME_LENGTH = 80;
/** Only the hub gives a computer this name, so it tells the private browser from every other one. */
export const browserComputerName = 'harness-private-browser';

function invalid(): never {
	return hubFail('invalid-input');
}

function matching(value: unknown, pattern: RegExp): string {
	return typeof value === 'string' && pattern.test(value) ? value : invalid();
}

function nameOf(value: unknown): string {
	const name = typeof value === 'string' ? value.trim() : '';
	return name.length >= 1 && name.length <= NAME_LENGTH ? name : invalid();
}

/** Null when the text is not an uncompressed P-256 point: then there is no id to compare with. */
async function identityOf(hostKey: string): Promise<string | null> {
	try {
		return await remoteIdentity(hostKey);
	} catch {
		return null;
	}
}

/**
 * Parses what an owner sends about a host into typed values or throws `invalid-input`. Unknown
 * keys are dropped, so nothing in a body can name an owner.
 */
export class RemoteHostValidator {
	async registration(body: Body): Promise<RemoteHostRegisterInput> {
		const name = nameOf(body.name);
		if (name === browserComputerName) return invalid();
		return {
			...(await this.identified(body)),
			name,
			...(body.accountLinked === true && { accountLinked: true })
		};
	}

	/** The private browser's computer: always linked to the account, under the hub's own name. */
	async browser(body: Body): Promise<RemoteHostRegisterInput> {
		const { hostId, hostKey, credentialHash } = body;
		const input = await this.identified({ hostId, hostKey, credentialHash });
		return { ...input, name: browserComputerName, accountLinked: true };
	}

	pairing(body: Body): RelayManagePairingRequest {
		return {
			pairingId: matching(body.pairingId, remotePatterns.pairingId),
			ephemeralKey: matching(body.ephemeralKey, remotePatterns.key),
			sealed: matching(body.sealed, remotePatterns.sealed),
			challenge: matching(body.challenge, remotePatterns.challenge)
		};
	}

	pairingId(value: unknown): string {
		return matching(value, remotePatterns.pairingId);
	}

	hostId(value: unknown): string {
		return matching(value, remotePatterns.hostId);
	}

	deviceId(value: unknown): string {
		return matching(value, remotePatterns.deviceId);
	}

	/** The id has to be the one its key certifies: a host cannot be registered under another's. */
	private async identified(body: Body) {
		const hostId = this.hostId(body.hostId);
		const hostKey = matching(body.hostKey, remotePatterns.key);
		const credentialHash = matching(body.credentialHash, remotePatterns.hash);
		if ((await identityOf(hostKey)) !== hostId) return invalid();
		return { hostId, hostKey, credentialHash };
	}
}
