"""仕様書としての約束ごと(docs/test-spec.md)を守れているかの検査。ブラウザは使わない。"""

import ast
from pathlib import Path

HERE = Path(__file__).parent
COMPONENTS = Path(__file__).resolve().parents[2] / "scripts" / "daw_static" / "components"


def specs():
    for f in sorted(HERE.glob("test_*.py")):
        if f.name == Path(__file__).name:
            continue
        for node in ast.parse(f.read_text(encoding="utf-8")).body:
            if isinstance(node, ast.FunctionDef) and node.name.startswith("test_"):
                yield f.name, node


def test_すべての部品に同じ名前のテストファイルがある():
    """部品を足したら、その仕様書も足す。
    決定: ユーザー(部品ごとにテストファイルを対応させる)
    """
    missing = [c.name for c in COMPONENTS.glob("*.js") if not (HERE / f"test_{c.stem.replace('-', '_')}.py").exists()]
    assert not missing


def test_すべてのテストに意味と決定者のコメントがある():
    """テストは仕様書なので、何のための動きかと、誰が決めたかを必ず書く。
    決定: ユーザー(コメントで意味を明示する)
    """
    missing = [f"{f}::{n.name}" for f, n in specs() if "決定:" not in (ast.get_docstring(n) or "")]
    assert not missing
