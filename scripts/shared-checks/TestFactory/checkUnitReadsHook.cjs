// Preloaded into Vitest workers: notes which repository files and folders each test file reads.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const childProcess = require('node:child_process');
const threads = require('node:worker_threads');
const { syncBuiltinESMExports } = require('node:module');
const { promisify } = require('node:util');

const log = process.env.HARNESS_READS_DIR;
const root = process.env.HARNESS_READS_ROOT;
const append = fs.appendFileSync;
const seen = new Set();

function note(kind, name) {
	const testFile = globalThis.__vitest_worker__?.filepath;
	if (!testFile) return;
	const line = JSON.stringify([path.relative(root, testFile), kind, name]) + '\n';
	if (seen.has(line)) return;
	seen.add(line);
	try {
		append(path.join(log, process.pid + '-' + threads.threadId + '.log'), line);
	} catch {
		// Without the line the test keeps no record, so it runs again.
	}
}

/** Records a path inside the repository; anything else only shows that the hook is at work. */
function read(kind, target) {
	note('seen', '');
	if (target instanceof URL) target = target.protocol === 'file:' ? target.pathname : '';
	if (Buffer.isBuffer(target)) target = target.toString();
	if (typeof target !== 'string') return;
	const name = path.relative(root, path.resolve(target));
	if (name.startsWith('..') || /(^|\/)(node_modules|\.git)(\/|$)/.test(name)) return;
	note(kind, name || '.');
}

/** A child's reads are not seen. Only `git` working on another repository is harmless. */
function child(command, args, options) {
	note('seen', '');
	const list = Array.isArray(args) ? args : [];
	const settings = (Array.isArray(args) ? options : args) || {};
	const cwd = path.resolve(String(settings.cwd || process.cwd()));
	const outside = path.relative(root, cwd).startsWith('..');
	if (path.basename(String(command)) === 'git' && outside && !list.join(' ').includes(root)) return;
	note('unknown', 'child process');
}

function wrap(target, name, before) {
	const original = target[name];
	if (typeof original !== 'function') return;
	const wrapped = function (...args) {
		before(...args);
		return original.apply(this, args);
	};
	const own = Object.getOwnPropertyDescriptors(original);
	delete own[promisify.custom];
	Object.defineProperties(wrapped, own);
	const custom = original[promisify.custom];
	if (custom)
		Object.defineProperty(wrapped, promisify.custom, {
			value: (...args) => (before(...args), custom(...args))
		});
	target[name] = wrapped;
}

if (log && root) {
	const file = (target) => read('file', target);
	const dir = (target) => read('dir', target);
	for (const api of [fs, fs.promises]) {
		for (const name of ['readFile', 'stat', 'lstat', 'access', 'open', 'copyFile']) {
			wrap(api, name, file);
			wrap(api, name + 'Sync', file);
		}
		for (const name of ['readdir', 'opendir', 'cp']) {
			wrap(api, name, dir);
			wrap(api, name + 'Sync', dir);
		}
		for (const name of ['glob', 'globSync']) wrap(api, name, () => note('unknown', 'glob'));
	}
	wrap(fs, 'existsSync', file);
	wrap(fs, 'createReadStream', file);
	for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'fork'])
		wrap(childProcess, name, child);
	for (const name of ['exec', 'execSync'])
		wrap(childProcess, name, () => note('unknown', 'shell command'));
	const Worker = threads.Worker;
	threads.Worker = class extends Worker {
		constructor(...args) {
			note('unknown', 'worker thread');
			super(...args);
		}
	};
	syncBuiltinESMExports();
}
