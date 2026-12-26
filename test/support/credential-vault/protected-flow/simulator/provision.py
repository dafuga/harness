"""Operate one expiring Simulator lease. No HTTP endpoint can provision a login."""
import json, re, runpy, sys, time
from pathlib import Path

resources = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'disposable/resources.py'))
api = resources['api']
cloud = '/d1/database/f521631f-99d7-475a-a41c-ad90d107eb92/query'
hub = '/d1/database/2fba715f-5cc3-4062-9a17-f34ccdaa06bc/query'


def query(db, sql, *args):
    return api(db, 'POST', {'sql': sql, 'params': args})[0]['results']


def tunnel(run, port, add):
    assert 21000 <= port < 59000
    target = next(t for t in api('/cfd_tunnel?is_deleted=false') if t['name'] == 'harness-viewer-test-jtyqcq')
    entry = {'hostname': resources['HOST'], 'path': '^/pf-' + run + '/(v1|control)/',
             'service': 'http://127.0.0.1:' + str(port)}
    resources['route']('/cfd_tunnel/' + target['id'] + '/configurations', entry, add)


def finish(run, port):
    try:
        query(hub, 'DELETE FROM protected_test_sessions WHERE run=?', run)
        query(cloud, 'DELETE FROM cloud_grants WHERE EXISTS(SELECT 1 FROM profile_lease WHERE run=?)', run)
        query(cloud, 'DELETE FROM profile_lease WHERE run=?', run)
    finally:
        tunnel(run, port, False)


def change(action, run, port, data):
    assert re.fullmatch('[a-f0-9]{32}', run)
    now = int(time.time()*1000)
    if action == 'start':
        assert re.fullmatch(r'[\w-]{43}', data['verifier'])
        deadline = now + 480000
        sql = ('INSERT INTO profile_lease(slot,run,deadline) VALUES(1,?,?) ON CONFLICT(slot) DO UPDATE '
               'SET run=excluded.run,deadline=excluded.deadline,signing=NULL,decision=NULL,seed=hex(randomblob(32)) '
               'WHERE deadline<? RETURNING slot')
        held = query(cloud, sql, run, deadline, now)
        if not held:
            raise RuntimeError('TEST lane busy')
        query(cloud, 'DELETE FROM cloud_grants WHERE EXISTS(SELECT 1 FROM profile_lease WHERE run=?)', run)
        tunnel(run, port, True)
        query(hub, 'INSERT INTO protected_test_sessions(run,verifier,deadline) VALUES(?,?,?)',
              run, data['verifier'], deadline)
    elif action == 'pins':
        rows = query(cloud, 'UPDATE profile_lease SET signing=?,decision=? WHERE run=? AND deadline>? RETURNING slot',
                     data['signingKey'], data['decisionKey'], run, now)
        if not rows:
            raise RuntimeError('Missing lease')
    elif action == 'finish':
        finish(run, port)


if __name__ == '__main__':
    change(sys.argv[1], sys.argv[2], int(sys.argv[3]), json.load(sys.stdin))
