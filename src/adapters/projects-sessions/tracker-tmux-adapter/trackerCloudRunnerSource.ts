// @harness-uid u_fyf7e7kyi5
export const cloudRunnerSource = `
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dir, token, claude, repo, ...rawArgs] = process.argv.slice(2);
const atomic = (name, value) => {
	const tmp = join(dir, name + '.tmp');
	writeFileSync(tmp, value, { mode: 0o600 });
	renameSync(tmp, join(dir, name));
};
atomic('pid', String(process.pid) + '\\n');
atomic('started', token + '\\n');
const brief = readFileSync(join(dir, 'brief.md'), 'utf8');
const claudeArgs = rawArgs[0] === '--cloud' ? ['--cloud', brief, ...rawArgs.slice(1)] : rawArgs;
const ptyShim = [
	'import os, pty, select, signal, subprocess, sys',
	'master, slave = pty.openpty()',
	'proc = subprocess.Popen(sys.argv[1:], stdin=slave, stdout=slave, stderr=slave, close_fds=True)',
	'os.close(slave)',
	'def fwd(sig, _):',
	'    try: proc.send_signal(sig)',
	'    except OSError: pass',
	'signal.signal(signal.SIGTERM, fwd)',
	'signal.signal(signal.SIGINT, fwd)',
	'while True:',
	'    r, _, _ = select.select([master], [], [], 0.2)',
	'    if r:',
	'        try:',
	'            data = os.read(master, 4096)',
	'            if not data: break',
	'            os.write(1, data)',
	'        except OSError: break',
	'    elif proc.poll() is not None: break',
	'os.close(master)',
	'sys.exit(proc.wait())'
].join('\\n');
const child = spawn('python3', ['-c', ptyShim, claude, ...claudeArgs], {
	cwd: repo,
	env: process.env,
	stdio: ['ignore', 'pipe', 'pipe']
});
const forwardStop = () => {
	try {
		child.kill('SIGTERM');
		setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 1000).unref();
	} catch {}
};
process.on('SIGTERM', forwardStop);
process.on('SIGINT', forwardStop);
let recordedSession = false;
let trustBlocked = false;
const recordMeta = (id, url) => {
	if (recordedSession || !id) return;
	recordedSession = true;
	const cleanUrl = url ? url.replace(/[.,);]+$/, '') : 'https://claude.ai/code/' + id;
	atomic('cloud-session.json', JSON.stringify({ cloudSessionId: id, cloudUrl: cleanUrl }));
};
const stripAnsi = (text) =>
	text.replace(/\\x1b\\[[0-9;?]*[a-zA-Z]|\\x1b\\][^\\x07\\x1b]*(?:\\x07|\\x1b\\\\)|\\x1b[()][AB012]|\\r/g, '');
let lastErr = '';
const inspectOutput = (chunk) => {
	const clean = stripAnsi(chunk.toString('utf8'));
	appendFileSync(join(dir, 'cloud-launch.log'), clean, { mode: 0o600 });
	const urlMatch = clean.match(/https:\\/\\/claude\\.ai\\/code\\/((?:session|cse)_[A-Za-z0-9_-]+)(?:\\?[^\\s]*)?/);
	if (urlMatch) recordMeta(urlMatch[1], urlMatch[0]);
	const tpMatch = clean.match(/--teleport\\s+((?:session|cse)_[A-Za-z0-9_-]+)/);
	if (tpMatch) recordMeta(tpMatch[1]);
	if (!recordedSession && /Do you trust the files in this folder|Yes, I trust this folder/i.test(clean)) {
		trustBlocked = true;
		atomic('startup-error', 'Workspace is not trusted in ~/.claude.json; trust it once before cloud launch');
		forwardStop();
	}
	const lines = clean.trim().split('\\n').map((l) => l.trim()).filter(Boolean);
	if (lines.length) lastErr = lines[lines.length - 1];
};
child.stdout.on('data', inspectOutput);
child.stderr.on('data', inspectOutput);
child.on('error', (err) => {
	atomic('startup-error', err.message.slice(0, 500));
	atomic('exit', '1\\n');
	process.exit(1);
});
child.on('close', (code) => {
	const exit = trustBlocked ? 1 : code == null ? 1 : code;
	if (exit !== 0 && !trustBlocked && lastErr) atomic('startup-error', lastErr.slice(0, 500));
	atomic('exit', String(exit) + '\\n');
	process.exit(exit);
});
`;
