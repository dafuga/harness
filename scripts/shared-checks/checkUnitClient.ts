import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { socketPath } from './checkUnitBroker';
import { readActivePoolRecord } from './checkUnitPoolState';
export { runJobs } from './TestFactory/checkUnitRunJobs';

export function resolvePoolSocket(root: string): string {
	const local = socketPath(root);
	if (existsSync(local)) return local;
	const active = readActivePoolRecord()?.socket;
	if (active && existsSync(active)) return active;
	return socketPath(join(homedir(), '.local/state/harness/test-units/main'));
}

export function poolCall(root: string, pin: string, id: string, ids?: string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		const req = request(
			{
				socketPath: resolvePoolSocket(root),
				path: '/' + id,
				method: ids ? 'POST' : 'GET',
				headers: { 'x-commit': pin }
			},
			(res) => {
				let body = '';
				res.setEncoding('utf8');
				res.on('data', (chunk) => {
					body += chunk;
				});
				res.on('end', () => (res.statusCode === 200 ? resolve(body) : reject(Error(body))));
			}
		);
		req.setTimeout(120000, () => req.destroy(Error('Test pool timeout')));
		req.on('error', reject);
		req.end(ids ? JSON.stringify(ids) : undefined);
	});
}
