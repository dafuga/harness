"""Turns a person's tap, key or text into the browser's own input events."""

KEYS = {
    'Backspace': 8, 'Delete': 46, 'Enter': 13, 'Tab': 9, 'BackTab': 9, 'Escape': 27, 'ArrowUp': 38,
    'ArrowDown': 40, 'ArrowLeft': 37, 'ArrowRight': 39, 'Home': 36, 'End': 35, 'PageUp': 33, 'PageDown': 34,
}
# A field in another site's frame cannot be inspected, so what is typed there is hidden.
FIELD = '''(() => {
  let at = document.activeElement;
  while (at && at.shadowRoot && at.shadowRoot.activeElement) at = at.shadowRoot.activeElement;
  if (!at || at === document.body || at === document.documentElement) return null;
  const frame = at.tagName === 'IFRAME', input = at.tagName === 'INPUT';
  if (!frame && !input && at.tagName !== 'TEXTAREA' && !at.isContentEditable) return null;
  if (input && ['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file', 'image'].includes(at.type)) return null;
  const box = at.getBoundingClientRect(), part = (y) => Math.min(1, Math.max(0, y / innerHeight));
  const secret = frame || at.type === 'password' || /password|one-time-code|^cc-/.test(at.autocomplete || '');
  return { secret, top: part(box.top), bottom: part(box.bottom) };
})()'''


def key_events(key):
    name = 'Tab' if key == 'BackTab' else key
    shared = dict(key=name, code=name, windowsVirtualKeyCode=KEYS[key], modifiers=8 if key == 'BackTab' else 0)
    down = dict(type='keyDown', text='\r') if key == 'Enter' else dict(type='rawKeyDown')
    return [dict(shared, **down), dict(shared, type='keyUp')]


def tap_events(x, y):
    button = dict(x=x, y=y, button='left', clickCount=1)
    return [dict(type='mouseMoved', x=x, y=y), dict(button, type='mousePressed', buttons=1), dict(button, type='mouseReleased')]
