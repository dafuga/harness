#!/usr/bin/env bun
/** TestFactory step prepare-env, part electron-guard: the only way tests and previews start Electron. */
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);

/** Wrap a Playwright `_electron.launch` (or spawn) so the guard owns the process. */
export function guardedElectron<T extends { executablePath?: string; env?: object }>(
	options: T & { executablePath: string }
): T {
	return {
		...options,
		executablePath: self,
		env: { ...(options.env ?? process.env), HARNESS_ELECTRON_BIN: options.executablePath }
	};
}

async function main(): Promise<void> {
	const [mode, dir, label] = process.argv.slice(2);
	if (mode === '--supervise') {
		const { supervise } = await import('./supervise');
		await supervise(dir);
		const { leaveGroup } = await import('./launch-group');
		return leaveGroup(label);
	}
	const binary = process.env.HARNESS_ELECTRON_BIN;
	if (!binary) throw new Error('HARNESS_ELECTRON_BIN names no Electron binary');
	const { relay } = await import('./relay');
	process.exitCode = await relay(binary, process.argv.slice(2));
}

if (process.versions.bun && process.argv[1] === self)
	main().then(
		() => process.exit(),
		(error: Error) => {
			console.error(`Electron guard: ${error.message}`);
			process.exit(1);
		}
	);
