# Cue terminal peer

A Python text-only sender/receiver derived from this repository's original
`peerjs-text-python.tar.gz`. It uses the same PeerJS Cloud signaling and
string data protocol as the Cue browser pages (PeerJS 1.5.0). No GUI, relay,
media, shell execution or message storage is required. A peer ID is a locator,
not proof of identity.

## Linux
Use Python 3.12 and an isolated environment:

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python python_peer.py
```

The receiver prints an ID. On another terminal, use:
```sh
python python_peer.py --connect EXACT_SESSION_ID
```
Type a line after the connection opens, or `/quit` to stop.
The same command accepts a browser receiver ID (including the dashless IDs).
For a bounded connection test instead of interactive chat:
```sh
python cue_probe.py --connect EXACT_SESSION_ID
```
The probe reports signaling, actual data-channel opening, fixed text sent
and optional acknowledgment separately. It does not persist a session ID
or print network details. A text send is not a verified acknowledgment.
`python cue_probe.py --loopback` uses two disposable peers through PeerJS Cloud.

Android Termux may require native aiortc/FFmpeg/Rust dependencies or a Linux
proot environment because Android wheels are not universally available.
This is not yet verified on an actual Termux installation. On rigler.org the
existing isolated aiortc runtime can be reused with the hash-locked extra
Linux x86-64 Python 3.12 wheels in `rigler-wheels.lock`.

For local tests: `python -m unittest -v test_cue_probe.py`.
The tests cover real local DTLS/SCTP text exchange, serialization and rejected
unexpected offers. They do not prove cross-network connectivity.
