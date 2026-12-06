// Run under Bun by build-runtime.e2e.test.ts: the build's CLI is a Bun process, the tests are not.
import { childAfterRender } from './childAfterRender';

console.log(JSON.stringify(await childAfterRender(process.argv[2], 16)));
process.exit(0);
