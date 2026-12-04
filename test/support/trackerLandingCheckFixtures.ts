import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const checkFixture = `import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const git=(...args)=>execFileSync('/usr/bin/git',args,{encoding:'utf8'}).trim();
const [itemFlag,item,commitFlag,sha,exact,json]=process.argv.slice(2);
if (itemFlag!=='--item'||!item||commitFlag!=='--commit'||sha!==git('rev-parse','HEAD')||exact!=='--exact'||json!=='--json') process.exit(3);
const result={schemaVersion:1,status:'passed',mode:'focused',checks:[{id:'fixture'}],commit:sha,testedCommit:sha,base:git('rev-parse','origin/dev'),tree:git('rev-parse','HEAD^{tree}')};
writeFileSync(process.env.FIXTURE_REPO+'/check.json',JSON.stringify(result));
console.log(JSON.stringify(result));`;

const fluoraTools = `#!/bin/sh
set -eu
root="$HOME/.."
test "\$(pwd)" != "\$(cd "$root/author" && pwd)"
bin=\${0##*/}
case "$bin" in
  svelte-kit) test "$*" = sync ;;
  svelte-check) test "$*" = '--tsconfig ./tsconfig.json' || test "$*" = '--workspace extensions/chrome --tsconfig ./tsconfig.json' ;;
  vitest)
    sha=\$(git rev-parse HEAD)
    base=\$(git rev-parse origin/dev)
    case "$*" in
      "run test/smoke.test.ts --maxWorkers=1")
        test -f "$root/pass-fluora"
        tree=\$(git rev-parse 'HEAD^{tree}')
        printf '{"commit":"%s","base":"%s","tree":"%s"}' "$sha" "$base" "$tree" > "$root/check.json"
        ;;
      "run --changed $base --maxWorkers=1 --passWithNoTests") ;;
      *) exit 3 ;;
    esac
    ;;
esac
`;

export function writeLandingCheckFixture(cwd: string, bin: string, repo: string) {
	if (repo === 'dafuga/fluora') {
		writeFileSync(
			join(cwd, 'package.json'),
			JSON.stringify({ name: 'fluora', scripts: { check: 'exit 99' } })
		);
		for (const tool of ['svelte-kit', 'svelte-check', 'vitest'])
			writeFileSync(join(bin, tool), fluoraTools, { mode: 0o700 });
		writeFileSync(join(bin, 'tracker'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
		return;
	}
	mkdirSync(join(cwd, 'scripts'));
	writeFileSync(
		join(cwd, 'package.json'),
		JSON.stringify({ scripts: { check: 'bun scripts/shared-checks.ts' } })
	);
	writeFileSync(join(cwd, 'scripts', 'shared-checks.ts'), checkFixture);
}
