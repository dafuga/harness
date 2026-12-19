import { request } from 'node:http';

export function agentRequest(
	socketPath: string,
	path: string,
	method = 'POST'
): Promise<[number | undefined, object]> {
	return new Promise((resolve, reject) => {
		const call = request({ socketPath, path, method }, (response) => {
			let body = '';
			response.setEncoding('utf8');
			response.on('data', (chunk: string) => (body += chunk));
			response.on('end', () => resolve([response.statusCode, JSON.parse(body) as object]));
		});
		call.once('error', reject);
		call.end();
	});
}
