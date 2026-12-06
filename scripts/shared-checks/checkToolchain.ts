// @harness-uid u_sbz3zzk4fx
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pinnedToolchain } from '../build-kernel/pinnedToolchain';
import type { CheckSnapshot } from './checkExecution.types';

export function rustPreflight(directory: string, env: CheckSnapshot['env']): string | undefined {
	if (!existsSync(join(directory, 'rust-toolchain.toml'))) return;
	try {
		pinnedToolchain('cargo', { cwd: directory, env });
		pinnedToolchain('rustc', { cwd: directory, env });
	} catch (error) {
		if (!(error instanceof Error)) throw error;
		return error.message;
	}
}
