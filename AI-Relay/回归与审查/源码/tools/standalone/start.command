#!/bin/sh
set -eu
here=$(CDPATH='' cd -P "$(dirname "$0")" && pwd)
python=python3
if [ -x "$here/.venv/bin/python" ]; then
    python="$here/.venv/bin/python"
fi
exec "$python" -B -E -X utf8 "$here/app/studio.py" "$@"
