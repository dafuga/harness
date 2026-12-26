"""Turns a person's tap, key or text into the browser's own input events."""

KEYS = {
    'Backspace': 8, 'Delete': 46, 'Enter': 13, 'Tab': 9, 'BackTab': 9, 'Escape': 27, 'ArrowUp': 38,
    'ArrowDown': 40, 'ArrowLeft': 37, 'ArrowRight': 39, 'Home': 36, 'End': 35, 'PageUp': 33, 'PageDown': 34,
}
# Read through the browser's own getters: an element named 'activeElement' would otherwise hide the real one.
# What cannot be inspected, such as another site's frame or a closed component, counts as secret.
FIELD = '''(() => {
  const get = (type, name, from) => Object.getOwnPropertyDescriptor(type.prototype, name).get.call(from);
  let at = get(Document, 'activeElement', document);
  for (let root; at && (root = get(Element, 'shadowRoot', at)) && get(ShadowRoot, 'activeElement', root);)
    at = get(ShadowRoot, 'activeElement', root);
  if (!at) return null;
  const name = get(Element, 'localName', at), edits = at instanceof HTMLElement && get(HTMLElement, 'isContentEditable', at);
  if (!edits && ['body', 'html', 'a', 'area', 'button', 'select', 'summary', 'audio', 'video'].includes(name)) return null;
  const type = name === 'input' ? get(HTMLInputElement, 'type', at) : '';
  if (['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file', 'image'].includes(type)) return null;
  const hint = (Element.prototype.getAttribute.call(at, 'autocomplete') || '').toLowerCase();
  const known = edits || name === 'input' || name === 'textarea';
  const box = Element.prototype.getBoundingClientRect.call(at), part = (y) => Math.min(1, Math.max(0, y / innerHeight));
  return { secret: !known || type === 'password' || /password|one-time-code|(^|\\s)cc-/.test(hint), top: part(box.top), bottom: part(box.bottom) };
})()'''


def safe_field(answer):
    """No field, or exactly its three values. Anything else is treated as a secret field."""
    result = answer.get('result') if isinstance(answer, dict) and 'exceptionDetails' not in answer else None
    if isinstance(result, dict) and 'value' in result:
        value = result['value']
        if value is None:
            return None
        if isinstance(value, dict) and set(value) == {'secret', 'top', 'bottom'} and type(value['secret']) is bool:
            if all(type(value[k]) in (int, float) and 0 <= value[k] <= 1 for k in ('top', 'bottom')):
                return value
    return dict(secret=True, top=0, bottom=1)


def key_events(key):
    name = 'Tab' if key == 'BackTab' else key
    shared = dict(key=name, code=name, windowsVirtualKeyCode=KEYS[key], modifiers=8 if key == 'BackTab' else 0)
    down = dict(type='keyDown', text='\r') if key == 'Enter' else dict(type='rawKeyDown')
    return [dict(shared, **down), dict(shared, type='keyUp')]


def tap_events(x, y):
    button = dict(x=x, y=y, button='left', clickCount=1)
    return [dict(type='mouseMoved', x=x, y=y), dict(button, type='mousePressed', buttons=1), dict(button, type='mouseReleased')]
