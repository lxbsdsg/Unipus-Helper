#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")"

if [ ! -x ".venv/bin/python" ]; then
  echo "Creating virtual environment..."
  python3 -m venv .venv
fi

echo "Checking dependencies..."
.venv/bin/python -m pip install -q -r requirements.txt || {
  echo "Default PyPI unreachable; retrying with Tsinghua mirror..."
  .venv/bin/python -m pip install -q -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
}

exec .venv/bin/python -m unipus_web "$@"
