# Text the Pi, get Claude's answer by text

You text a Gmail address kept just for the Pi. Verizon passes the text to Gmail as an email from your number. The Pi
checks that inbox every 30 seconds, keeps only mail from your number that starts with your secret word, asks Claude, and
texts the answer back. Gmail and Verizon's text-to-email are free; Claude uses whatever account is signed in on the Pi.

## Before you start (on the phone)

1. Make a new Gmail just for this.
2. Turn on 2-Step Verification for it: myaccount.google.com/security.
3. Make an app password: myaccount.google.com/apppasswords, name it "pi", copy the 16 letters.
4. Pick a secret word. Every text must start with it.

## On the Pi (Terminal)

```
cd ~/microscope
curl -fsSLO https://raw.githubusercontent.com/tbirdpower3000/geo-vr/main/pi/sms_claude.py
curl -fsSLO https://raw.githubusercontent.com/tbirdpower3000/geo-vr/main/pi/geo-sms.service
python3 sms_claude.py --setup
sed "s/YOURNAME/$USER/g" geo-sms.service | sudo tee /etc/systemd/system/geo-sms.service >/dev/null
sudo systemctl enable --now geo-sms
```

`--setup` asks for your number, the Gmail, the app password and the secret word, and keeps them only in
`~/.geo-pi/sms.json` (readable only by you). They are never put in GEO-VR.

## Try it

Text the Gmail address: `yourword ping`. The answer should be `pong`, usually within a minute.
Then try `yourword what time is it on the Pi?`

If nothing comes back: `tail ~/.geo-pi/sms.log` on the Pi says what happened.
- "without the secret word": start the text with the word and a space.
- "could not confirm it came from Verizon": Gmail's own sender check did not pass for Verizon's mail. You can turn that
  check off with `"require_pass": false` in `~/.geo-pi/sms.json`, then `sudo systemctl restart geo-sms`; the secret
  word is then the only guard.
- Nothing at all in the log: the text did not reach Gmail. Verizon can delay or drop text-to-email; check the Gmail
  inbox on the phone.

## What Claude may do

By default Claude may only read files and search the web. It cannot run commands, change files or move the
microscope motors. To allow that, set `"allow_actions": true` in `~/.geo-pi/sms.json` and restart the service. Anyone who
has both your phone and your secret word could then run commands on the Pi.

Long answers are cut into at most 6 texts. Stop it with `sudo systemctl stop geo-sms`.
