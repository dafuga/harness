import unittest
from unittest.mock import Mock

from telegram_agent_channel import DriverError, execute

BINDING = {'bot_id': 101, 'username': 'synthetic_bot', 'groups': [-124]}
BOT = {'id': 101, 'is_bot': True, 'username': 'synthetic_bot'}


class TelegramAgentChannelTest(unittest.TestCase):
    def test_filters_other_rooms_before_returning_updates(self):
        def event(update_id, group):
            return {'update_id': update_id, 'message': {
                'message_id': update_id,
                'chat': {'id': group, 'type': 'group', 'title': 'private group'},
                'from': {'id': 41, 'is_bot': False, 'first_name': 'private name'},
                'text': 'Fixture body',
            }}
        call = Mock(return_value=[event(1, -124), event(2, -555)])
        result = execute({'method': 'getUpdates', 'body': {
            'offset': 0, 'timeout': 25, 'allowed_updates': ['message'],
        }}, BINDING, 'fixture', call)
        self.assertEqual(result, [
            {'update_id': 1, 'message': {
                'message_id': 1, 'chat': {'id': -124, 'type': 'group'},
                'from': {'id': 41, 'is_bot': False}, 'text': 'Fixture body',
            }},
            {'update_id': 2},
        ])

    def test_rejects_other_rooms_and_wire_fields_before_contacting_provider(self):
        call = Mock()
        for params in ({'chat_id': -555}, {'reply_parameters': {'message_id': 9, 'chat_id': -555}}):
            with self.assertRaises(DriverError):
                execute({'method': 'sendMessage', 'body': {
                    'chat_id': -124, 'text': 'Fixture', **params,
                }}, BINDING, 'fixture', call)
        call.assert_not_called()

    def test_verifies_bot_before_sending_and_returns_only_delivery_coordinates(self):
        packet = {'method': 'sendMessage', 'body': {
            'chat_id': -124, 'text': 'Fixture', 'reply_parameters': {'message_id': 9},
        }}
        wrong = Mock(return_value={**BOT, 'id': 112})
        with self.assertRaises(DriverError):
            execute(packet, BINDING, 'fixture', wrong)
        wrong.assert_called_once_with('getMe', {}, 'fixture')
        approved = Mock(side_effect=[BOT, {
            'message_id': 10, 'text': 'Fixture', 'chat': {'id': -124, 'type': 'group'},
        }])
        self.assertEqual(execute(packet, BINDING, 'fixture', approved), {
            'message_id': 10, 'chat': {'id': -124, 'type': 'group'},
        })


if __name__ == '__main__':
    unittest.main()
