import { describe, expect, test } from 'vitest';
import { orphanedCheckClients, parseCheckProcesses } from '../scripts/shared-checks/checkOrphans';

const me = 501;
// Shapes seen on harbor-mbp-2 on 7 Dec 2026 during the queue jam.
const table = parseCheckProcesses(`
    1     0     0 /sbin/launchd
  700     1   501 tmux new-session -d
  710   700   501 sh -c agy
  720   710   501 harness tracker land 95fm8927xw 1200
  730   720   501 bun run check --item 95fm8927xw --exact --json
  731   730   501 bun scripts/shared-checks.ts --item 95fm8927xw --exact --json
  800     1     0 /usr/sbin/sshd
  810   800     0 sshd-session: danielfugere [priv]
  820   810   501 zsh -c export PATH=... bun run check --item live01 --exact --json
  830   820   501 bun run check --item live01 --exact --json
  831   830   501 bun scripts/shared-checks.ts --item live01 --exact --json
 1745     1   501 bash -c export PATH=... bun run check --item egc6ns --exact --json
 2133  1745   501 bun run check --item egc6ns --exact --json
 2136  2133   501 bun scripts/shared-checks.ts --item egc6ns --exact --json
 4827     1   501 harness tracker land dx5w8d 1190
 8778  4827   501 bun run check --item dx5w8d --exact --json
 8779  8778   501 bun scripts/shared-checks.ts --item dx5w8d --exact --json
 9000     1   501 bun run check --item bare01 --json
 9001  9000   501 bun scripts/shared-checks.ts --item bare01 --json
 9100     1   501 bun run check --serve
 9101  9100   501 bun scripts/shared-checks.ts --serve
 9102     1   501 /Users/fixture/.bun/bin/bun /repo/scripts/shared-checks.ts --drain
 9300     1   501 /opt/harness tracker serve --config /tracker.json
 9310  9300   501 bun run check --item svc001 --exact --json
 9311  9310   501 bun scripts/shared-checks.ts --item svc001 --exact --json
 9200     1   777 bash -c bun run check --item other1
 9201  9200   777 bun scripts/shared-checks.ts --item other1
`);

describe('orphaned shared check clients', () => {
	test('finds clients whose wrapper or tracker land was reparented to pid 1', () => {
		expect(orphanedCheckClients(table, me).sort()).toEqual([2136, 8779, 9001]);
	});

	test('keeps clients under a live ssh session, tmux, the tracker service, queue workers and other users', () => {
		const orphans = orphanedCheckClients(table, me);
		for (const live of [731, 831, 9101, 9102, 9201, 9311]) expect(orphans).not.toContain(live);
	});

	test('treats a vanished ancestor as live rather than guessing', () => {
		const partial = parseCheckProcesses(
			'  50    40   501 bun scripts/shared-checks.ts --item gone01\n'
		);
		expect(orphanedCheckClients(partial, me)).toEqual([]);
	});
});
