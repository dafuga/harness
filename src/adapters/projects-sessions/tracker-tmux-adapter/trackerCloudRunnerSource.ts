// @harness-uid u_fyf7e7kyi5
export const cloudRunnerSource = `
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [dir, token, claude, repo, ...args] = process.argv.slice(2);
const atomic = (name, value) => {
	const tmp = join(dir, name + '.tmp');
	writeFileSync(tmp, value, { mode: 0o600 });
	renameSync(tmp, join(dir, name));
};
atomic('pid', String(process.pid) + '\\n');
atomic('started', token + '\\n');
const brief = readFileSync(join(dir, 'brief.md'), 'utf8');
const child = spawn(claude, args, { cwd: repo, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
const forwardStop = () => {
	try {
		child.kill('SIGTERM');
		setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 1000).unref();
	} catch {}
};
process.on('SIGTERM', forwardStop);
process.on('SIGINT', forwardStop);
child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: brief } }) + '\\n');
let recordedSession = false;
const recordMeta = (id, url) => {
	if (recordedSession || !id) return;
	recordedSession = true;
	atomic('cloud-session.json', JSON.stringify({ cloudSessionId: id, cloudUrl: url || 'https://claude.ai/code/' + id }));
};
const rl = createInterface({ input: child.stdout });
rl.on('line', (line) => {
	appendFileSync(join(dir, 'cloud-events.jsonl'), line + '\\n', { mode: 0o600 });
	try {
		const msg = JSON.parse(line);
		const id = msg?.cloud_session?.id || (typeof msg?.session_id === 'string' && /^(?:session|cse)_/.test(msg.session_id) ? msg.session_id : undefined);
		const url = msg?.cloud_session?.view_url;
		if (id) recordMeta(id, url);
		if (msg?.type === 'result') child.stdin.end();
	} catch {}
});
let lastErr = '';
child.stderr.on('data', (chunk) => {
	const text = chunk.toString('utf8');
	appendFileSync(join(dir, 'cloud-stderr.log'), text, { mode: 0o600 });
	const match = text.match(/https:\\/\\/claude\\.ai\\/code\\/((?:session|cse)_[A-Za-z0-9_-]+)/);
	if (match) recordMeta(match[1], match[0]);
	const lines = text.trim().split('\\n').filter(Boolean);
	if (lines.length) lastErr = lines[lines.length - 1];
});
child.on('error', (err) => {
	atomic('startup-error', err.message.slice(0, 500));
	atomic('exit', '1\\n');
	process.exit(1);
});
child.on('close', (code) => {
	const exit = code == null ? 1 : code;
	if (exit !== 0 && lastErr) atomic('startup-error', lastErr.slice(0, 500));
	atomic('exit', String(exit) + '\\n');
	process.exit(exit);
});
`;
