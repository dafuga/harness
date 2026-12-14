import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	requireUiPartTransport,
	uiPartTransportFail,
	uiPartTransportSha256
} from './factoryRunUiPartTransport';

const sha256 = uiPartTransportSha256;
const requireTransport: typeof requireUiPartTransport = requireUiPartTransport;
const OUT_HEADER_RE = /^HARNESS_OUT_TAR bytes=(\d+) sha256=([a-f0-9]{64})\n/;

/** Reject absolute paths, ".." traversal, symlinks, hardlinks, or non-regular entries before extraction. */
export function assertSafeTarEntries(tarPath: string): void {
	const verbose = execFileSync('tar', ['-tvf', tarPath], { encoding: 'utf8' });
	const names = execFileSync('tar', ['-tf', tarPath], { encoding: 'utf8' });
	for (const line of verbose.split('\n').filter((l) => l.trim().length > 0)) {
		const kind = line[0];
		requireTransport(
			kind === '-' || kind === 'd',
			`Returned tar entry refused (non-file/dir type "${kind}"): ${line.slice(0, 120)}`
		);
	}
	for (const rawName of names.split('\n').filter((l) => l.length > 0)) {
		const clean = rawName.replace(/^\.\//, '');
		requireTransport(!rawName.startsWith('/'), `Returned tar absolute path refused: ${rawName}`);
		requireTransport(
			!clean.split('/').some((seg) => seg === '..'),
			`Returned tar traversal path refused: ${rawName}`
		);
	}
}

export function extractVerifiedOutTar(stdout: Buffer, returnedDir: string): boolean {
	if (!stdout.byteLength) return false;
	const nl = stdout.indexOf(0x0a);
	if (nl < 0) uiPartTransportFail('Returned tar header missing newline');
	const header = stdout.subarray(0, nl + 1).toString('utf8');
	const match = OUT_HEADER_RE.exec(header);
	if (!match) uiPartTransportFail('Returned tar header malformed');
	const expectedBytes = Number(match[1]);
	const expectedSha = match[2];
	const payload = stdout.subarray(nl + 1);
	requireTransport(
		payload.byteLength === expectedBytes,
		`Returned tar truncated: expected ${expectedBytes} bytes, got ${payload.byteLength}`
	);
	const actualSha = sha256(payload);
	requireTransport(
		actualSha === expectedSha,
		`Returned tar sha256 mismatch: expected ${expectedSha}, got ${actualSha}`
	);
	mkdirSync(returnedDir, { recursive: true });
	const outTarPath = join(returnedDir, '..', 'out.tar');
	writeFileSync(outTarPath, payload, { mode: 0o600 });
	assertSafeTarEntries(outTarPath);
	execFileSync('tar', ['-xf', outTarPath, '-C', returnedDir]);
	return true;
}
