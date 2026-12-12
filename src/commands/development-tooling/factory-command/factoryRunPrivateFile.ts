import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

// Match the bounded command adapter. Never expand its cap or trust an environment-provided path.
export const limit = 8 * 1024 * 1024;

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

export function persist(project: string, bytes: Buffer) {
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

/** Raw pipe evidence is distinct from the final-answer workspace. */
export function storeStreams(project: string, stdout: Buffer, stderr: Buffer) {
	const dir = fs.mkdtempSync(join(parent(project), 'harness-factory-exit101-'));
	const owner = privateDir(dir);
	const out = createHash('sha256').update(stdout).digest('hex');
	const err = createHash('sha256').update(stderr).digest('hex');
	store(join(dir, out + '.stdout.jsonl'), owner, stdout);
	store(join(dir, err + '.stderr'), owner, stderr);
	return 'private stdout SHA-256 ' + out + ' private stderr SHA-256 ' + err;
}

function readAnswer(fd: number, path: string, owner: fs.Stats) {
	const size = verify(fd, path, owner);
	if (size === 0 || size > limit) throw Error();
	const bytes = Buffer.alloc(size);
	if (fs.readSync(fd, bytes, 0, size, 0) !== size || verify(fd, path, owner) !== size)
		throw Error();
	const value = bytes.toString('utf8');
	if (!Buffer.from(value).equals(bytes)) throw Error();
	return value;
}

function unlinkAnswer(fd: number, path: string, owner: fs.Stats) {
	try {
		fs.unlinkSync(path);
	} catch {
		// A denied unlink must not leave the ordinary answer readable. Only truncate
		// the original verified descriptor, never a path, link or replacement.
		if (verify(fd, path, owner) > 0) fs.ftruncateSync(fd, 0);
		throw Error();
	}
}

// A failed child may leave a partial answer. Only remove our own directory entry,
// including when the child already unlinked it. Never follow or remove a replacement.
function releaseAnswer(fd: number, path: string, owner: fs.Stats, retain: boolean) {
	const dir = dirname(path);
	if (!sameNode(owner, privateDir(dir))) throw Error();
	const entry = fs.lstatSync(path, { throwIfNoEntry: false });
	if (entry) {
		if (!sameNode(entry, fs.fstatSync(fd))) throw Error();
		if (retain && verify(fd, path, owner) !== 0) return;
		unlinkAnswer(fd, path, owner);
	}
	if (sameNode(owner, privateDir(dir))) fs.rmdirSync(dir);
}

// Never reopen a child-selected path, even after a successful exit.
export function privateAnswer(project: string) {
	const dir = fs.mkdtempSync(join(parent(project), 'harness-factory-answer-'));
	const owner = privateDir(dir);
	const path = join(dir, 'last-message');
	const { O_RDWR, O_NOFOLLOW, O_CREAT, O_EXCL } = fs.constants;
	if (!O_NOFOLLOW) throw Error();
	const fd = fs.openSync(path, O_RDWR | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600);
	function close(retain: boolean) {
		try {
			try {
				releaseAnswer(fd, path, owner, retain);
			} finally {
				fs.closeSync(fd);
			}
			return true;
		} catch {
			return false;
		}
	}
	try {
		if (verify(fd, path, owner) !== 0) throw Error();
		return { path, read: () => readAnswer(fd, path, owner), close };
	} catch {
		close(false);
		throw Error();
	}
}
