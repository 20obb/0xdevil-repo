"""python3 -m unittest discover -s tests/package-validation"""
import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import build_source as b  # noqa: E402

TWEAK = os.path.join("tweaks", "ShowMyTouches")


class Case(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp)
        self.src, self.out = os.path.join(self.tmp, "src"), os.path.join(self.tmp, "out")
        shutil.copytree(b.SOURCE, self.src)

    def edit(self, path, change):
        with open(path, encoding="utf-8") as f:
            value = json.load(f)
        change(value)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(value, f)

    def package(self, change):
        self.edit(os.path.join(self.src, TWEAK, "package.json"), change)

    def finds(self, text, errors):
        self.assertTrue(any(text in e for e in errors), f"{text!r} not in {errors}")


class Repository(Case):
    def test_no_mistakes(self):
        self.assertEqual(b.read_source(b.SOURCE)[2], [])

    def test_build(self):
        self.assertEqual(b.build(self.src, self.out), [])
        with open(os.path.join(self.out, "repo.json"), encoding="utf-8") as f:
            entry = json.load(f)["packages"][0]
        version = b.version(self.src)[0]
        self.assertEqual(entry["id"], "com.showmytouches.jinsb")
        self.assertEqual(entry["file"], f"packages/com.showmytouches.jinsb-{version}.json")
        self.assertEqual(entry["icon"], "icons/com.showmytouches.jinsb.png")
        with open(os.path.join(self.out, entry["file"]), encoding="utf-8") as f:
            package = json.load(f)
        with open(os.path.join(self.src, TWEAK, "tweak.js"), encoding="utf-8") as f:
            self.assertEqual(package["script"], f.read())

    def test_build_again_leaves_no_old_package(self):
        self.assertEqual(b.build(self.src, self.out), [])
        self.package(lambda p: p.update(version="9.0.0"))
        self.assertEqual(b.build(self.src, self.out), [])
        self.assertEqual(os.listdir(os.path.join(self.out, "packages")), ["com.showmytouches.jinsb-9.0.0.json"])

    def test_build_does_not_touch_another_folder(self):
        other = os.path.join(self.tmp, "other", "packages")
        os.makedirs(other)
        self.finds("something else", b.build(self.src, os.path.dirname(other)))
        self.assertTrue(os.path.isdir(other))

    def test_settings_asked_for(self):
        keys = [r["key"] for r in b.read_source(b.SOURCE)[1][0][0]["prefs"] if "key" in r]
        self.assertEqual(keys, ["enabled", "touchSize", "touchOpacity", "touchColor", "borderWidth", "borderColor", "fadeAnimation", "fadeDuration"])

    def test_version_command(self):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(b.main(["version", b.version(b.SOURCE)[0]]), 0)
            self.assertEqual(b.main(["version", "0.0.1"]), 1)


class Mistakes(Case):
    def errors(self):
        return b.read_source(self.src)[2]

    def test_package_json(self):
        slider = lambda **k: lambda p: p["prefs"][1].update(k)  # noqa: E731
        for change, text in [
            (lambda p: p.pop("id"), 'no "id"'),
            (lambda p: p.update(id="com.show my"), '"id" may hold'),
            (lambda p: p.update(version="1.0"), "1.0.0"),
            (lambda p: p.update(version=1), 'no "version"'),
            (lambda p: p.update(depends=[]), "does not know"),
            (lambda p: p.update(only="ipad"), '"only"'),
            (lambda p: p["prefs"][0].update(kind="color"), '"kind"'),
            (lambda p: p["prefs"][0].update(default="yes"), "true or false"),
            (slider(default=500), "min <= default"),
            (slider(default=40.5), "cannot reach"),
            (slider(min="0"), "numbers"),
            (lambda p: p["prefs"][3].update(default="Mauve"), "one of them"),
            (lambda p: p["prefs"][3].update(key="enabled"), "used twice"),
            (lambda p: p["prefs"].append({"key": "x", "title": "x", "kind": "text", "default": ""}), "nothing in tweak.js"),
            (lambda p: p["prefs"].pop(1), "which package.json does not have"),
            (lambda p: p.update(prefs={}), "has to be a list"),
        ]:
            with self.subTest(text):
                shutil.copy(os.path.join(b.SOURCE, TWEAK, "package.json"), os.path.join(self.src, TWEAK))
                self.package(change)
                self.finds(text, self.errors())

    def test_files(self):
        for name, data, text in [
            (os.path.join(TWEAK, "tweak.js"), None, "tweak.js"),
            (os.path.join(TWEAK, "tweak.js"), b" \n", "empty"),
            (os.path.join(TWEAK, "icon.png"), None, "icon.png"),
            (os.path.join(TWEAK, "icon.png"), b"GIF89a", "not a complete PNG"),
            (os.path.join(TWEAK, "package.json"), b'{"id": "a",}', "not valid JSON"),
            (os.path.join(TWEAK, "package.json"), b'{"id": "a", "id": "b"}', "is there twice"),
            ("source.json", None, "source.json"),
            ("icon.png", None, "icon.png"),
        ]:
            with self.subTest(name=name, text=text):
                path = os.path.join(self.src, name)
                os.remove(path)
                if data is not None:
                    with open(path, "wb") as f:
                        f.write(data)
                self.finds(text, self.errors())
                self.assertTrue(b.build(self.src, self.out))
                self.assertFalse(os.path.exists(self.out))
                shutil.copy(os.path.join(b.SOURCE, name), path)


class Published(Case):
    def setUp(self):
        super().setUp()
        self.assertEqual(b.build(self.src, self.out), [])
        self.repo = os.path.join(self.out, "repo.json")

    def test_mistakes(self):
        def entry(**k):
            return lambda r: r["packages"][0].update(k)

        with open(self.repo, "rb") as f:
            good = f.read()
        for change, text in [
            (entry(sha256="0" * 64), "checksum"),
            (entry(file="packages/none.json"), "is missing"),
            (entry(file="../../x.json"), "not a file of this source"),
            (entry(file="https://example.com/x.json"), "not a file of this source"),
            (entry(icon="icons/none.png"), "is missing"),
            (entry(version="9.9.9"), '"version" in repo.json'),
            (lambda r: r["packages"].append(r["packages"][0]), "listed twice"),
            (lambda r: r.update(packages=[]), "something in it"),
        ]:
            with self.subTest(text):
                with open(self.repo, "wb") as f:
                    f.write(good)
                self.edit(self.repo, change)
                self.finds(text, b.verify(self.out))

    def test_changed_package(self):
        folder = os.path.join(self.out, "packages")
        with open(os.path.join(folder, os.listdir(folder)[0]), "ab") as f:
            f.write(b"\n")
        self.finds("checksum", b.verify(self.out))


if __name__ == "__main__":
    unittest.main()
