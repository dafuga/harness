import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTempDirectory } from '../../support/temporary';
import { changeCheckArgv } from '../../../src/commands/development-tooling/build-command/buildChangeCheck';
import {
	extendExistingPart,
	extendTest
} from '../../../src/commands/development-tooling/build-command/buildExistingExtend';
import { buildTaskBrief } from '../../../src/commands/development-tooling/build-command/buildTaskBrief';
import { changeCheck } from '../../../src/commands/development-tooling/build-command/change-check/changeCheckEntry';
import type { ChangeVerdict } from '../../../src/commands/development-tooling/build-command/buildChange.types';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { layoutFiles, layoutPlanFixture } from './buildLayoutFixture';
import { fakePorts, receiptFixture } from './buildTaskFixture';

const cardFrame = `${layoutFiles}/CardFrame.svelte`;
const testsDir = 'packages/hub/test/components/shared-primitives';
const cardOwnTest = `${testsDir}/card-frame.test.ts`;
const callerTest = 'packages/hub/test/routes/hub-home-page.test.ts';
const crossPkgTest = 'packages/desktop/test/components/card-consumer.test.ts';
const cliTest = 'test/commands/build-command/part-card.e2e.test.ts';
const cardPageTest = `${testsDir}/card-frame.hub-reminders-page.test.ts`;
const cardDiffers =
	'existing component differs from the design: packages/hub/src/components/shared-primitives/CardFrame.svelte: e42 [style] expected: padding 16px 20px 16px 20px, as the design draws this part (e42); seen: padding 14px 16px 14px 16px';

const after = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1];

function leafRunFixture() {
	const plan = { ...layoutPlanFixture(), name: 'HubRemindersPage' };
	const found = [cardOwnTest, callerTest, crossPkgTest, cliTest, cardPageTest];
	const ports = {
		...fakePorts().ports,
		testsOf: async (s: string) => (s === cardFrame ? found : [])
	};
	const stage = {
		stage: 'tester' as const,
		actor: 'harness part tester',
		result: 'fail' as const,
		detail: cardDiffers,
		costUsd: 0,
		minutes: 0,
		cause: 'differs' as const
	};
	const cardPart: BuildPart = {
		name: 'Content card frame',
		kind: 'component',
		component: 'CardFrame',
		target: cardFrame,
		description: 'A surface card frame.',
		test: cardOwnTest,
		task: 'build-rw1amkw9k8-card-frame',
		uses: [],
		reused: false,
		existing: {},
		stages: [stage]
	};
	const build = {
		plan: plan.folder,
		target: 'packages/hub/src/routes/reminders/+page.svelte',
		codeModel: 'claude-sonnet-5-5',
		intelligence: 'medium' as const,
		base: 'base-before-fetch',
		feature: 'build-rw1amkw9k8',
		worker: 'build-rw1amkw9k8',
		parts: [cardPart]
	};
	const run = {
		receipt: receiptFixture(plan, { exists: () => true }),
		build,
		plan,
		ports,
		stopped: false,
		save: async () => undefined,
		record: async () => false,
		budget: { affordable: () => true }
	};
	return { plan, build, cardPart, run };
}

describe('extending a leaf shared component (CardFrame padding, rw1amkw9k8)', () => {
	test('extendExistingPart creates an additive edit task with variant brief and --page check', async () => {
		const { plan, build, cardPart, run } = leafRunFixture();
		expect(await extendExistingPart(run as never, cardPart)).toBe(true);
		expect(cardPart).toMatchObject({
			action: 'edit',
			extended: 'HubRemindersPage',
			test: cardPageTest,
			tests: { existing: [cardOwnTest, callerTest], users: [crossPkgTest], added: [cardPageTest] }
		});
		expect(extendTest(`${testsDir}/card-frame.spec.ts`, 'HubRemindersPage')).toBe(
			`${testsDir}/card-frame.hub-reminders-page.spec.ts`
		);
		expect(extendTest(cardPageTest, 'HubRemindersPage')).toBe(cardPageTest);
		const brief = buildTaskBrief(plan, build, cardPart, {
			landed: {},
			rows: { part: 'Content card frame', rows: [] }
		});
		expect(brief).toContain(
			`Extend the existing shared component CardFrame ("Content card frame") so it also draws the approved HubRemindersPage design.\nEdit this file in place: ${cardFrame}.`
		);
		expect(brief).toContain('examples.HubRemindersPage');
		expect(brief).toMatch(/optional prop named for its axis/);
		expect(brief).toContain(cardDiffers);
		for (const file of [cardOwnTest, callerTest, crossPkgTest])
			expect(brief).toContain(`- ${file}`);
		const argv = changeCheckArgv(build, cardPart);
		expect(argv).toContain('--shared');
		expect(after(argv, '--page')).toBe('HubRemindersPage');
		expect(after(argv, '--base')).toBe(cardPart.registered);
		expect(after(argv, '--users')).toBe(crossPkgTest);
	});
});

function cardSource(
	pages: string[],
	props = 'padded = true',
	style = 'padding: 14px 16px;',
	req = false
) {
	return [
		'<script module lang="ts">\n\texport const example = { padded: true };',
		`\texport const examples = { ${pages.join(', ')} };\n</script>`,
		`<script lang="ts">\n\tlet { ${props} }: { padded?: boolean; variant${req ? '' : '?'}: 'default' | 'roomy' } = $props();\n</script>`,
		`<div class="card" style="${style}"><slot /></div>`
	].join('\n');
}

const homeExample = 'HubHomePage: { padded: true }';
const remindersExample = "HubRemindersPage: { padded: true, variant: 'roomy' }";

async function runCardCheck(repo: string, base: string, reportName: string, then?: string[]) {
	const report = join(repo, `out/${reportName}.json`);
	const judged: string[] = [];
	const argv = [
		...['--base', base, '--target', cardFrame, '--added', cardPageTest],
		...['--existing', `${cardOwnTest},${callerTest}`, '--report', report],
		...['--shared', '--page', 'HubRemindersPage'],
		...(then ? ['--then', JSON.stringify(then)] : [])
	];
	const code = await changeCheck(argv, repo, (cmd) => (judged.push(cmd.join(' ')), true));
	return { code, judged, verdict: JSON.parse(readFileSync(report, 'utf8')) as ChangeVerdict };
}

async function initCardRepo() {
	const repo = await createTempDirectory('harness-leaf-extend-');
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
	const write = (path: string, content: string) => {
		mkdirSync(dirname(join(repo, path)), { recursive: true });
		writeFileSync(join(repo, path), content);
	};
	git('init', '-q');
	git('config', 'user.name', 'Test');
	git('config', 'user.email', 'test@example.invalid');
	write(cardOwnTest, `// ${cardOwnTest}\n`);
	write(callerTest, `// ${callerTest}\n`);
	git('add', '.');
	git('commit', '-q', '-m', 'chore: base before CardFrame was fetched');
	write(cardFrame, cardSource([homeExample]));
	git('add', '.');
	git('commit', '-q', '-m', 'chore: CardFrame fetched and registered');
	return { repo, base: git('rev-parse', 'HEAD'), write };
}

describe('changeCheck on CardFrame padding (rw1amkw9k8) additive variant', () => {
	let ctx: Awaited<ReturnType<typeof initCardRepo>>;
	beforeEach(async () => (ctx = await initCardRepo()));
	afterEach(() => rmSync(ctx.repo, { recursive: true, force: true }));

	test('passes an additive variant prop and keeps existing callers unchanged', async () => {
		ctx.write(
			cardFrame,
			cardSource(
				[homeExample, remindersExample],
				"padded = true, variant = 'default'",
				'padding: var(--pad);'
			)
		);
		ctx.write(cardPageTest, '// asserts roomy padding 16px 20px\n');
		const check = await runCardCheck(ctx.repo, ctx.base, 'pass', ['bun', 'run', 'partTesterCheck']);
		expect(check.code).toBe(0);
		expect(check.verdict.ran.map((r) => `${r.group} ${r.file} ${r.result}`)).toEqual([
			`existing ${cardOwnTest} pass`,
			`existing ${callerTest} pass`,
			`added ${cardPageTest} pass`
		]);
		expect(check.judged).toContain('bun run partTesterCheck');
	});

	test('refuses changing an earlier caller example or making a new prop required', async () => {
		ctx.write(cardFrame, cardSource([homeExample.replace('true', 'false'), remindersExample]));
		expect((await runCardCheck(ctx.repo, ctx.base, 'frozen')).verdict).toMatchObject({
			cause: 'frozen'
		});
		ctx.write(
			cardFrame,
			cardSource(
				[homeExample, remindersExample],
				'padded = true, variant',
				'padding: 14px 16px;',
				true
			)
		);
		expect((await runCardCheck(ctx.repo, ctx.base, 'compat')).verdict).toMatchObject({
			cause: 'compat'
		});
	});
});
