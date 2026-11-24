#!/usr/bin/env python3
"""Compare deployed runtime with a local Foundry artifact using eth_getCode."""

import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--rpc-url", required=True)
parser.add_argument("artifact", type=Path)
parser.add_argument("address")
args = parser.parse_args()

compiled = json.loads(args.artifact.read_text(encoding="utf-8"))["deployedBytecode"]
if compiled["linkReferences"]:
    raise SystemExit("This verification requires an artifact without runtime link references.")

query = json.dumps({
    "jsonrpc": "2.0",
    "method": "eth_getCode",
    "params": [args.address, "latest"],
    "id": 1,
}).encode()
request = Request(args.rpc_url, query, headers={"Content-Type": "application/json"})
with urlopen(request, timeout=20) as response:
    reply = json.load(response)
if "error" in reply:
    raise SystemExit(f"RPC request failed: {reply['error']['message']}")

expected = bytearray.fromhex(compiled["object"].removeprefix("0x"))
deployed = bytearray.fromhex(reply["result"].removeprefix("0x"))
if not expected or len(expected) != len(deployed):
    raise SystemExit(f"Runtime length differs: compiled {len(expected)}, deployed {len(deployed)}")

for references in compiled["immutableReferences"].values():
    for reference in references:
        start, length = reference["start"], reference["length"]
        expected[start:start + length] = bytes(length)
        deployed[start:start + length] = bytes(length)

if expected != deployed:
    raise SystemExit("Runtime does not match the local artifact.")

print(f"Verified runtime at {args.address} ({len(deployed)} bytes). Verify immutable values with getters.")
