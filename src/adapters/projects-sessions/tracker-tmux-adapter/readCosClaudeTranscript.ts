// @harness-uid u_bsusbqmdwe
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { cosTranscript, cosTranscriptLimit } from '../../../utils/projects-sessions/cosTranscript';
import type { CosClaudeSession } from './resolveCosClaudeSession.types';

const limit = 2 * 1024 * 1024;
const noSymlink = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** Read a bounded tail from an owner-controlled transcript. A partial last record waits for a newline. */
export async function readCosClaudeTranscript({ id, path }: CosClaudeSession) {
	const file = await open(path, noSymlink).catch(() => undefined);
	if (!file) return undefined;
	try {
		const info = await file.stat();
		if (!info.isFile() || info.uid !== process.getuid?.()) return undefined;
		const start = Math.max(0, info.size - limit);
		const buffer = Buffer.alloc(info.size - start);
		try {
			const { bytesRead } = await file.read(buffer, 0, buffer.length, start);
			const lines = buffer.toString('utf8', 0, bytesRead).split('\n');
			return lines
				.slice(start === 0 ? 0 : 1, -1)
				.flatMap((line) => {
					const message = cosTranscript(line, id);
					return message ? [message] : [];
				})
				.slice(-cosTranscriptLimit);
		} finally {
			buffer.fill(0);
		}
	} catch {
		return undefined;
	} finally {
		await file.close();
	}
}
