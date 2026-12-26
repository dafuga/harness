import { request } from 'node:http';

export function agentRequest(
	socketPath: string,
	path: string,
	method = 'POST',
	body?: object
): Promise<[number | undefined, object]> {
	return new Promise((resolve, reject) => {
		const text = body && JSON.stringify(body);
		const headers = text ? { 'content-length': Buffer.byteLength(text) } : {};
		const call = request({ socketPath, path, method, headers }, (response) => {
			let answer = '';
			response.setEncoding('utf8');
			response.on('data', (chunk: string) => (answer += chunk));
			response.on('end', () => resolve([response.statusCode, JSON.parse(answer) as object]));
		});
		call.once('error', reject);
		call.end(text);
	});
}
