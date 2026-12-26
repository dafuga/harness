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


CARD_FORM = '''(() => {
  const roles = {
    'cc-number': 'card-number',
    'cc-exp-month': 'expiry-month',
    'cc-exp-year': 'expiry-year',
    'cc-csc': 'security-code'
  };
  const getAttr = (el, attr) => (Element.prototype.getAttribute.call(el, attr) || '').trim();
  const scan = (doc, inIframe, frameOrigin) => {
    const out = [];
    for (const el of Document.prototype.querySelectorAll.call(doc, 'input')) {
      const tokens = getAttr(el, 'autocomplete').toLowerCase().split(/\\s+/);
      const token = tokens.find((t) => roles[t]);
      if (!token) continue;
      out.push({
        role: roles[token],
        name: getAttr(el, 'name') || getAttr(el, 'id') || token,
        inIframe,
        frameOrigin
      });
    }
    return out;
  };
  const found = scan(document, false, location.origin);
  for (const frame of Document.prototype.querySelectorAll.call(document, 'iframe')) {
    try {
      const doc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentDocument').get.call(frame);
      if (doc) found.push(...scan(doc, true, doc.location.origin));
    } catch (_) {}
  }
  return found;
})()'''

CLEAR_CARD_FIELDS = '''(() => {
  const tokens = new Set(['cc-number', 'cc-exp-month', 'cc-exp-year', 'cc-csc']);
  const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  for (const el of Document.prototype.querySelectorAll.call(document, 'input')) {
    const ac = (Element.prototype.getAttribute.call(el, 'autocomplete') || '').toLowerCase().split(/\\s+/);
    if (!ac.some((t) => tokens.has(t))) continue;
    setVal.call(el, '');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  return true;
})()'''


def safe_card_fields(answer):
    result = answer.get('result') if isinstance(answer, dict) and 'exceptionDetails' not in answer else None
    value = result.get('value') if isinstance(result, dict) else None
    if not isinstance(value, list):
        return []
    valid_roles = {'card-number', 'expiry-month', 'expiry-year', 'security-code'}
    out = []
    for item in value:
        if (
            isinstance(item, dict)
            and item.get('role') in valid_roles
            and isinstance(item.get('name'), str)
            and item['name']
            and type(item.get('inIframe')) is bool
            and isinstance(item.get('frameOrigin'), str)
        ):
            out.append(dict(role=item['role'], name=item['name'][:128], inIframe=item['inIframe'], frameOrigin=item['frameOrigin'][:2048]))
    return out
