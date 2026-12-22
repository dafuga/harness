/** Run one pass of the Electron safety net. `--report` only says what it would do. */
import { electronWatch } from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/watch';

const report = process.argv.includes('--report');
const tick = electronWatch({ report, everyMs: 0 });
const lines = await tick();
console.log(lines.join('\n') || 'Nothing to stop.');
