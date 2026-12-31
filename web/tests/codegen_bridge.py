"""テスト用: scripts/daw_codegen.py を、1 行 1 件の JSON で呼ぶ(tests/daw.ts の FakeServer が使う)。"""

import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import daw_codegen as codegen  # noqa: E402
import noise_eq  # noqa: E402

_tmp = tempfile.TemporaryDirectory(prefix="daw_test_noise_")
noise_eq.DIR = Path(_tmp.name)   # テストは work/ に触れない

CALLS = {"catalog": lambda _: codegen.catalog(), "validate": codegen.validate, "generate": codegen.generate}

for line in sys.stdin:
    req = json.loads(line)
    try:
        out = CALLS[req["fn"]](req.get("arg"))
        print(json.dumps({"ok": out}), flush=True)
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"error": f"{type(e).__name__}: {e}"}), flush=True)
