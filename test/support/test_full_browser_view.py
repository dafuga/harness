"""Full Chrome's view against the light browser's own tests, on a virtual display of its own.

Set FULL_BROWSER to the real Chrome. It needs Xvnc, openbox, dbus-daemon and the accessibility bus of the image.
"""
import fcntl
from itertools import count
import os
from pathlib import Path
import signal
import subprocess
import sys
import time
import unittest

import test_light_browser as light

BROWSER = os.environ.get('FULL_BROWSER')
VIEW = light.SOURCE / 'full-browser-view.py'
PROBE = Path('/tmp/harness-chrome-session')
PLAIN = '''<body style="margin:0"><input id=FIELD style="position:absolute;left:0;top:0;width:50%;height:100px">'''


@unittest.skipUnless(BROWSER, 'FULL_BROWSER is not set')
class View(light.Driver):
    """What differs: the page opens in a new tab, and Chrome's window is never narrower than 500."""
    # Whole clicks of the wheel, 120 each.
    SCROLLED = 240
    displays = count(os.getpid() % 5000 + 100)
    # The sign-in check of full Chrome is a program of its own.
    test_the_sign_in_check_uses_a_page_nobody_is_shown = None

    def setUp(self):
        super().setUp()
        self.open('/next')
        self.ask('size', width=1280, height=800)
        self.until(lambda: (self.ask('frame', after=0) or {}).get('height') == 800, 20)

    def start(self):
        number = next(self.displays)
        port = number + 20000
        self.environment = dict(os.environ, HOME=str(self.home), XDG_CONFIG_HOME=f'{self.home}/.config',
                                XDG_RUNTIME_DIR=str(self.home), DISPLAY=f':{number}',
                                DBUS_SESSION_BUS_ADDRESS=f'unix:path={self.home}/bus', ACCESSIBILITY_ENABLED='1')
        self.spawn('dbus-daemon', '--session', f'--address=unix:path={self.home}/bus', '--nofork')
        self.spawn('Xvnc', f':{number}', '-geometry', '600x1100', '-depth', '24', '-localhost', '-rfbport', str(port),
                   '-SecurityTypes', 'None', '-AlwaysShared', '-nolisten', 'tcp')
        self.until(lambda: os.path.exists(f'/tmp/.X11-unix/X{number}') and os.path.exists(f'{self.home}/bus'))
        self.spawn('openbox')
        self.command = [BROWSER, f'--user-data-dir={self.home}/profile', *os.environ.get('FULL_BROWSER_FLAGS', '').split()]
        self.browser = self.spawn(*self.command, '--force-renderer-accessibility', '--no-first-run', '--no-default-browser-check',
                                  '--disable-gpu', '--disable-sync', '--window-position=0,0', '--window-size=600,1100', '--start-maximized', 'about:blank')
        self.driver = self.spawn(sys.executable, '-I', str(VIEW), self.address, f'{self.home}/profile', str(port))
        self.until(lambda: os.path.exists(self.address), 20)
        self.pipe = light.socket.socket(light.socket.AF_UNIX)
        self.addCleanup(self.pipe.close)
        self.pipe.connect(self.address)
        self.lines = self.pipe.makefile('rb')
        self.until(lambda: 'ok' in self.raw(b'{"ask":"status"}'), 20)

    def spawn(self, *command):
        quiet = None if command[0] == sys.executable else subprocess.DEVNULL
        process = subprocess.Popen(command, env=self.environment, start_new_session=True, stdout=quiet, stderr=quiet)

        def end():
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
        self.addCleanup(end)
        return process

    def ask(self, name, **values):
        if name != 'open':
            return super().ask(name, **values)
        # As the start script and the sign-in check open a page: Chrome is told by a second start, never controlled.
        subprocess.run([*self.command, values['url']], env=self.environment, check=True, timeout=10,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def test_the_page_size_changes_and_comes_back(self):
        self.open('/form')
        self.ask('size', width=390, height=700)
        self.until(lambda: (self.site.state['w'], self.site.state['h']) == (500, 897))
        self.until(lambda: (self.ask('frame', after=0) or {}).get('width') == 500)
        self.ask('size', width=1280, height=800)
        self.until(lambda: (self.site.state['w'], self.site.state['h']) == (1280, 800))

    def test_small_movements_of_a_finger_add_up(self):
        self.open('/form')
        for _ in range(12):
            self.send(dict(type='scroll', x=0.5, y=0.5, dx=0, dy=30))
        self.until(lambda: self.site.state.get('y') == 360)

    def test_a_tap_lands_in_a_pop_up_of_another_size(self):
        self.open('/opens-small')
        self.send(dict(type='tap', x=0.5, y=0.5))
        self.until(lambda: self.ask('status')['address'].endswith('/small'))
        page = self.page()
        shown = self.ask('frame', after=0)
        self.assertLess(shown['width'], 700, 'only the pop-up is shown')
        self.assertIsNone(self.refused(page, dict(type='tap', x=1 - 20 / shown['width'], y=1 - 15 / shown['height'])))
        self.until(lambda: f"/hit-{shown['width']}" in self.site.seen)

    def test_pop_ups_dialogs_downloads_and_failed_pages(self):
        self.open('/form')
        self.send(dict(type='tap', x=0.1, y=0.8))
        self.until(lambda: self.ask('status')['address'].endswith('/popup'))
        self.open('/next')
        self.ask('open', url='http://127.0.0.1:9/')
        self.until(lambda: self.raw(b'{"ask":"status"}').get('ok', {}).get('address') != self.site.url[7:] + '/next')
        self.open('/next')
        self.assertFalse(self.ask('status')['failed'])

    def test_letters_the_keyboard_lacks_arrive_too(self):
        self.open('/form')
        # More new letters than the keyboard has spare keys, and typing for longer than a viewer may be silent.
        text = 'pässwörd ñÇ 日本語 абвгдежзийклмнопрстуфхцчшщъыьэюя ЖЙ ñ'
        self.send(dict(type='tap', x=0.1, y=0.05), dict(type='text', text=text))
        self.until(lambda: self.site.state.get('a') == text)

    def test_a_question_from_chrome_itself_can_be_answered(self):
        self.ask('open', url=self.site.url + '/ask')
        self.until(lambda: '/ask' in self.site.seen)
        time.sleep(1)
        self.send(dict(type='key', key='Escape'))
        self.until(lambda: '/said-false' in self.site.seen)

    def test_a_page_cannot_lie_about_the_field(self):
        hidden = dict(secret=True, top=0, bottom=0.125)
        self.open('/liar')
        self.send(dict(type='tap', x=0.1, y=0.05))
        self.assertEqual(self.ask('status')['field'], hidden)
        fields = {'role-button': 'a type=password role=button', 'code': 'one-time-code', 'plain': 'a'}
        for path, field in fields.items():
            page = self.home / f'{path}.html'
            page.write_text(PLAIN.replace('FIELD', field))
            self.ask('open', url=f'file://{page}')
            time.sleep(1)
            self.send(dict(type='tap', x=0.1, y=0.05))
            self.assertEqual(self.ask('status')['field'], dict(hidden, secret=path != 'plain'), path)

    def test_nobody_is_shown_the_window_of_the_sign_in_check(self):
        self.open('/form')
        page = self.page()
        PROBE.mkdir(exist_ok=True)
        with (PROBE / 'probe.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            self.assertIsNone(self.ask('frame', after=0))
            self.assertEqual(self.raw(b'{"ask":"status"}'), dict(error='refused'))
            self.assertEqual(self.refused(page, dict(type='text', text='x')), 'page-changed')
        self.assertEqual(self.page(), page, 'the page is there again')

    def test_chrome_is_not_told_that_a_program_looks_on(self):
        arguments = Path(f'/proc/{self.browser.pid}/cmdline').read_text()
        self.assertNotRegex(arguments, 'remote-debugging|enable-automation|headless|user-agent')
        self.assertFalse((self.home / 'profile/DevToolsActivePort').exists())

    def test_closing_keeps_what_the_site_stored(self):
        self.open('/form')
        self.driver.send_signal(signal.SIGTERM)
        self.assertEqual(self.driver.wait(10), 0)
        self.assertFalse(os.path.exists(self.address))
        self.assertIsNone(self.browser.poll(), 'Chrome stays open')
        self.assertEqual((self.home / 'last-page').read_text(), self.site.url + '/form')


if __name__ == '__main__':
    unittest.main()
