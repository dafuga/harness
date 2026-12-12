import type { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

// Match the bounded command adapter. Never expand its cap or trust an environment-provided path.
const limit = 8 * 1024 * 1024;

function requireOutsideGit(base: string) {
	for (let path = base; ; path = dirname(path)) {
		if (fs.lstatSync(join(path, '.git'), { throwIfNoEntry: false })) throw Error();
		if (path === dirname(path)) return;
	}
}

function parent(project: string) {
	const base = process.platform === 'darwin' ? '/private/tmp' : '/tmp';
	const root = fs.realpathSync(project);
	const rel = relative(root, base);
	if (rel !== '..' && !rel.startsWith('..' + sep)) throw Error();
	if (fs.realpathSync(base) !== base) throw Error();
	const info = fs.lstatSync(base);
	if (!info.isDirectory() || info.uid !== 0 || !(info.mode & 0o1000)) throw Error();
	requireOutsideGit(base);
	return base;
}

function privateDir(dir: string) {
	const info = fs.lstatSync(dir);
	if (!info.isDirectory() || fs.realpathSync(dir) !== dir) throw Error();
	if (info.uid !== process.geteuid?.() || (info.mode & 0o7777) !== 0o700) throw Error();
	return info;
}

function sameNode(left: fs.Stats, right: fs.Stats) {
	return left.dev === right.dev && left.ino === right.ino;
}

function verify(fd: number, path: string, owner: fs.Stats) {
	if (!sameNode(owner, privateDir(dirname(path)))) throw Error();
	const info = fs.fstatSync(fd);
	if (!info.isFile() || info.uid !== owner.uid || info.nlink !== 1) throw Error();
	if ((info.mode & 0o7777) !== 0o600 || !sameNode(info, fs.lstatSync(path))) throw Error();
	return info.size;
}

function store(path: string, owner: fs.Stats, bytes: Buffer) {
	const { O_CREAT, O_EXCL, O_NOFOLLOW, O_RDWR } = fs.constants;
	if (!O_NOFOLLOW) throw Error();
	const fd = fs.openSync(path, O_RDWR | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600);
	try {
		if (verify(fd, path, owner) !== 0) throw Error();
		fs.writeFileSync(fd, bytes);
		fs.fsyncSync(fd);
		const copy = Buffer.alloc(bytes.length);
		if (fs.readSync(fd, copy, 0, copy.length, 0) !== bytes.length || !copy.equals(bytes))
			throw Error();
		if (verify(fd, path, owner) !== bytes.length) throw Error();
	} catch {
		// Only unlink our own inode in the unchanged private directory.
		verify(fd, path, owner);
		fs.unlinkSync(path);
		throw Error();
	} finally {
		fs.closeSync(fd);
	}
}

function persist(project: string, bytes: Buffer) {
	const digest = createHash('sha256').update(bytes).digest('hex');
	const dir = fs.mkdtempSync(join(parent(project), 'harness-factory-exit101-'));
	try {
		store(join(dir, digest + '.stderr'), privateDir(dir), bytes);
		return { length: bytes.length, label: 'private stderr SHA-256 ' + digest };
	} catch {
		// Never recursively clean up a directory which may contain a foreign entry.
		fs.rmdirSync(dir);
		throw Error();
	}
}

// The label describes this direct spawn only. Never copy spawnfile, argv or environment text.
function execIdentity(backtrace: boolean) {
	let pid: number | undefined;
	let code: number | null | undefined;
	let signal: ChildProcess['signalCode'] | undefined;
	function observe(child: ChildProcess) {
		pid = child.pid;
		child.once('exit', (status, cause) => {
			code = status;
			signal = cause;
		});
	}
	function label() {
		const exit = code === null ? 'none' : (code ?? 'unknown');
		const cause = signal ?? (typeof code === 'number' ? 'none' : 'unknown');
		return `child=codex-exec pid=${pid ?? 'unknown'} exit=${exit} signal=${cause} backtrace=${backtrace ? 'enabled' : 'disabled'}`;
	}
	return { observe, label, signalLabel: () => (signal ? label() : undefined) };
}

// A text-only result cannot establish byte equality with a pipe we did not observe.
function textFallback(stderr: string, observed: number) {
	if (observed || stderr.includes('\ufffd') || Buffer.byteLength(stderr) > limit) throw Error();
	return Buffer.from(stderr);
}

// Observe the adapter's pipe before its first chunk. Only EOF plus a verified file proves
// completeness. The adapter may drop a pipe still held open after the direct child exits.
export function exit101Diagnostic(project: string) {
	if (process.env.HARNESS_FACTORY_EXIT101_DIAGNOSTIC !== '1') return undefined;
	const backtrace = process.env.RUST_BACKTRACE === '1';
	const identity = execIdentity(backtrace);
	const chunks: Buffer[] = [];
	let length = 0;
	let ended = false;
	function onSpawn(child: ChildProcess) {
		identity.observe(child);
		child.stderr?.once('end', () => {
			ended = true;
		});
		child.stderr?.on('data', (chunk: Buffer) => {
			length += chunk.length;
			if (length <= limit) chunks.push(Buffer.from(chunk));
		});
	}
	function save(stderr: string) {
		const proof = identity.label() + ' pipeBytes=' + length;
		try {
			if (length > limit) throw Error();
			const bytes = Buffer.concat(chunks);
			const matches = bytes.toString('utf8') === stderr;
			const saved = persist(project, matches ? bytes : textFallback(stderr, length));
			const state = ended && matches ? 'exact' : 'possibly-truncated';
			return { length: saved.length, label: proof + ' capture=' + state + ' ' + saved.label };
		} catch {
			return {
				length: length || Buffer.byteLength(stderr),
				label: proof + ' capture=unavailable private diagnostic unavailable'
			};
		}
	}
	return { onSpawn, save, backtrace, signalLabel: identity.signalLabel };
}
