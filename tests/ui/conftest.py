"""画面(scripts/daw_static)のコンポーネントテストの土台。書き方は docs/test-spec.md。

サーバーは起動しない。Playwright がブラウザの通信を横取りし、このファイルの FakeServer が答える。
そのため work/ には一切触れず、Sonic Pi も動かない(音は鳴らない)。
"""

from __future__ import annotations

import copy
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import daw_codegen as codegen
import pytest
from playwright.sync_api import Error, sync_playwright

STATIC = Path(__file__).resolve().parents[2] / "scripts" / "daw_static"
ORIGIN = "http://daw.test"

STEMS = [
    {"id": "kick", "name": "キック", "kind": "drum", "voice": {"name": "bd_haus", "amp": 1, "pan": 0}, "description": "低い打音", "source": "ai"},
    {"id": "lead", "name": "リード", "kind": "melody", "voice": {"name": "prophet", "amp": 0.5, "pan": 0, "cutoff": 100, "env": "stab"}, "description": "主旋律", "source": "ai"},
    {"id": "mine", "name": "手作りベル", "kind": "melody", "voice": {"name": "pretty_bell", "amp": 0.5, "pan": 0, "cutoff": 100, "env": "stab"}, "description": "自作", "source": "user"},
]


def drum(tid="kick", hits=(0, 1, 2, 3), name="キック", **extra):
    return {"id": tid, "name": name, "kind": "drum", "voice": {"name": "bd_haus", "amp": 1, "pan": 0},
            "hits": [[b, 100] for b in hits], **extra}


def melody(tid="mel", notes=((0, "c5", 1), (1, "eb5", 1), (2, "g5", 1)), name="メロディ", **extra):
    return {"id": tid, "name": name, "kind": "melody", "voice": {"name": "prophet", "amp": 1, "pan": 0, "cutoff": 100, "env": "stab"},
            "notes": [[*n, 80] if len(n) == 3 else list(n) for n in notes], **extra}


def reverb(tid="verb", targets=("mel",)):
    return {"id": tid, "name": "リバーブ", "kind": "fx", "voice": {"name": "reverb", "mix": 0.4, "params": {"room": 0.6}}, "targets": list(targets)}


def sidechain(tid="sc", steps="X...X...", targets=("mel",)):
    return {"id": tid, "name": "サイドチェイン", "kind": "fx", "voice": {"name": "sidechain", "params": {"depth": 0.8, "release": 0.4}},
            "targets": list(targets), "steps": steps.ljust(64, ".")}


def project(*tracks, name="song", bars=4, **extra):
    return {"name": name, "bpm": 120, "bars": bars, "meter": 4, "key": {"root": "c", "scale": "minor"},
            "prog": [["c", "minor"], ["ab", "major"], ["eb", "major"], ["bb", "major"]][:bars],
            "tracks": list(tracks) or [drum(), melody()], **extra}


class FakeServer:
    """daw_server.py の代わり。受け取った POST を posts に残す。"""

    def __init__(self, projects, stems, presets):
        self.projects = {p["name"]: copy.deepcopy(p) for p in projects}
        self.stems = copy.deepcopy(stems)
        self.presets = copy.deepcopy(presets)
        self.posts: list[tuple[str, dict]] = []

    def handle(self, route):
        u = urlparse(route.request.url)
        path = u.path
        if route.request.method == "POST":
            return self._post(route, path, route.request.post_data_json or {})
        if path in ("/", "/index.html", "/harness.html"):
            f = STATIC / "index.html" if path != "/harness.html" else Path(__file__).with_name("harness.html")
            return route.fulfill(body=f.read_bytes(), content_type="text/html; charset=utf-8")
        if path.startswith("/static/"):
            f = STATIC / path.removeprefix("/static/")
            return route.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or "text/plain")
        data = {
            "/api/catalog": codegen.catalog, "/api/version": lambda: {"version": "v1"},
            "/api/stems": lambda: {"stems": self.stems}, "/api/presets": lambda: {"presets": self.presets},
            "/api/projects": lambda: {"projects": list(self.projects)},
            "/api/project": lambda: codegen.validate(self.projects[parse_qs(u.query)["name"][0]]),
        }.get(path)
        if data is None:
            return route.fulfill(status=404, body="{}", content_type="application/json")
        return route.fulfill(body=json.dumps(data()), content_type="application/json")

    def _post(self, route, path, body):
        self.posts.append((path, body))
        out = {"ok": True}
        if path == "/api/project/rename":
            old, new = body["from"], body["to"]
            if any(n.lower() == new.lower() and n != old for n in self.projects):
                return route.fulfill(status=409, body=json.dumps({"error": f"「{new}」は既にあります"}), content_type="application/json")
            self.projects[new] = {**self.projects.pop(old), "name": new}
        elif path == "/api/project":
            self.projects[body["project"]["name"]] = body["project"]
        elif path == "/api/code":
            out = {"code": codegen.generate(body["project"]), "check": {"code": 0, "output": ""}}
        elif path == "/api/export":
            out = {"ok": True, "path": "work/x.rb", "check": {"code": 0, "output": ""}}
        elif path == "/api/stem":
            out = {"ok": True, "id": body.get("id") or "new_stem"}
            self.stems = [s for s in self.stems if s["id"] != out["id"]] + [{"id": out["id"], "source": "user", "description": "", **body["stem"]}]
        elif path == "/api/stem/delete":
            self.stems = [s for s in self.stems if s["id"] != body["id"]]
        elif path == "/api/preset":
            self.presets.append({"id": "p1", **body["preset"]})
        elif path == "/api/preset/delete":
            self.presets = [s for s in self.presets if s["id"] != body["id"]]
        return route.fulfill(body=json.dumps(out), content_type="application/json")


class Daw:
    """テスト本文を「操作の言葉」で書くための補助。画面の内部の作りは、ここだけが知る。"""

    def __init__(self, page):
        self.page = page
        self.server: FakeServer
        self.dialogs: list[str] = []
        self.answers: list = []   # 次の prompt / confirm への返事(False = キャンセル)
        self.errors: list[str] = []
        page.on("dialog", self._dialog)
        page.on("pageerror", lambda e: self.errors.append(str(e)))

    def _dialog(self, d):
        self.dialogs.append(d.message)
        a = self.answers.pop(0) if self.answers else None
        if a is False or (a is None and d.type == "prompt"):
            d.dismiss()
        elif isinstance(a, str):
            d.accept(a)
        else:
            d.accept()

    # ---- 開く
    def open(self, proj=None, *, projects=(), stems=STEMS, presets=(), only=None, track=None, query=""):
        """曲を開く。only = 単体で確かめるコンポーネント名(None は画面全体)。track = 選ぶトラック。"""
        proj = proj or project()
        self.server = FakeServer([proj, *projects], stems, list(presets))
        self.page.route(f"{ORIGIN}/**", self.server.handle)
        url = f"{ORIGIN}/{query}"
        if only:
            url = f"{ORIGIN}/harness.html?component={only}" + (f"&track={track}" if track else "")
        self.page.goto(url)
        self.page.wait_for_function("() => window.dawReady")
        if track and not only:
            self.select_track(track)
        self.page.wait_for_timeout(60)

    def select_track(self, tid):
        self.page.locator(f'.hd[data-tid="{tid}"] .nm').click()
        self.page.wait_for_timeout(60)

    # ---- 状態を読む
    def st(self, name, expr="x"):
        """画面の状態を読む。name は core/app.js の s の項目。"""
        return self.page.evaluate(f"() => {{ const x = window.daw.s.{name}; return {expr}; }}")

    def track(self, tid):
        return self.st("P", f"x.tracks.find(t => t.id === '{tid}')")

    def tids(self):
        return self.st("P", "x.tracks.map(t => t.id)")

    def hits(self, tid="kick"):
        return [h[0] for h in self.track(tid)["hits"]]

    def notes(self, tid="mel"):
        return [n[:3] for n in self.track(tid)["notes"]]

    def selected_hits(self):
        return sorted(c / 4 for c in self.st("dsel", "[...x.cells]"))

    def selected_notes(self):
        return self.st("nsel", "x.size")

    def posts(self, path):
        return [b for p, b in self.server.posts if p == path]

    def saved(self, name="song"):
        """自動保存(0.7 秒後)を待って、サーバーに届いた曲を返す。"""
        self.page.wait_for_timeout(900)
        return self.server.projects[name]

    # ---- 操作
    def use_tool(self, name):
        self.page.keyboard.press("Escape")
        button = self.page.locator("#tsel" if name == "select" else "#tpen")
        if button.count():
            button.click()
        else:   # 道具のボタンがない部品の単体テスト
            self.page.evaluate(f"() => window.daw.setTool('{name}')")

    def press(self, key):
        self.page.keyboard.press(key)
        self.page.wait_for_timeout(30)

    def settle(self):
        """元に戻す単位が分かれるまで待つ(0.5 秒以内の操作は 1 つにまとまる)。"""
        self.page.wait_for_timeout(600)

    def box(self, selector, nth=0):
        el = self.page.locator(selector).nth(nth)
        el.scroll_into_view_if_needed()
        return el.bounding_box()

    def cell(self, tid, cell, dy=0.5):
        """ドラムのレーンの cell 番目(16分)のマスの中央。"""
        b = self.box(f'.lane[data-tid="{tid}"]')
        w = self.page.evaluate("() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw'))")
        return b["x"] + (cell + 0.5) * w, b["y"] + b["height"] * dy

    def cw(self):
        return self.page.evaluate("() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw'))")

    def rcw(self):
        return self.st("RCW")

    def note(self, i, dx=0.3):
        """ピアノロールの i 番目の音の中の点。"""
        b = self.box("#roll .nt", i)
        return b["x"] + b["width"] * dx, b["y"] + b["height"] / 2

    def click(self, xy, *mods, **kw):
        for m in mods:
            self.page.keyboard.down(m)
        self.page.mouse.click(*xy, **kw)
        for m in mods:
            self.page.keyboard.up(m)
        self.page.wait_for_timeout(30)

    def drag(self, a, b, *mods):
        for m in mods:
            self.page.keyboard.down(m)
        self.page.mouse.move(*a)
        self.page.mouse.down()
        self.page.mouse.move(*b, steps=6)
        self.page.mouse.up()
        for m in mods:
            self.page.keyboard.up(m)
        self.page.wait_for_timeout(30)

    def hover(self, xy):
        self.page.mouse.move(*xy)

    def scroll(self, xy, dx, dy, *mods):
        self.page.mouse.move(*xy)
        for m in mods:
            self.page.keyboard.down(m)
        self.page.mouse.wheel(dx, dy)
        for m in mods:
            self.page.keyboard.up(m)
        self.page.wait_for_timeout(120)


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as p:
        try:
            b = p.chromium.launch(channel="chrome", args=["--mute-audio"])
        except Error as e:
            if os.environ.get("CI"):   # CI では、黙って飛ばさない
                raise
            pytest.skip(f"Google Chrome を起動できない: {str(e).splitlines()[0]}")
        yield b
        b.close()


@pytest.fixture
def daw(browser):
    context = browser.new_context(viewport={"width": 1600, "height": 1000})
    d = Daw(context.new_page())
    d.page.set_default_timeout(5000)
    yield d
    context.close()
    assert not d.errors, f"画面でエラーが出た: {d.errors}"
