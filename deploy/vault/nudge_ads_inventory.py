"""Read-only account inventory for Nudge's pinned Google Ads and Meta accounts."""

import json
import os
import sys

from provider_runner_io import (
    FAILURES, bearer, matches, open_store, private_packet, request, require, require_new_record, write_record,
)

GOOGLE_CUSTOMER = '9710308456'
GOOGLE_URL = f'https://googleads.googleapis.com/v26/customers/{GOOGLE_CUSTOMER}/googleAds:search'
GOOGLE_QUERY = 'SELECT customer.id, customer.currency_code, customer.time_zone, customer.status FROM customer'
META_ACCOUNT = '1188876470230217'
META_URL = f'https://graph.facebook.com/v27.0/act_{META_ACCOUNT}?fields=account_id,currency,account_status'


def google_inventory(packet, transport):
    require(set(packet) == {'accessToken', 'developerToken'})
    headers = bearer(packet['accessToken'])
    developer = packet['developerToken']
    require(matches(r'[A-Za-z0-9_-]{1,128}', developer))
    headers['developer-token'] = developer
    result = transport('POST', GOOGLE_URL, headers, {'query': GOOGLE_QUERY})
    [row] = result['results']
    account = row['customer']
    require(account['id'] == GOOGLE_CUSTOMER and not result.get('nextPageToken'))
    currency = account['currencyCode']
    time_zone = account['timeZone']
    status = account['status']
    require(matches(r'[A-Z]{3}', currency))
    require(matches(r'[A-Za-z0-9_+-]{1,64}(/[A-Za-z0-9_+-]{1,64}){0,3}', time_zone))
    require(status in ('ENABLED', 'CANCELED', 'SUSPENDED', 'CLOSED', 'UNKNOWN', 'UNSPECIFIED'))
    return {'provider': 'google-ads', 'customerId': GOOGLE_CUSTOMER, 'currency': currency,
            'timeZone': time_zone, 'status': status}


def meta_inventory(packet, transport):
    require(set(packet) == {'accessToken'})
    result = transport('GET', META_URL, bearer(packet['accessToken']), None)
    require(result['account_id'] == META_ACCOUNT and result['currency'] == 'CAD')
    status = result['account_status']
    require(type(status) is int and 1 <= status <= 1000)
    return {'provider': 'meta', 'accountId': META_ACCOUNT, 'currency': 'CAD', 'status': status}


def main(args):
    require(len(args) in (1, 2) and args[0] in ('google', 'meta'))
    provider = args[0]
    inventory = google_inventory if provider == 'google' else meta_inventory
    if len(args) == 1:
        print(json.dumps(inventory(private_packet(), request), sort_keys=True))
        return
    name = f'nudge-{provider}-inventory.json'
    fd = open_store(args[1])
    try:
        require_new_record(fd, name)
        write_record(fd, name, inventory(private_packet(), request))
    finally:
        os.close(fd)


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except FAILURES:
        sys.exit('Nudge inventory refused the credential, provider response, or account scope.')
