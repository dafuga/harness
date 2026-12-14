// @harness-uid u_lxdgpjkg5h
// @harness-uid u_mypf8v3k1q
import { randomBytes } from 'node:crypto';
import {
	closeSync,
	constants,
	fchmodSync,
	fstatSync,
	fsyncSync,
	lstatSync,
	mkdirSync,
	openSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { MythosSecretBackendDriver } from '../MythosSecretStoreAdapter.types';

const safeName = /^[a-z0-9._-]+$/iu;

function slotPath(root: string, service: string, account: string): string {
	if (!safeName.test(service) || !safeName.test(account)) {
		throw new ExpectedCliError('Invalid secret store identifier.');
	}
	return join(root, `${service}__${account}.secret`);
}

/** Ensures an owner-only 0700 directory. */
export function ensurePrivateDir(dir: string): void {
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const stat = lstatSync(dir);
	if (!stat.isDirectory() || stat.uid !== process.getuid?.()) {
		throw new ExpectedCliError('Secret directory ownership check failed.');
	}
}

/** Atomic mode-0600 file write with O_EXCL temp file + fsync. */
export function writePrivateFile(target: string, contents: string): void {
	ensurePrivateDir(dirname(target));
	const temp = `${target}.${randomBytes(8).toString('hex')}.tmp`;
	const fd = openSync(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
	try {
		fchmodSync(fd, 0o600);
		writeFileSync(fd, contents, 'utf8');
		fsyncSync(fd);
	} catch (error) {
		closeSync(fd);
		unlinkSync(temp);
		throw error;
	}
	closeSync(fd);
	renameSync(temp, target);
}

/** Reads an owner-only mode-0600 non-symlink file. */
export function readPrivateFile(target: string, maxBytes: number = 64 * 1024): string | null {
	let fd: number;
	try {
		fd = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW);
	} catch (error) {
		if ((error as { code?: string }).code === 'ENOENT') return null;
		throw error;
	}
	try {
		const stat = fstatSync(fd);
		if (
			!stat.isFile() ||
			stat.uid !== process.getuid?.() ||
			stat.nlink !== 1 ||
			(stat.mode & 0o777) !== 0o600 ||
			stat.size > maxBytes
		) {
			throw new ExpectedCliError('Private store file permissions or ownership invalid.');
		}
		return readFileSync(fd, 'utf8');
	} finally {
		closeSync(fd);
	}
}

/** Mode-0600 owner-only file secret store for Linux and test harnesses. */
export function createPrivateFileDriver(secretsDir: string): MythosSecretBackendDriver {
	return {
		set(service, account, secret) {
			writePrivateFile(slotPath(secretsDir, service, account), secret);
		},
		get(service, account) {
			return readPrivateFile(slotPath(secretsDir, service, account));
		},
		has(service, account) {
			return readPrivateFile(slotPath(secretsDir, service, account)) !== null;
		},
		delete(service, account) {
			try {
				unlinkSync(slotPath(secretsDir, service, account));
			} catch (error) {
				if ((error as { code?: string }).code !== 'ENOENT') throw error;
			}
		}
	};
}
