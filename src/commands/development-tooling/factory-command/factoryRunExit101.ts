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
	const { O_CREAT, O_EXCL, O_NOFOLLOW, O_WRONLY } = fs.constants;
	if (!O_NOFOLLOW) throw Error();
	const fd = fs.openSync(path, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600);
	try {
		if (verify(fd, path, owner) !== 0) throw Error();
		fs.writeFileSync(fd, bytes);
		fs.fsyncSync(fd);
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

// The adapter exposes decoded text. Observe the same pipe synchronously, before the child can
// deliver its first chunk, so invalid UTF-8 is preserved too. Never retain stdout, stdin or args.
export function exit101Diagnostic(project: string) {
	if (process.env.HARNESS_FACTORY_EXIT101_DIAGNOSTIC !== '1') return undefined;
	const chunks: Buffer[] = [];
	let length = 0;
	function onSpawn(child: ChildProcess) {
		child.stderr?.on('data', (chunk: Buffer) => {
			length += chunk.length;
			if (length <= limit) chunks.push(Buffer.from(chunk));
		});
	}
	function save(stderr: string) {
		try {
			if (length > limit) throw Error();
			const bytes = Buffer.concat(chunks);
			if (bytes.toString('utf8') === stderr) return persist(project, bytes);
			// Only a lossless string can stand in for missing pipe chunks.
			if (stderr.includes('\ufffd') || Buffer.byteLength(stderr) > limit) throw Error();
			return persist(project, Buffer.from(stderr));
		} catch {
			return { length: Buffer.byteLength(stderr), label: 'private diagnostic unavailable' };
		}
	}
	return { onSpawn, save };
}
