"""Install once after reviewing the dry run. Refuse existing service definitions."""
import os
import plistlib
import subprocess
import sys
from pathlib import Path

LABEL = 'com.daniel.disk-keeper'
PYTHON = '/usr/bin/python3'


def definitions(home, mac):
    script = home / '.local/bin/disk_keeper.py'
    env = f'{home}/.local/bin:{home}/.bun/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin'
    if mac:
        path = home / 'Library/LaunchAgents' / (LABEL + '.plist')
        yield path, plistlib.dumps({
            'Label': LABEL,
            'StartInterval': 3600,
            'EnvironmentVariables': {'PATH': env},
            'ProgramArguments': [PYTHON, '-I', str(script), '--apply'],
        })
    else:
        units = home / '.config/systemd/user'
        yield units / 'disk-keeper.service', f"""[Unit]
Description=Report disk pressure and reclaim stale caches
[Service]
Type=oneshot
Environment="PATH={env}"
ExecStart={PYTHON} -I "{script}" --apply
TimeoutStartSec=50min
""".encode()
        yield units / 'disk-keeper.timer', b"""[Unit]
Description=Hourly disk keeper
[Timer]
OnCalendar=hourly
Persistent=true
[Install]
WantedBy=timers.target
"""


def install(home, mac, apply):
    plans = list(definitions(home, mac))
    for path, data in plans:
        if path.resolve() != path or path.exists():
            raise FileExistsError(path)
        print(path, data.decode())
    if not apply:
        return
    for path, data in plans:
        write_definition(path, data)
    start_service(mac, plans[0][0])


def write_definition(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as out:
        out.write(data)


def start_service(mac, plist):
    if mac:
        domain = f'gui/{os.getuid()}'
        subprocess.run(['launchctl', 'bootstrap', domain, plist], check=True)
        subprocess.run(['launchctl', 'kickstart', f'{domain}/{LABEL}'], check=True)
    else:
        commands = [
            ['daemon-reload'],
            ['enable', '--now', 'disk-keeper.timer'],
            ['start', 'disk-keeper.service'],
        ]
        for args in commands:
            subprocess.run(['systemctl', '--user', *args], check=True)


if __name__ == '__main__':
    install(Path.home().resolve(), sys.platform == 'darwin', sys.argv[1:] == ['--apply'])
