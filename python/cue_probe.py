#!/usr/bin/env python3
"""Bounded text-only Cue connection probe; no media, command or file transfer."""
import argparse
import asyncio
import contextlib
import json
import re
import secrets
import sys
from python_peer import PeerJSClient

ID = re.compile(r"(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\Z", re.I)
PROBE = "Cue diagnostic ping"
ACK = "Cue probe acknowledged"

class ProbeClient(PeerJSClient):
    """Only accept an explicitly expected peer, at most one connection."""
    def __init__(self, *args, expected=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.expected = expected
    async def _accept_offer(self, message):
        if self.expected is None or message.get("src") != self.expected or self.connections:
            return
        await super()._accept_offer(message)

async def probe(target=None, loopback=False, timeout=40, public=False):
    own = secrets.token_hex(16)
    target = secrets.token_hex(16) if loopback else target
    sender = ProbeClient(own)
    receiver = ProbeClient(target, expected=own) if loopback else None
    phase = "signaling"
    result = {"schema": "cue-text-probe-v1", "signaling": False, "channelOpen": False,
              "textSent": False, "ackReceived": False, "loopback": loopback}
    errors = []
    ack = asyncio.Event()
    def error(exc):
        errors.append(type(exc).__name__)
    sender.on_error = error
    async def received(conn, message):
        if conn.remote_id == target and message == ACK:
            ack.set()
    sender.on_message = received
    if receiver:
        receiver.on_error = error
        async def reply(conn, message):
            if message == PROBE:
                await conn.send(ACK)
        receiver.on_message = reply
    try:
        async with asyncio.timeout(timeout):
            if receiver:
                await receiver.start()
            await sender.start()
            result["signaling"] = True
            phase = "offer"
            conn = await sender.connect(target)
            phase = "data-channel"
            await conn.wait_open(timeout)
            result["channelOpen"] = True
            await conn.send(PROBE)
            result["textSent"] = True
            phase = "acknowledgment"
            try:
                await asyncio.wait_for(ack.wait(), 8)
                result["ackReceived"] = True
            except TimeoutError:
                pass
    except Exception as exc:
        result["error"] = type(exc).__name__
    finally:
        result["phase"] = phase
        result["errors"] = list(dict.fromkeys(errors))[:4]
        for peer in (sender, receiver):
            if peer:
                with contextlib.suppress(Exception):
                    await asyncio.wait_for(peer.close(), 5)
    print(json.dumps(result, sort_keys=True), flush=True)
    return 0 if (result["ackReceived"] if loopback else result["textSent"]) else 1

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--connect", metavar="SESSION_ID")
    mode.add_argument("--loopback", action="store_true")
    parser.add_argument("--timeout", type=int, default=40, choices=range(15,61), metavar="15–60")
    args = parser.parse_args()
    if args.connect and not ID.fullmatch(args.connect):
        parser.error("expected an exact 32-hex or dashed UUID session ID")
    return asyncio.run(probe(args.connect, args.loopback, args.timeout))
if __name__ == "__main__":
    sys.exit(main())
