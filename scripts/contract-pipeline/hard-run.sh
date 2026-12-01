#!/bin/sh
# One command, no coordinator: Sonnet map -> Opus review of the map -> Sonnet contracts -> Haiku step
# builds -> declared checks, every module in parallel. Run from the checkout root:
#   sh scripts/contract-pipeline/hard-run.sh <tracker-item> <new-out-dir> <verification-map.json> <unit...>
# Result: <out>/summary.json (passed of total, minutes per stage, cost, failures and why).
set -u
item="$1"; out="$2"; vmap="$3"; shift 3
n=$#; wide=$n; [ "$wide" -gt 32 ] && wide=32
goal="${HARNESS_HARD_GOAL:-Describe the pinned modules and preserve supported behavior with ground-truth quality evidence. State exact errors, defaults, normalization, dedupe and runtime dependencies; add a real verification case for a changed branch when missing.}"
clean() {
	env -i HOME="$HOME" USER="$USER" LOGNAME="$USER" TMPDIR="${TMPDIR:-/tmp}" \
		PATH="${HARNESS_RIG_BIN:+$HARNESS_RIG_BIN:}$HOME/.local/bin:$HOME/.bun/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin" "$@"
}
mkdir -p "$out"; t0=$(date +%s)
# The map may cover more modules than this run: keep the selected ones.
python3 -c 'import json,sys; m=json.load(open(sys.argv[1])); json.dump({u:m[u] for u in sys.argv[3:]},open(sys.argv[2],"w"),indent=1)' \
	"$vmap" "$out/verification.json" "$@" && vmap="$out/verification.json"
# HARNESS_HARD_FROZEN names an earlier run: its contracts are reused as they are, so two runs that
# differ only on the build side are measured on the same contract checks.
if [ -n "${HARNESS_HARD_FROZEN:-}" ]; then
	rm -rf "$out/pipeline"; cp -R "$HARNESS_HARD_FROZEN/pipeline" "$out/pipeline"; contracts=$?
else
	clean HARNESS_CONTRACT_KEEP_GOING=1 HARNESS_CONTRACT_SMALL="${HARNESS_CONTRACT_SMALL:-1}" bun scripts/contract-pipeline.ts --item "$item" --feature "hard-$t0" --goal "$goal" \
		--out "$out/pipeline" --budget-usd "${HARNESS_HARD_BUDGET:-72}" --parallel "$wide" --from-scratch \
		--verification-map "$vmap" "$@" > "$out/contracts.log" 2>&1
	contracts=$?
fi
t1=$(date +%s)
build=1
# One contract that failed does not stop the set: every published task is still built.
if [ -d "$out/pipeline/tasks" ]; then
	# A task published without a declared check gets the pilot check over its verification files.
	python3 - "$out/pipeline/tasks" <<'PY'
import glob, json, sys
for path in glob.glob(sys.argv[1] + '/*.json'):
    task = json.load(open(path))
    if not task.get('check') and not task.get('wantedContract', {}).get('check'):
        files = ['./' + file for file in task.get('verificationFiles') or []]
        task['check'] = {'argv': ['bun', 'scripts/h12bs4-pilot-verify.ts', *files]}
        json.dump(task, open(path, 'w'), indent=1)
PY
	clean HARNESS_STEP_MODULES="${HARNESS_STEP_MODULES:-$n}" HARNESS_STEP_PARALLEL="${HARNESS_STEP_PARALLEL:-3}" \
		HARNESS_STEP_ATTEMPTS="${HARNESS_STEP_ATTEMPTS:-3}" HARNESS_STEP_FRESH=1 HARNESS_STEP_IMPLEMENT="${HARNESS_STEP_IMPLEMENT:-0}" \
		HARNESS_IMPLEMENT_ROUNDS="${HARNESS_IMPLEMENT_ROUNDS:-2}" HARNESS_STEP_SERIAL="${HARNESS_STEP_SERIAL:-}" HARNESS_STEP_TESTER_TASKS="${HARNESS_STEP_TESTER_TASKS:-}" \
		HARNESS_STEP_SECOND="${HARNESS_STEP_SECOND:-2}" HARNESS_STEP_REVIEW="${HARNESS_STEP_REVIEW:-0}" HARNESS_STEP_CALLS="${HARNESS_STEP_CALLS:-16}" \
		bun scripts/contract-pipeline/stepBuildCli.ts "$out/pipeline/tasks" "$out/build" "$@" > "$out/build.log" 2>&1
	build=$?
	# Implement mode replaces module code in place; whatever happened, the withheld files go back.
	[ -f "$out/build/withheld.txt" ] && sort -u "$out/build/withheld.txt" | xargs git checkout --
fi
t2=$(date +%s)
python3 - "$out" "$contracts" "$build" "$t0" "$t1" "$t2" "$@" <<'PY'
import json, os, sys
out, contracts, build, t0, t1, t2, *units = sys.argv[1:]
def load(path):
    try: return json.load(open(path))
    except Exception: return None
def contract_checks(path):
    """How the contract stage's small calls went: rows written, passed first time, never passed."""
    events = [json.loads(line) for line in open(path) if '"check-written"' in line] if os.path.exists(path) else []
    last = {}
    for event in events: last[(event['unit'], event['caseId'])] = event
    return {'written': len(last), 'calls': len(events),
            'passedFirst': sum(1 for event in events if event['attempt'] == 1 and event['ok']),
            'unproven': sum(1 for event in last.values() if not event['ok']),
            'browserRun': sum(1 for event in last.values() if event['lane'] == 'browser')}
rows, build_cost, build_calls = [], 0, 0
for unit in units:
    r = load(f'{out}/build/{unit}.result.json')
    implemented = bool(r and str(r.get('implementedBy', '')).startswith('haiku'))
    rows.append({'unit': unit, 'pass': bool(r and r.get('contractPass' if implemented else 'nativePass')),
                 'declaredCheckPass': r and r.get('nativePass'), 'judged': r and r.get('judged'), 'rows': r and r.get('rows'),
                 'stepPassed': r and r.get('stepPassed'), 'failed': r and r.get('failed'),
                 'decided': r and r.get('decided'), 'decidedPassed': r and r.get('decidedPassed'),
                 'passOfDecided': r and r.get('passOfDecided'), 'failedCauses': r and r.get('failedCauses'),
                 'timedOut': r and r.get('timedOut'),
                 'proof': r and r.get('proof'), 'implementedBy': r and r.get('implementedBy'), 'implementRounds': r and r.get('implementRounds'),
                 'hiddenTests': r and r.get('hiddenTests') and {k: r['hiddenTests'].get(k) for k in ('ok', 'passed', 'total', 'failed', 'files')},
                 'testsWrittenBy': r and r.get('testsWrittenBy'), 'undecided': r and r.get('undecided'), 'templates': r and r.get('templates'),
                 'calls': r and r.get('calls'), 'costUsd': r and r.get('costUsd'), 'buildSeconds': r and r.get('buildSeconds'),
                 'checkTail': r and (r.get('checkTail') or '')[-600:], 'revised': r and r.get('revised'),
                 'why': r.get('why') if r else 'no build result'})
    build_cost += (r or {}).get('costUsd') or 0
    build_calls += (r or {}).get('calls') or 0
review = load(out + '/pipeline/opus-map-review.json')
frozen = os.environ.get('HARNESS_HARD_FROZEN') or None
contract_cost = load(out + '/pipeline/cost.json') or {}
data_file = os.environ.get('HARNESS_STEP_TESTER_TASKS', '') + '/row-data.json' if os.environ.get('HARNESS_STEP_TESTER_TASKS') else ''
data = (load(data_file) or {}) if data_file else {}
data_carried = bool(os.environ.get('HARNESS_CHECK_DATA_CARRIED') == '1' or (data_file and os.path.exists(data_file) and int(t0) - os.path.getmtime(data_file) > 600))
data_spent = bool(data) and not data_carried
cost = {'contracts': {'usd': round(contract_cost.get('reportedCostUsd', 0), 4), 'spentInThisRun': not frozen, 'carriedOverFrom': frozen,
                      'stages': {name: round(stage.get('costUsd', 0), 4) for name, stage in (contract_cost.get('stages') or {}).items()}},
        'checkData': {'usd': round((data.get('totals') or {}).get('costUsd', 0), 4), 'spentInThisRun': data_spent, 'calls': (data.get('totals') or {}).get('calls', 0),
                      'model': data.get('model'), 'from': os.environ.get('HARNESS_STEP_TESTER_TASKS') or None,
                      'means': 'the last check-data stage only; excluded from spentUsd when carried over from an earlier run'},
        'build': {'usd': round(build_cost, 4), 'calls': build_calls, 'means': 'implementation and repair calls of this run'}}
cost['spentUsd'] = round((0 if frozen else cost['contracts']['usd']) + (cost['checkData']['usd'] if data_spent else 0) + cost['build']['usd'], 4)
fixtures = [json.loads(line) for line in open(out + '/build/events.ndjson')
            if '"fixture-result"' in line] if os.path.exists(out + '/build/events.ndjson') else []
summary = {'passed': sum(row['pass'] for row in rows), 'total': len(units),
           'passMeans': 'every contract check decided and passed (declared pilot check and existing unit tests are reported per module)',
           'existingTestsAllPass': sum(1 for row in rows if (row['hiddenTests'] or {}).get('ok')),
           'checksPassed': sum(row['stepPassed'] or 0 for row in rows), 'checksTotal': sum(row['rows'] or 0 for row in rows),
           'passedOfDecided': sum(1 for row in rows if row['passOfDecided']),
           'passOfDecidedMeans': 'every check a judge decided passed; undecided checks and defective rows (failed[].failed[].cause "undecided" or "check") are tester or data problems and do not count against the implementer',
           'checksDecided': sum(row['decided'] or 0 for row in rows), 'checksDecidedPassed': sum(row['decidedPassed'] or 0 for row in rows),
           'failedCauses': {cause: sum((row['failedCauses'] or {}).get(cause, 0) for row in rows) for cause in ('code', 'undecided', 'check')},
           'checksTimedOut': sum(row['timedOut'] or 0 for row in rows),
           'timedOutMeans': 'checks whose tester run was stopped at its limit twice (modules[].timedOut); they fail with cause "code": most likely the new code never finishes',
           'fixtures': {'written': len(fixtures), 'passedUnasked': sum(1 for event in fixtures if event.get('ok'))},
           'implementedBy': 'haiku (existing code withheld)' if os.environ.get('HARNESS_STEP_IMPLEMENT') == '1' else 'existing code',
           'frozenFrom': os.environ.get('HARNESS_HARD_FROZEN') or None,
           'contractChecks': contract_checks(out + '/pipeline/events.ndjson'),
           'minutes': round((int(t2) - int(t0)) / 60, 1), 'contractMinutes': round((int(t1) - int(t0)) / 60, 1),
           'buildMinutes': round((int(t2) - int(t1)) / 60, 1), 'costUsd': cost['spentUsd'], 'cost': cost,
           'costMeans': 'costUsd is what this run spent: contracts unless carried over from frozenFrom, the last check-data stage, and the build; cost splits it by stage',
           'contractsExit': int(contracts), 'buildExit': int(build),
           'mapReview': review and {'changed': [v['id'] for v in review['verdicts'] if v['verdict'] == 'CHANGES']},
           'revisedRows': [{'unit': row['unit'], **item} for row in rows for item in row['revised'] or []],
           'failed': [row for row in rows if not row['pass']],
           'modules': [{k: v for k, v in row.items() if k not in ('failed', 'revised', 'checkTail')} for row in rows]}
json.dump(summary, open(out + '/summary.json', 'w'), indent=1)
print(json.dumps({k: v for k, v in summary.items() if k not in ('failed', 'revisedRows', 'modules')}))
PY
