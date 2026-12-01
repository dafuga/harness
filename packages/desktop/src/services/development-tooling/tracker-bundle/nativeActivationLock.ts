// @harness-uid u_tqudg6lphc
import { spawn } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import { dirname } from 'node:path';
import { TrackerBundleError } from './TrackerBundleError';

function claim(fd: number, wait: number): Promise<number | null> {
	return new Promise((resolve, reject) => {
		const process = spawn('/usr/bin/lockf', ['-s', '-t', String(wait), '3'], {
			stdio: ['ignore', 'ignore', 'ignore', fd]
		});
		process.once('error', reject);
		process.once('exit', resolve);
	});
}

/** The descriptor owns the lock. Keep its inode even when the installer exits or crashes. */
export async function withNativeActivationLock<T>(
	file: string,
	work: (descriptor: number) => Promise<T>,
	wait = 0
): Promise<T | null> {
	await mkdir(dirname(file), { recursive: true, mode: 0o700 });
	const handle = await open(file, 'a', 0o600);
	try {
		const status = await claim(handle.fd, wait);
		if (status === 75) return null;
		if (status !== 0) throw new TrackerBundleError('Could not lock native device activation.');
		return await work(handle.fd);
	} finally {
		await handle.close();
	}
}
