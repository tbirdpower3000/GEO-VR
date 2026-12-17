#!/usr/bin/env python3
"""Checks for the text-to-Claude script (pi/sms_claude.py), with made-up emails: no Gmail, phone or Claude.
They show only your number with the secret word gets through, a faked sender fails Gmail's check, ping answers pong
without Claude, long answers are cut into numbered texts, and Claude gets no command or file-changing tools unless
allow_actions is on. Not that Verizon or Gmail deliver.
    python3 pi/test_sms_claude.py
"""
import os
import sys
import unittest
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sms_claude as s  # noqa: E402

PHONE = '5550001234'
CFG = dict(s.DEFAULTS, phone=PHONE, gmail='pi@example.com', app_password='x' * 16, secret='Otter7', claude='claude')
GOOD = 'mx.google.com; dkim=pass header.i=@vtext.com; spf=pass (google.com: domain of %s@vtext.com) ' \
       'smtp.mailfrom=%s@vtext.com; dmarc=pass header.from=vtext.com' % (PHONE, PHONE)


def mail(body, frm=PHONE + '@vtext.com', auth=GOOD, mms=False):
    if mms:
        m = MIMEMultipart()
        m.attach(MIMEText(body, 'plain'))
    else:
        m = MIMEText(body, 'plain')
    m['From'] = frm
    if auth:
        m['Authentication-Results'] = auth
    return m


class Texts(unittest.TestCase):
    def test_ping(self):
        self.assertEqual(s.handle(CFG, mail('otter7 ping')), 'pong')

    def test_picture_message_from_iphone(self):
        auth = GOOD.replace('vtext.com', 'vzwpix.com')
        self.assertEqual(s.handle(CFG, mail('Otter7 ping', frm=PHONE + '@vzwpix.com', auth=auth, mms=True)), 'pong')

    def test_needs_secret(self):
        self.assertIsNone(s.handle(CFG, mail('ping')))
        self.assertIsNone(s.handle(CFG, mail('otter ping')))

    def test_other_number_or_domain(self):
        self.assertIsNone(s.handle(CFG, mail('otter7 ping', frm='5559999999@vtext.com')))
        self.assertIsNone(s.handle(CFG, mail('otter7 ping', frm=PHONE + '@evil.com')))

    def test_faked_sender_fails_gmail_check(self):
        self.assertIsNone(s.handle(CFG, mail('otter7 ping', auth='mx.google.com; spf=fail smtp.mailfrom=x@evil.com')))
        self.assertIsNone(s.handle(CFG, mail('otter7 ping', auth=None)))
        for fake in ('vtext.com.evil.example', 'notvtext.com'):
            auth = 'mx.google.com; spf=pass smtp.mailfrom=x@%s; dkim=pass header.i=@%s' % (fake, fake)
            self.assertIsNone(s.handle(CFG, mail('otter7 ping', auth=auth)), fake)
        m = mail('otter7 ping', auth='mx.google.com; spf=softfail smtp.mailfrom=x@evil.com')
        m['Authentication-Results'] = GOOD  # one the sender wrote in, below Gmail's
        self.assertIsNone(s.handle(CFG, m))

    def test_pieces(self):
        self.assertEqual(s.pieces('short'), ['short'])
        p = s.pieces('word ' * 400, 150, 6)
        self.assertEqual(len(p), 6)
        self.assertTrue(p[0].startswith('(1/6) ') and p[-1].endswith('...'))
        self.assertTrue(all(len(x) <= 160 for x in p))

    def test_safe_by_default(self):
        cmd = s.claude_command(CFG, 'hi')
        self.assertIn('--tools', cmd)
        self.assertNotIn('Bash', ' '.join(cmd))
        self.assertIn('--strict-mcp-config', cmd)
        cmd = s.claude_command(dict(CFG, allow_actions=True), 'hi')
        self.assertIn('Bash', cmd)


if __name__ == '__main__':
    unittest.main(verbosity=1)
