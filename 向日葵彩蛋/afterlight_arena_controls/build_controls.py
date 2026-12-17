# Copyright (c) 2026 Oray Inc. All rights reserved.
#
# No Part of this file may be reproduced, stored
# in a retrieval system, or transmitted, in any form, or by any means,
# electronic, mechanical, photocopying, recording, or otherwise,
# without the prior consent of Oray Inc.
#
# @author: xiafeng
# @date: 2026-12-17
# @fileName: build_controls.py
# @description: 只读使用已经验证的 S3 严格包，生成独立会话改键模块。
"""Build the S4 module from the immutable, reviewed S3 strict archive."""
from __future__ import annotations

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parents[4]
PARENT = PROJECT / "build" / "afterlight-arena-arcade-1217" / "潮灯道场-末班潮灯-S3-home-90bff51c.zip"
S3_SHA = "c995717fe9e7fcb41bf6f4f1ab287475f7d602bec7d83fa3b812a3356c0c9ff8"
sys.path[:0] = [str(ROOT), str(ROOT.parents[2])]
from source import bindings, probe, screen


def _frozen():
    data = PARENT.read_bytes()
    if sha256(data).hexdigest() != S3_SHA:
        raise ValueError("The pinned S3 strict package has changed.")
    with ZipFile(BytesIO(data)) as archive:
        names = set(archive.namelist())
        if len(names) != 11 or "module-manifest.json" not in names:
            raise ValueError("Expected only S3 runtime and manifest in the reviewed archive.")
        layout = json.loads(archive.read("layout.json"))
        declared = set(layout["images"].values())
        if len(declared) != 8 or names != {"layout.json", "main.json", "module-manifest.json", *declared}:
            raise ValueError("The pinned runtime contains unexpected resources")
        images = {name: archive.read(name) for name in sorted(declared)}
        return layout, json.loads(archive.read("main.json")), images


def _json(content):
    return (json.dumps(content, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n").encode("utf-8")


def assemble():
    layout, script, images = _frozen()
    bindings.apply(script)
    probe.apply(script)
    screen.apply(layout, script)
    layout["id"] = "afterlight-arena-controls"
    return {"layout.json": _json(layout), "main.json": _json(script), **images}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="publish into the independent S4 directory only")
    args = parser.parse_args()
    if ROOT.name != "afterlight_arena_controls":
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

