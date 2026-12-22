import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The sources by path, each read when first asked for: a check looks at a few hundred of some ten
 * thousand files, and reading them all was most of its time on a busy computer.
 */
export class SourceFiles extends Map<string, string> {
	#unread: Set<string>;
	#root: string;

	constructor(root: string, paths: readonly string[]) {
		super();
		this.#root = root;
		this.#unread = new Set(paths);
		for (const path of paths) super.set(path, '');
	}

	override get(path: string) {
		if (this.#unread.delete(path)) super.set(path, readFileSync(join(this.#root, path), 'utf8'));
		return super.get(path);
	}

	override set(path: string, contents: string) {
		this.#unread?.delete(path);
		return super.set(path, contents);
	}

	#readAll() {
		for (const path of [...this.#unread]) this.get(path);
		return this;
	}

	override entries() {
		this.#readAll();
		return super.entries();
	}

	override values() {
		this.#readAll();
		return super.values();
	}

	override [Symbol.iterator]() {
		return this.entries();
	}

	override forEach(
		call: (contents: string, path: string, files: Map<string, string>) => void,
		self?: unknown
	) {
		this.#readAll();
		super.forEach(call, self);
	}
}
