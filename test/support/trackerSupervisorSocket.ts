import { connect } from 'node:net';

/** Connects to a local UNIX socket and collects its output until EOF. */
export async function readSupervisorSocket(path: string): Promise<string> {
	const socket = connect(path);
	socket.setTimeout(4_000, () =>
		socket.destroy(new Error('Synthetic supervisor socket timed out'))
	);
	try {
		const chunks: Buffer[] = [];
		for await (const chunk of socket) chunks.push(chunk);
		return Buffer.concat(chunks).toString().trim();
	} finally {
		socket.destroy();
	}
}
