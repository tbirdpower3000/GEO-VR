#!/usr/bin/env python3
"""Text the Pi, and Claude answers by text.

You text a Gmail address kept just for this. Verizon hands the text to Gmail as an email from
<your number>@vtext.com (or @vzwpix.com when the iPhone sends it as a picture message). This script checks that inbox
every so often, keeps only mail from your number that starts with your secret word, runs the rest of the text through
Claude on the Pi, and texts the answer back to <your number>@vtext.com in short pieces.

    python3 sms_claude.py --setup    asks for your number, the Gmail, its app password and the secret word, and keeps
                                     them only on this Pi, in ~/.geo-pi/sms.json (only you can read it)
    python3 sms_claude.py            runs (the geo-sms service starts it with the Pi)
    python3 sms_claude.py --once     checks the inbox once and stops (for a test)

Texts (secret word first, then a space):
    <word> ping                      answers "pong" without Claude: the quick test
    <word> <anything else>           Claude's answer

Safe by default: Claude may only read files and search the web. It cannot run commands, change files or move the
motors unless "allow_actions" is true in ~/.geo-pi/sms.json (then restart the service).
Nothing here is ever sent anywhere but Gmail and your phone. Verizon may delay or drop these texts; that is outside
this script.
"""
import email
import email.header
import email.utils
import getpass
import hmac
import imaplib
import json
import os
import re
import shutil
import smtplib
import ssl
import subprocess
import sys
import time
from email.mime.text import MIMEText

HOME = os.path.expanduser('~')
CONFIG = os.path.join(HOME, '.geo-pi', 'sms.json')
LOG = os.path.join(HOME, '.geo-pi', 'sms.log')
GATEWAYS = ('vtext.com', 'vzwpix.com')   # Verizon: plain texts, and texts an iPhone sends as picture messages
SAFE_TOOLS = 'Read,Grep,Glob,WebSearch'  # what Claude may use when allow_actions is off
DEFAULTS = {
    'poll_seconds': 30,
    'piece_chars': 150,        # a text is 160 characters; the rest is the "(1/3) " in front
    'max_pieces': 6,           # longer answers are cut, so a chatty answer cannot send 40 texts
    'claude_seconds': 300,
    'allow_actions': False,
    'workdir': os.path.join(HOME, 'microscope'),
    'require_pass': True,      # also need Gmail's own check that the mail really came from Verizon
}


def log(msg):
    line = time.strftime('%Y-%m-%d %H:%M:%S ') + msg
    print(line, flush=True)
    try:
        with open(LOG, 'a') as f:
            f.write(line + '\n')
    except OSError:
        pass


def digits(s):
    return re.sub(r'\D', '', s or '')


def load_config(path=CONFIG):
    with open(path) as f:
        cfg = dict(DEFAULTS, **json.load(f))
    cfg['phone'] = digits(cfg.get('phone'))[-10:]
    for k in ('phone', 'gmail', 'app_password', 'secret'):
        if not cfg.get(k):
            raise SystemExit('%s is missing in %s: run  python3 sms_claude.py --setup' % (k, path))
    return cfg


def setup(path=CONFIG):
    print('Saved only on this Pi, in %s, readable only by you.\n' % path)
    old = {}
    if os.path.exists(path):
        with open(path) as f:
            old = json.load(f)
    def ask(label, key, hide=False):
        have = old.get(key)
        hint = ' (Enter keeps the saved one)' if have else ''
        val = (getpass.getpass if hide else input)('%s%s: ' % (label, hint)).strip()
        return val or have
    phone = digits(ask('Your 10-digit phone number', 'phone'))[-10:]
    gmail = ask('The Gmail address for the Pi', 'gmail')
    pw = (ask('Its 16-letter app password (hidden as you type)', 'app_password', hide=True) or '').replace(' ', '')
    secret = ask('Your secret word (hidden as you type)', 'secret', hide=True)
    if len(phone) != 10 or '@' not in (gmail or '') or len(pw) != 16 or not secret:
        raise SystemExit('Something looks wrong (number must be 10 digits, app password 16 letters). Nothing saved.')
    cfg = dict(old, phone=phone, gmail=gmail, app_password=pw, secret=secret)
    cfg.setdefault('claude', shutil.which('claude') or os.path.join(HOME, '.local', 'bin', 'claude'))
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        json.dump(cfg, f, indent=1)
    os.chmod(path, 0o600)
    print('Saved. Trying the Gmail sign-in...')
    try:
        imap = imaplib.IMAP4_SSL('imap.gmail.com')
        imap.login(gmail, pw)
        imap.logout()
        print('Gmail sign-in works.')
    except Exception as e:  # noqa: BLE001
        print('Gmail sign-in failed (%s). Check the address and app password, then run --setup again.' % e)


# ---- reading a text out of an email ---------------------------------------------------------------------------------

def sender(msg):
    return email.utils.parseaddr(msg.get('From', ''))[1].lower()


def from_phone(msg, phone):
    """True only when the mail is from <phone>@vtext.com or <phone>@vzwpix.com."""
    user, _, domain = sender(msg).partition('@')
    return domain in GATEWAYS and digits(user)[-10:] == phone and len(digits(user)) in (10, 11)


def verizon_passed(msg):
    """Gmail writes its own Authentication-Results: an email made to look like it is from your number fails here."""
    # only the top one: Gmail adds it last, so it sits first; one the sender wrote in sits below and is not trusted
    res = ((msg.get_all('Authentication-Results') or [''])[0]).lower()
    if not res.strip().startswith('mx.google.com'):
        return False
    # the whole domain: "vtext.com.evil.example" or "notvtext.com" must not count
    return any(re.search(r'(spf|dkim|dmarc)=pass\b[^;]*[@=.]' + re.escape(g) + r'(?![\w.-])', res) for g in GATEWAYS)


def text_of(msg):
    """The words of the text: the plain body, or the .txt a picture message carries."""
    parts = []
    for part in (msg.walk() if msg.is_multipart() else [msg]):
        if part.get_content_type() != 'text/plain':
            continue
        raw = part.get_payload(decode=True) or b''
        parts.append(raw.decode(part.get_content_charset() or 'utf-8', 'replace'))
    words = ' '.join(p.strip() for p in parts if p.strip())
    words = re.sub(r'\s+', ' ', words).strip()
    # Verizon sometimes adds a line of its own at the end
    words = re.sub(r'\s*(This message was sent using.*|Sent from my .*)$', '', words, flags=re.I)
    return words


def split_secret(words, secret):
    """('rest of the text') when it starts with the secret word, else None. Case does not matter (the phone may
    capitalise it)."""
    first, _, rest = words.partition(' ')
    if hmac.compare_digest(first.strip().lower().encode(), secret.strip().lower().encode()):
        return rest.strip()
    return None


def pieces(answer, size=150, most=6):
    answer = re.sub(r'\s+', ' ', answer or '').strip() or '(no answer)'
    out = []
    while answer and len(out) < most:
        if len(answer) <= size:
            out.append(answer)
            answer = ''
            break
        cut = answer.rfind(' ', 0, size)
        cut = cut if cut > size // 2 else size
        out.append(answer[:cut].rstrip())
        answer = answer[cut:].lstrip()
    if answer:
        out[-1] = out[-1][:size - 3].rstrip() + '...'
    if len(out) > 1:
        out = ['(%d/%d) %s' % (i + 1, len(out), p) for i, p in enumerate(out)]
    return out


# ---- doing it -------------------------------------------------------------------------------------------------------

def claude_command(cfg, prompt):
    cmd = [cfg.get('claude') or 'claude', '-p', prompt, '--output-format', 'text', '--strict-mcp-config']
    if cfg.get('allow_actions'):
        cmd += ['--permission-mode', 'acceptEdits', '--allowedTools', 'Bash']
    else:
        cmd += ['--tools', SAFE_TOOLS]
    return cmd


def ask_claude(cfg, prompt):
    note = ('This request came by text message to a Raspberry Pi. Answer in plain words, under 600 characters, '
            'no markdown. ')
    if not cfg.get('allow_actions'):
        note += 'You cannot run commands, change files or move the microscope motors here; say so if asked. '
    workdir = cfg['workdir'] if os.path.isdir(cfg['workdir']) else HOME
    try:
        r = subprocess.run(claude_command(cfg, note + '\n\n' + prompt), cwd=workdir, capture_output=True, text=True,
                           timeout=cfg['claude_seconds'], stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        return 'Claude took longer than %d s and was stopped.' % cfg['claude_seconds']
    except FileNotFoundError:
        return 'Claude is not installed where expected on the Pi (%s).' % cfg.get('claude')
    if r.returncode != 0:
        log('claude failed: ' + (r.stderr or r.stdout).strip()[:300])
        return 'Claude did not answer (is it signed in on the Pi?).'
    return r.stdout.strip()


def send_texts(cfg, texts):
    to = cfg['phone'] + '@vtext.com'
    with smtplib.SMTP_SSL('smtp.gmail.com', 465, context=ssl.create_default_context()) as s:
        s.login(cfg['gmail'], cfg['app_password'])
        for t in texts:
            m = MIMEText(t, 'plain', 'utf-8')
            m['From'], m['To'] = cfg['gmail'], to
            s.sendmail(cfg['gmail'], [to], m.as_string())
            time.sleep(2)  # helps the pieces arrive in order


def handle(cfg, msg):
    """What to text back for one email, or None to ignore it."""
    if not from_phone(msg, cfg['phone']):
        return None
    if cfg.get('require_pass') and not verizon_passed(msg):
        log('ignored: from your number but Gmail could not confirm it came from Verizon')
        return None
    rest = split_secret(text_of(msg), cfg['secret'])
    if rest is None:
        log('ignored: text from your number without the secret word')
        return None
    if rest.lower() in ('ping', 'ping.'):
        return 'pong'
    if not rest:
        return 'Send your secret word, a space, then what you want Claude to do.'
    log('asking Claude (%d characters)' % len(rest))
    return ask_claude(cfg, rest)


def check_once(cfg):
    imap = imaplib.IMAP4_SSL('imap.gmail.com')
    try:
        imap.login(cfg['gmail'], cfg['app_password'])
        imap.select('INBOX')
        _, data = imap.search(None, 'UNSEEN')
        for num in data[0].split():
            _, got = imap.fetch(num, '(BODY.PEEK[])')
            imap.store(num, '+FLAGS', '\\Seen')  # seen first, so a crash never answers the same text twice
            msg = email.message_from_bytes(got[0][1])
            answer = handle(cfg, msg)
            if answer:
                send_texts(cfg, pieces(answer, cfg['piece_chars'], cfg['max_pieces']))
                log('answered with %d text(s)' % len(pieces(answer, cfg['piece_chars'], cfg['max_pieces'])))
    finally:
        try:
            imap.logout()
        except Exception:  # noqa: BLE001
            pass


def main(argv):
    if '--setup' in argv:
        return setup()
    cfg = load_config()
    log('started; checking every %d s; actions %s' % (cfg['poll_seconds'], 'ON' if cfg['allow_actions'] else 'off'))
    while True:
        try:
            check_once(cfg)
        except Exception as e:  # noqa: BLE001  (a dropped connection should not stop the service)
            log('check failed: %s' % e)
        if '--once' in argv:
            return
        time.sleep(cfg['poll_seconds'])


if __name__ == '__main__':
    main(sys.argv[1:])
