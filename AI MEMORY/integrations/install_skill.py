"""Optional no-overwrite Skill installation, dry-run unless --install is explicit."""
import argparse
from pathlib import Path
import shutil


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("skill_directory", type=Path, help="Parent directory chosen by user")
    p.add_argument("--install", action="store_true", help="Confirm actual installation")
    a = p.parse_args(argv)
    src = Path(__file__).resolve().parent / "skill" / "devmemory"
    dest = a.skill_directory.expanduser().resolve() / "devmemory"
    if dest.exists() or dest.is_symlink():
        p.error(f"Destination exists; no files changed: {dest}")
    if not a.install:
        print(f"Dry run: {src} -> {dest}")
        return 0
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(src, dest, dirs_exist_ok=False)
    print(f"Installed: {dest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())