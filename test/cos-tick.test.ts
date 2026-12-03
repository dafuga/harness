import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const tick = fileURLToPath(new URL('../scripts/cos-tick', import.meta.url));
const fixture = `
import json, runpy, sys
from datetime import datetime
from pathlib import Path

class Clock(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls.fromisoformat(sys.argv[3]).astimezone(tz)

def tracker(args, timeout=12):
    assert args[:2] == ['tracker', 'alert'], args
    alerts.append(args[-1])
    return (0 if sys.argv[4] == 'ok' else 1), ''

alerts = []
read = runpy.run_path(sys.argv[1])['phone_poll_line']
read.__globals__.update(PHONE_POLLS_PATH=Path(sys.argv[2]), datetime=Clock, run_cmd=tracker)
print(json.dumps([read(), alerts]))
`;
import { createTempDirectorySync } from './support/temporary';

test('the CoS phone monitor alerts once per stale authenticated queue poll episode', () => {
	const directory = createTempDirectorySync('cos-phone-monitor-');
	const path = join(directory, 'phone-polls.jsonl');
	const now = '2026-12-02T10:00:00+00:00';
	const poll = (time: string, extra = {}) =>
		JSON.stringify({
			time,
			deviceId: 'daniel-iphone-mac',
			status: 200,
			requestIds: [],
			vaultAddIds: [],
			...extra
		});
	const read = (clock = now, result = 'ok'): [string, string[]] =>
		JSON.parse(
			execFileSync('python3', ['-B', '-c', fixture, tick, path, clock, result], {
				encoding: 'utf8'
			})
		);
	try {
		expect(read()).toEqual([expect.stringContaining('no log'), []]);
		writeFileSync(`${path}.previous`, poll('2026-12-02T09:00:00Z') + '\n');
		writeFileSync(
			path,
			[
				poll('2026-12-02T09:45:00Z', { status: 403 }),
				poll('2026-12-02T09:50:00Z', { deviceId: 'other-approver' }),
				poll('2026-12-02T09:55:00Z', { requestIds: null }),
				'{broken',
				''
			].join('\n')
		);
		expect(read()[1]).toEqual([]);
		const stale = '2026-12-02T10:00:01+00:00';
		expect(read(stale, 'error')[1]).toEqual([expect.stringContaining('over 1 hour')]);
		expect(read(stale)[1]).toEqual([expect.stringContaining('over 1 hour')]);
		expect(read(stale)[1]).toEqual([]);
		writeFileSync(path, poll('2026-12-02T10:01:00Z') + '\n');
		expect(read('2026-12-02T10:02:00+00:00')).toEqual([expect.stringContaining('reqs=0'), []]);
		expect(read('2026-12-02T11:02:00+00:00')[1]).toEqual([expect.stringContaining('over 1 hour')]);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});
