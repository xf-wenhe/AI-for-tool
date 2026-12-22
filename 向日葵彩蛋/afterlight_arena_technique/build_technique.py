# Copyright (c) 2026 Oray Inc. All rights reserved.
#
# No Part of this file may be reproduced, stored
# in a retrieval system, or transmitted, in any form, or by any means,
# electronic, mechanical, photocopying, recording, or otherwise,
# without the prior consent of Oray Inc.
#
# @author: xiafeng
# @date: 2026-12-18
# @fileName: build_technique.py
# @description: 只读校验仓库内的 S3 示例，生成独立会话改键模块。
"""Build the S4 module from the pinned S4 example."""
from __future__ import annotations

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
PARENT = ROOT.parents[4] / "build" / "afterlight-arena-controls-1217" / "潮灯道场-街机控制版-S4-d99328c3.zip"
BASE_SHA = "054cb3a2398811d1fb1764babdb0f2c8bbb14b52778a259503eb0d588812680f"
sys.path[:0] = [str(ROOT), str(ROOT.parents[2])]
from source import motions, screen


def _frozen():
    data = PARENT.read_bytes()
    if sha256(data).hexdigest() != BASE_SHA:
        raise ValueError("The pinned S4 strict ZIP has changed.")
    with ZipFile(BytesIO(data)) as archive:
        layout = json.loads(archive.read("layout.json"))
        script = json.loads(archive.read("main.json"))
        declared = set(layout["images"].values())
        expected = {"layout.json", "main.json", "module-manifest.json", *declared}
        if len(declared) != 8 or set(archive.namelist()) != expected or len(archive.namelist()) != len(expected):
            raise ValueError("Unexpected S4 runtime archive members")
        return layout, script, {name: archive.read(name) for name in sorted(declared)}


def _json(content):
    return (json.dumps(content, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n").encode("utf-8")


def assemble():
    layout, script, images = _frozen()
    motions.apply(script)
    screen.apply(layout)
    layout["id"] = "afterlight-arena-technique"
    return {"layout.json": _json(layout), "main.json": _json(script), **images}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="publish into the independent S5 directory only")
    args = parser.parse_args()
    if ROOT.name != "afterlight_arena_technique":
        parser.error("Refusing an unexpected output directory")
    for name, value in assemble().items():
        target = ROOT / name
        if target.is_symlink() or target.resolve().parent != ROOT:
            parser.error("Refusing redirected output")
        if not target.is_file() or target.read_bytes() != value:
            if not args.write:
                parser.error(f"Content mismatch for {name}; use --write only in the authoring directory.")
            temp = target.with_suffix(target.suffix + ".controls.tmp")
            with temp.open("xb") as file:
                file.write(value)
            temp.replace(target)
        print(f"{sha256(value).hexdigest()}  {len(value):7}  {name}")


if __name__ == "__main__":
    main()

