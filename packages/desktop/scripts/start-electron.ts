// @harness-uid u_y6qmwwx6ld
import electron from 'electron';
import { spawn } from 'node:child_process';
import { guardedElectron } from '../../../output/built-factories/TestFactory/steps/prepare-env/electron-guard/guard-electron';
const launch = guardedElectron({
	executablePath: electron as unknown as string,
	env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, HARNESS_ELECTRON_KIND: 'preview' }
});
const child = spawn(launch.executablePath, [process.cwd()], { stdio: 'inherit', env: launch.env });
child.on('error', (error) => {
	console.error(error.message);
	process.exitCode = 1;
});
child.on('exit', (code) => {
	process.exitCode = code ?? 1;
});
