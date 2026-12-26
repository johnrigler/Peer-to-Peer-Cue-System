import asyncio
import unittest
from unittest.mock import patch
from aiortc import RTCConfiguration
from python_peer import PeerJSClient, _serialize_text, _deserialize_text
from cue_probe import ProbeClient, ID, PROBE, ACK

class Direct(ProbeClient):
    async def _send_signal(self, message):
        wire = dict(message, src=self.peer_id)
        await self.other._handle_signal(wire)

class CueTest(unittest.IsolatedAsyncioTestCase):
    async def test_text(self):
        mock = patch("aioice.ice.get_host_addresses", return_value=["127.0.0.1"])
        mock.start(); self.addCleanup(mock.stop)
        a = Direct("a", ice_configuration=RTCConfiguration(iceServers=[]))
        b = Direct("b", expected="a", ice_configuration=RTCConfiguration(iceServers=[]))
        a.other=b; b.other=a
        got=asyncio.Event()
        async def receive(conn,text):
            if text==PROBE: await conn.send(ACK)
        b.on_message=receive
        async def reply(conn,text):
            if text==ACK: got.set()
        a.on_message=reply
        try:
            c=await a.connect("b")
            await c.wait_open(10)
            await c.send(PROBE)
            await asyncio.wait_for(got.wait(),10)
        finally:
            await a.close(); await b.close()
    async def test_unexpected_inbound_ignored(self):
        p=ProbeClient("a", expected="b")
        try:
            await p._accept_offer({"src":"other","payload":{}})
            self.assertEqual(p.connections,{})
        finally:
            await p.close()
    def test_ids_and_strings(self):
        self.assertTrue(ID.fullmatch("ab"*16))
        self.assertTrue(ID.fullmatch("12345678-1234-1234-1234-123456789abc"))
        self.assertFalse(ID.fullmatch("https://0.peerjs.com"))
        for codec in ("raw","json","binary","binary-utf8"):
            self.assertEqual(_deserialize_text(_serialize_text("Mogwai 你好",codec),codec),"Mogwai 你好")

if __name__=="__main__":
    unittest.main()
