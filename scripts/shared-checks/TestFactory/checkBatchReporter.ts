import { relative } from 'node:path';

/** Prints each test's result as soon as its file ends, so a batch check can stop early. */
interface Test {
	fullName: string;
	result(): { state: string };
	diagnostic(): { duration: number } | undefined;
}
interface Module {
	moduleId: string;
	errors(): { message: string }[];
	children: { allTests(): Iterable<Test> };
}
const print = (row: object) => process.stdout.write('\n@@' + JSON.stringify(row) + '\n');

export default class BatchReporter {
	onTestModuleEnd(module: Module) {
		const file = relative(process.env.BATCH_ROOT ?? process.cwd(), module.moduleId);
		for (const test of module.children.allTests()) {
			const ok = test.result().state !== 'failed';
			print({ id: file + ' > ' + test.fullName, ok, ms: test.diagnostic()?.duration });
		}
		if (module.errors().length) print({ id: file, ok: false });
	}
}
