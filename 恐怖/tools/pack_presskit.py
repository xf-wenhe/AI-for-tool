"""Build an offline local Steam art handoff. This does not upload anything."""
import argparse
from pathlib import Path
import hashlib
import json
import math
import re
import stat
import struct
from zipfile import ZipFile, ZIP_DEFLATED, ZIP_STORED
from uuid import uuid4

PROJECT = Path(__file__).resolve().parent.parent
CARDS = {
    "store_main.png": (1232, 706),
    "store_header.png": (920, 430),
    "store_small.png": (462, 174),
    "store_vertical.png": (748, 896),
    "library_capsule.png": (600, 900),
    "library_header.png": (920, 430),
    "library_hero.png": (3840, 1240),
    "library_logo.png": (1280, 462),
    "shortcut_icon.png": (256, 256),
    "app_icon.jpg": (184, 184),
}
NATIVE_RES = (1920, 1080)


def png_size(raw):
    if raw[:8] != b"\x89PNG\r\n\x1a\n" or raw[12:16] != b"IHDR":
        raise ValueError("not an original PNG file")
    return struct.unpack(">II", raw[16:24])


def jpeg_size(raw):
    if raw[:2] != b"\xff\xd8":
        raise ValueError("not an original JPG file")
    i = 2
    while i + 8 <= len(raw):
        if raw[i] != 0xff:
            break
        marker, size = raw[i + 1], int.from_bytes(raw[i + 2:i + 4], "big")
        if marker in (0xc0, 0xc1, 0xc2):
            height, width = struct.unpack(">HH", raw[i + 5:i + 9])
            return width, height
        if size < 2 or marker == 0xda:
            break
        i += size + 2
    raise ValueError("no supported JPG frame header")


def safe_file(path, limit=56_000_000):
    info = path.lstat()
    if not path.resolve(strict=True).is_relative_to(PROJECT) or path.is_symlink() or not stat.S_ISREG(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400 or not 0 < info.st_size <= limit:
        raise ValueError("unexpected file: " + str(path))
    return path.read_bytes()


def add_trailer(take):
    if not re.fullmatch(r"trailer-take-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{7}", take):
        raise ValueError("use the exact accepted gameplay-take directory basename")
    path = PROJECT / "build" / take
    filename = "StillwaterSignal_Gameplay_SC.mp4"
    raw = safe_file(path / filename, 150_000_000)
    proof = json.loads(safe_file(path / "verification.json"))
    log = safe_file(path / "capture.log").decode("utf-8-sig")
    digest = hashlib.sha256(raw).hexdigest()
    video = proof["tracks"]["vide"]
    sound = proof["tracks"]["soun"]
    audio = proof["audio"]
    if raw[4:8] != b"ftyp" or proof["sha256"].lower() != digest or proof["phase"] != "take":
        raise ValueError("video did not match the genuine gameplay-encode proof")
    if not re.search(r"^STILLWATER_WALK_OK route=guide difficulty=story\r?$", log, flags=re.M) or re.search(r"^(SCRIPT ERROR|ERROR:|WARNING:)", log, flags=re.M):
        raise ValueError("trailer source playthrough was not clean")
    if (video["codec"] != "avc1" or (video["width"], video["height"]) != NATIVE_RES or video["fps"] != 30 or
        video["kbps"] < 5000 or sound["codec"] != "mp4a" or sound["rate"] != 48000 or sound["channels"] != 2 or
        sound["kbps"] < 160 or audio["dBTP"] >= -.5 or int(proof["frames"]) != int(video["samples"]) or
        not 25 <= float(proof["seconds"]) <= 55 or not 20 <= int(proof["gameplay"]) / 30 <= float(proof["seconds"]) or
        not math.isclose(float(proof["seconds"]), int(proof["frames"]) / 30, abs_tol=.06) or
        not math.isclose(float(video["seconds"]), float(sound["seconds"]), abs_tol=.15)):
        raise ValueError("trailer does not meet local playback/format checks")
    for field in ("sourceHash", "mixHash"):
        if not re.fullmatch(r"[0-9a-fA-F]{64}", proof[field]):
            raise ValueError("invalid origin digest: " + field)
    delivery = {
        "file": filename, "sha256": digest.upper(), "width": video["width"], "height": video["height"],
        "fps": video["fps"], "seconds": proof["seconds"], "playable_frames": proof["gameplay"],
        "video": "H.264", "audio": "AAC, 48 kHz stereo", "dBTP": audio["dBTP"],
        "sourceProofSHA256": proof["sourceHash"].upper(), "audioMixSHA256": proof["mixHash"].upper(),
        "press_note_zh-CN": "实际游戏视角与正常操作取景；声音是本游戏原始素材的重剪，不是设备录音。含短暂明暗变化与突发音效。末尾为游戏字标。禁止将此候选证明误作平台审核。",
    }
    return [("trailer/" + filename, raw),
            ("trailer/gameplay-proof.json", json.dumps(delivery, indent=2, ensure_ascii=False).encode("utf-8"))]

def pack(capture, choices, tag, trailer=None):
    if not re.fullmatch(r"press-capture-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{7}", capture):
        raise ValueError("use the exact validated capture directory basename")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9.-]{2,50}", tag, flags=re.ASCII):
        raise ValueError("invalid tagged handoff name")
    path = PROJECT / "build" / capture
    if path.resolve(strict=True) != path or path.is_symlink() or getattr(path.lstat(), "st_file_attributes", 0) & 0x400:
        raise ValueError("capture escaped project scope")
    proof = safe_file(path / "proof.json")
    log = safe_file(path / "walk-and-capture.log").decode("utf-8-sig")
    if not re.search(r"^STILLWATER_WALK_OK route=(guide|witness) difficulty=story\r?$", log, flags=re.M) or re.search(r"^(SCRIPT ERROR|ERROR:|WARNING:)", log, flags=re.M):
        raise ValueError("full physical capture did not pass")
    entries = json.loads(proof)
    index = {x["file"]: x for x in entries}
    if len(index) != len(entries) or not 5 <= len(choices) <= 9 or len(choices) != len(set(choices)):
        raise ValueError("select 5-9 distinct approved raw frames")
    collection = []
    for name, size in CARDS.items():
        raw = safe_file(PROJECT / "marketing" / "steam" / name)
        fmt = jpeg_size if name.endswith(".jpg") else png_size
        if fmt(raw) != size:
            raise ValueError("art size changed: " + name)
        collection.append(("capsules/" + name, raw))
    chapters = set()
    raw_hashes = set()
    for number, name in enumerate(choices, 1):
        if not re.fullmatch(r"[0-9]{2}-[a-z0-9-]+\.png", name, flags=re.ASCII) or name not in index:
            raise ValueError("frame not on the capture manifest: " + name)
        raw = safe_file(path / "frames" / name)
        digest = hashlib.sha256(raw).hexdigest().upper()
        if png_size(raw) != NATIVE_RES or digest != index[name]["sha256"] or digest in raw_hashes:
            raise ValueError("changed, duplicate or incorrectly sized image: " + name)
        raw_hashes.add(digest)
        chapters.add(index[name]["chapter"])
        collection.append(("screenshots/%02d-%s" % (number, name), raw))
    if chapters != set(range(5)):
        raise ValueError("at least one unmodified real screenshot per main chapter")
    for source, target in [
        ("marketing/SCREENSHOT_CHECKLIST.md", "SCREENSHOT_CHECKLIST.md"),
        ("marketing/README.md", "ART_README.md"),
        ("STORE_DRAFT.zh-CN.md", "STORE_DRAFT.zh-CN.md"),
        ("STEAM_HANDOFF.zh-CN.md", "STEAM_HANDOFF.zh-CN.md"),
        ("RELEASE_CHECKLIST.md", "RELEASE_CHECKLIST.md"),
        ("licenses/Noto-CJK-OFL.txt", "licenses/Noto-CJK-OFL.txt"),
        ("licenses/Noto-CJK-NOTICE.txt", "licenses/Noto-CJK-NOTICE.txt"),
    ]:
        collection.append((target, safe_file(PROJECT / source)))
    if trailer:
        collection.extend(add_trailer(trailer))
    manifest = {"game": "Stillwater Signal", "state": "local-only, not uploaded", "capture": capture,
                "capture_proof_sha256": hashlib.sha256(proof).hexdigest().upper(),
                "files": [{"name": name, "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest().upper()}
                          for name, body in collection]}
    encoded = json.dumps(manifest, ensure_ascii=False, indent=2).encode("utf-8")
    folder = PROJECT / "build" / "presskits"
    if folder.is_symlink() or not folder.resolve().is_relative_to(PROJECT):
        raise ValueError("unexpected local kit destination")
    folder.mkdir(exist_ok=True)
    destination = folder / ("StillwaterSignal-Steam-local-" + tag + ".zip")
    partial = folder / (".kit-" + uuid4().hex + ".zip")
    if destination.exists():
        raise FileExistsError(destination)
    try:
        with ZipFile(partial, "x", ZIP_DEFLATED, compresslevel=4) as z:
            for name, body in collection:
                z.writestr(name, body, compress_type=ZIP_STORED if name.endswith(".mp4") else ZIP_DEFLATED)
            z.writestr("press-manifest.json", encoded)
        with ZipFile(partial) as z:
            if z.testzip() is not None or set(z.namelist()) != {name for name, _ in collection} | {"press-manifest.json"} or len(z.namelist()) != len(collection)+1:
                raise ValueError("local kit integrity or entry list error")
            for entry in manifest["files"]:
                if hashlib.sha256(z.read(entry["name"])).hexdigest().upper() != entry["sha256"]:
                    raise ValueError("kit manifest mismatch: " + entry["name"])
        partial.rename(destination)
    finally:
        if partial.is_file():
            partial.unlink()
    print(f"PRESS_KIT={destination}\nCAPSULES={len(CARDS)} RAW_SCREENSHOTS={len(choices)} SHA256={hashlib.sha256(destination.read_bytes()).hexdigest().upper()}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", required=True)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--trailer", help="an accepted local trailer take basename")
    parser.add_argument("frames", nargs="+")
    args = parser.parse_args()
    pack(args.capture, args.frames, args.tag, args.trailer)
