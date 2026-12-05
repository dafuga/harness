// Run under Bun by build-live-parts.test.ts, with the fixture repository as its working folder:
// the live build reads its plan, its receipt branch and the tracker from where its CLI was started.
import {
	manageLiveBuild,
	startLiveBuild
} from '../../../src/commands/development-tooling/build-command/liveBuild';

type Entry = (...given: unknown[]) => Promise<unknown>;

const [entry, ...given] = JSON.parse(process.argv[2]) as [string, ...unknown[]];
const call = (entry === 'start' ? startLiveBuild : manageLiveBuild.bind(undefined, entry)) as Entry;
console.log(JSON.stringify(await call(...given)));
