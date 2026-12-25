"""Which page shows whether the saved sign-in still works, and how its address is read. Used with both browsers."""
import re
from urllib.parse import urlsplit

GOOGLE_ACCOUNT_PAGE = 'https://myaccount.google.com/security'


def classify_google(url):
    location = urlsplit(url)
    if location.scheme != 'https':
        return 'unknown'
    if location.netloc == 'myaccount.google.com':
        if re.fullmatch(r'/(?:u/\d+/)?security/?', location.path):
            return 'ready'
        if location.path.rstrip('/') == '/intro/security':
            return 'reauth-required'
    if location.netloc == 'accounts.google.com':
        if location.path.startswith(('/v3/signin/', '/signin/')) or location.path == '/ServiceLogin':
            return 'reauth-required'
    return 'unknown'
