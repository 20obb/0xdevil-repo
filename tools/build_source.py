#!/usr/bin/env python3
"""Checks and builds the JinSB source. Python 3.8+, nothing else needed.

  build_source.py check                 checks jinsb-source/ and reports every mistake
  build_source.py build -o public       the same, then writes the folder a web server can serve, and verifies it
  build_source.py verify public         checks such a folder the way JinSB reads it
  build_source.py version [X.Y.Z]       prints the version of the tweak; with a value: fails if it is another one

The format is that of jinsb's own tools/make_source.py (the CI compares the output with what that one writes, byte
for byte). The limits are those of jinsb/Sources.m; what JinSB would silently skip or correct is a mistake here.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "jinsb-source")
TWEAK = "com.showmytouches.jinsb"  # the package whose version is the version of this repository
INDEX = ("id", "name", "version", "author", "description", "section", "only", "app")  # what goes into repo.json
MAX_PACKAGE = 2 * 1024 * 1024  # Sources.m: kMaxPackage
MAX_RESIDENT = 0x30000  # Resident.m: LARGEST; a longer script would not stay in SpringBoard
MAX_ICON = 4 * 1024 * 1024


def load(path, errors):
    def unique(pairs):
        keys = [k for k, _ in pairs]
        for k in sorted({k for k in keys if keys.count(k) > 1}):
            errors.append(f'{path}: "{k}" is there twice')
        return dict(pairs)

    try:
        with open(path, encoding="utf-8") as f:
            value = json.load(f, object_pairs_hook=unique)
    except OSError as e:
        errors.append(f"{path}: {e.strerror}")
    except ValueError as e:
        errors.append(f"{path}: not valid JSON: {e}")
    else:
        if isinstance(value, dict):
            return value
        errors.append(f"{path}: an object is needed")
    return {}


def is_text(v):
    return isinstance(v, str) and bool(v.strip())


def is_number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def check_icon(path, errors):
    try:
        with open(path, "rb") as f:
            data = f.read()
    except OSError as e:
        errors.append(f"{path}: {e.strerror}")
        return
    if data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR" or data[-8:-4] != b"IEND":
        errors.append(f"{path}: not a complete PNG")
        return
    width, height = struct.unpack(">II", data[16:24])
    if width != height or width < 120:
        errors.append(f"{path}: {width} x {height}; a square of at least 120 is needed")
    if len(data) > MAX_ICON:
        errors.append(f"{path}: larger than JinSB loads")


def check_prefs(prefs, where, errors):
    if not isinstance(prefs, list):
        errors.append(f'{where}: "prefs" has to be a list')
        return
    keys = set()
    for n, r in enumerate(prefs, 1):
        if not isinstance(r, dict):
            errors.append(f"{where}: setting {n} is not an object")
            continue
        kind, key, default = r.get("kind"), r.get("key"), r.get("default")
        at = f"{where}: setting {n} ({key or kind})"
        if kind not in ("switch", "slider", "text", "choice", "note"):
            errors.append(f'{at}: "kind" is switch, slider, text, choice or note')
            continue
        if not is_text(r.get("title")):
            errors.append(f'{at}: no "title"')
        if kind == "note":
            continue
        if not is_text(key):
            errors.append(f'{at}: no "key"')
        elif key in keys:
            errors.append(f"{at}: the key is used twice")
        keys.add(key)
        if kind == "switch" and not isinstance(default, bool):
            errors.append(f'{at}: "default" has to be true or false')
        if kind == "text" and not isinstance(default, str):
            errors.append(f'{at}: "default" has to be a text')
        if kind == "slider":
            low, high, step = r.get("min"), r.get("max"), r.get("step")
            if not all(map(is_number, (low, high, step, default))):
                errors.append(f'{at}: "min", "max", "step" and "default" have to be numbers')
            elif not (low < high and 0 < step <= high - low and low <= default <= high):
                errors.append(f"{at}: min < max, 0 < step and min <= default <= max have to hold")
            elif abs(round(default / step) * step - default) > 1e-9:
                errors.append(f"{at}: the slider cannot reach its default with this step")
        if kind == "choice":
            options = r.get("options")
            if not isinstance(options, list) or not options or not all(map(is_text, options)):
                errors.append(f'{at}: "options" has to be a list of texts')
            elif len(set(options)) != len(options) or default not in options:
                errors.append(f'{at}: the options have to differ, and "default" has to be one of them')


def check_package(p, where, errors):
    """What the package file and its source folder have in common."""
    for k in ("id", "name", "version", "author", "description"):
        if not is_text(p.get(k)):
            errors.append(f'{where}: no "{k}"')
    if is_text(p.get("id")) and not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,99}", p["id"]):
        errors.append(f'{where}: "id" may hold letters, digits, ".", "-", "_"')
    if is_text(p.get("version")) and not re.fullmatch(r"\d+\.\d+\.\d+", p["version"]):
        errors.append(f'{where}: "version" has to look like 1.0.0')
    if p.get("only") not in (None, "duo", "bar"):
        errors.append(f'{where}: "only" is "duo" or "bar"')
    check_prefs(p.get("prefs", []), where, errors)


def read_source(folder):
    """-> (source.json, [(package.json, script, icon path)], errors)"""
    errors, packages = [], []
    source = load(os.path.join(folder, "source.json"), errors)
    for k in ("name", "description"):
        if not is_text(source.get(k)):
            errors.append(f'source.json: no "{k}"')
    if source.get("icon") != "icon.png":
        errors.append('source.json: "icon" has to be "icon.png"')
    check_icon(os.path.join(folder, "icon.png"), errors)
    tweaks = os.path.join(folder, "tweaks")
    names = sorted(os.listdir(tweaks)) if os.path.isdir(tweaks) else []
    for name in names:
        at = os.path.join(tweaks, name)
        if not os.path.isdir(at):
            continue
        p = load(os.path.join(at, "package.json"), errors)
        check_package(p, f"{name}/package.json", errors)
        for k in sorted(set(p) - set(INDEX) - {"prefs"}):
            errors.append(f'{name}/package.json: JinSB does not know "{k}"')
        if any(q.get("id") == p.get("id") for q, _, _ in packages):
            errors.append(f"{name}: the id {p.get('id')} is used twice")
        script = ""
        try:
            with open(os.path.join(at, "tweak.js"), encoding="utf-8", newline="") as f:
                script = f.read().replace("\r\n", "\n")
        except (OSError, UnicodeDecodeError) as e:
            errors.append(f"{name}/tweak.js: {e}")
        else:
            if not script.strip():
                errors.append(f"{name}/tweak.js: empty")
            if len(script.encode("utf-8")) > MAX_RESIDENT:
                errors.append(f"{name}/tweak.js: too long to stay in SpringBoard")
            known = {r.get("key") for r in p.get("prefs", []) if isinstance(r, dict)} if isinstance(p.get("prefs", []), list) else set()
            used = set(re.findall(r'\b(?:pref|setPref|number|flag)\(\s*"([^"]+)"', script))
            for k in sorted(used - known):
                errors.append(f'{name}/tweak.js: asks for the setting "{k}", which package.json does not have')
            for k in sorted(known - used - {None}):
                errors.append(f'{name}/package.json: nothing in tweak.js asks for the setting "{k}"')
        icon = os.path.join(at, "icon.png")
        check_icon(icon, errors)
        packages.append((p, script, icon))
    if not packages:
        errors.append(f"no tweak in {tweaks}")
    return source, packages, errors


def dump(value):
    return json.dumps(value, ensure_ascii=False, indent=1).encode("utf-8")


def write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)


def build(folder, out):
    source, packages, errors = read_source(folder)
    if errors:
        return errors
    if os.path.isdir(out) and os.listdir(out) and not os.path.isfile(os.path.join(out, "repo.json")):
        return [f"{out}: there is something else in this folder"]
    for old in ("packages", "icons"):  # what an earlier build wrote
        shutil.rmtree(os.path.join(out, old), ignore_errors=True)
    repo = {"name": source["name"], "description": source["description"], "packages": [], "icon": "icon.png"}
    os.makedirs(out, exist_ok=True)
    shutil.copyfile(os.path.join(folder, "icon.png"), os.path.join(out, "icon.png"))
    for p, script, icon in packages:
        entry = {k: p[k] for k in INDEX if k in p}
        data = dump({**entry, "prefs": p.get("prefs", []), "script": script})
        entry["file"] = f"packages/{p['id']}-{p['version']}.json"
        entry["sha256"] = hashlib.sha256(data).hexdigest()
        entry["icon"] = f"icons/{p['id']}.png"
        write(os.path.join(out, entry["file"]), data)
        os.makedirs(os.path.join(out, "icons"), exist_ok=True)
        shutil.copyfile(icon, os.path.join(out, entry["icon"]))
        repo["packages"].append(entry)
    write(os.path.join(out, "repo.json"), dump(repo))
    return verify(out)


def verify(out):
    """Reads a built folder as Sources.m does: repo.json, then each package it lists."""
    errors = []
    repo = load(os.path.join(out, "repo.json"), errors)
    packages = repo.get("packages")
    if not is_text(repo.get("name")):
        errors.append('repo.json: no "name"')
    if not isinstance(packages, list) or not packages:
        return errors + ['repo.json: "packages" has to be a list with something in it']

    def inside(rel, what):
        """A file of the source, by the address JinSB would ask for."""
        if not is_text(rel) or not re.fullmatch(r"[A-Za-z0-9._/-]+", rel) or rel.startswith("/") or ".." in rel.split("/"):
            errors.append(f"repo.json: {what}: {rel!r} is not a file of this source")
            return None
        path = os.path.join(out, *rel.split("/"))
        if os.path.isfile(path):
            return path
        errors.append(f"repo.json: {what}: {rel} is missing")
        return None

    icon = inside(repo.get("icon"), "icon")
    if icon:
        check_icon(icon, errors)
    ids = set()
    for e in packages:
        if not isinstance(e, dict):
            errors.append("repo.json: a package is not an object")
            continue
        name = str(e.get("id"))
        if name in ids:
            errors.append(f"repo.json: {name} is listed twice")
        ids.add(name)
        icon = inside(e.get("icon"), f"{name}: icon")
        if icon:
            check_icon(icon, errors)
        path = inside(e.get("file"), f"{name}: file")
        if not path:
            continue
        with open(path, "rb") as f:
            data = f.read()
        if len(data) > MAX_PACKAGE:
            errors.append(f"{name}: larger than JinSB loads")
        if hashlib.sha256(data).hexdigest() != e.get("sha256"):
            errors.append(f"{name}: the checksum in repo.json is not that of the package")
        p = load(path, errors)
        check_package(p, e["file"], errors)
        if not is_text(p.get("script")):
            errors.append(f"{name}: the package has no script")
        for k in INDEX:
            if p.get(k) != e.get(k):
                errors.append(f'{name}: "{k}" in repo.json is not that of the package')
    return errors


def version(folder):
    _, packages, errors = read_source(folder)
    found = [p.get("version") for p, _, _ in packages if p.get("id") == TWEAK]
    return (found[0] if found else None), errors + ([] if found else [f"no package {TWEAK}"])


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--source", default=SOURCE, help="the source folder (default: jinsb-source)")
    sub = ap.add_subparsers(dest="what", required=True)
    sub.add_parser("check")
    sub.add_parser("build").add_argument("-o", "--out", default="public")
    sub.add_parser("verify").add_argument("folder")
    sub.add_parser("version").add_argument("expected", nargs="?")
    a = ap.parse_args(argv)
    if a.what == "check":
        errors, good = read_source(a.source)[2], f"{a.source}: no mistakes"
    elif a.what == "build":
        errors, good = build(a.source, a.out), f"{a.out}: built and verified"
    elif a.what == "verify":
        errors, good = verify(a.folder), f"{a.folder}: as JinSB needs it"
    else:
        good, errors = version(a.source)
        if not errors and a.expected and a.expected != good:
            errors = [f"package.json says {good}, not {a.expected}"]
    for e in errors:
        print(("::error::" if os.environ.get("GITHUB_ACTIONS") else "error: ") + e, file=sys.stderr)
    if not errors:
        print(good)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
