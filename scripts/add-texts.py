#!/usr/bin/env python3
"""Builder only: add new texts to messages/en.json and messages/zh-Hans.json without rewriting the files (LESSONS X-006).

Usage:  python3 scripts/add-texts.py <spec.json>          DRY=1 only checks and shows what it would add.
The spec is a list of  {"before": "projects.progress", "add": {"newKey": ["English", "中文"], "group": {"k": ["English", "中文"]}}}
"before" names a text that is already there (by its key, never by its wording); the new lines go right above it, in both files.
A spec item may instead reword one text that is already there:  {"change": "tasks.owner", "to": ["English", "中文"]}  (found by its key;
only that one line changes, in both files).
Nothing is written unless every place is found in both files and none of the new keys is there already (LESSONS L-017, L-039).
"""
import json, os, sys

FILES = [("messages/en.json", 0), ("messages/zh-Hans.json", 1)]

def find(lines, path):
    """Line number of the key `path` (dots between levels); the files have one key per line, two spaces per level."""
    start, end, at = 0, len(lines), None
    for depth, seg in enumerate(path):
        indent = "  " * (depth + 1)
        at = next((i for i in range(start, end) if lines[i].startswith(f'{indent}"{seg}":')), None)
        if at is None: return None
        if lines[at].rstrip().endswith("{"):
            close = next((i for i in range(at + 1, end) if lines[i].startswith(indent + "}")), None)
            if close is None: return None
            start, end = at + 1, close
        elif depth < len(path) - 1: return None
    return at

def render(add, which, indent, comma_after_last=True):
    """The new lines; every line but the last of a group ends with a comma, and the last one too when a text follows it."""
    out, items = [], list(add.items())
    for i, (key, val) in enumerate(items):
        comma = "," if i < len(items) - 1 or comma_after_last else ""
        if isinstance(val, dict): out += [f"{indent}{json.dumps(key)}: {{"] + render(val, which, indent + "  ", False) + [f"{indent}}}{comma}"]
        else: out.append(f"{indent}{json.dumps(key)}: {json.dumps(val[which], ensure_ascii=False)}{comma}")
    return out

def keys(d, pre=""):
    for k, v in d.items():
        if isinstance(v, dict): yield from keys(v, pre + k + ".")
        else: yield pre + k

def main():
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
    plans, problems = [], []
    for name, which in FILES:
        path = os.path.join(root, name)
        lines = open(path, encoding="utf-8").read().split("\n")
        have = set(keys(json.loads("\n".join(lines))))
        todo, changes = [], []
        for item in spec:
            if "change" in item:
                at = find(lines, item["change"].split("."))
                if at is None or lines[at].rstrip().endswith("{"): problems.append(f"{name}: no single text named {item['change']}"); continue
                head = lines[at][: lines[at].index(":") + 1]
                changes.append((at, f"{head} {json.dumps(item['to'][which], ensure_ascii=False)}{',' if lines[at].rstrip().endswith(',') else ''}"))
                continue
            anchor = item["before"].split(".")
            at = find(lines, anchor)
            if at is None: problems.append(f"{name}: no text named {item['before']}"); continue
            parent = ".".join(anchor[:-1])
            for k in keys(item["add"], parent + "." if parent else ""):
                if k in have or any(h.startswith(k + ".") for h in have): problems.append(f"{name}: {k} is there already")
            todo.append((at, render(item["add"], which, "  " * len(anchor))))
        plans.append((path, name, lines, todo, changes))
    if problems:
        print("STOP, nothing was changed:\n  " + "\n  ".join(problems)); sys.exit(1)
    results = []
    for path, name, lines, todo, changes in plans:
        for at, line in changes: lines[at] = line                              # rewording keeps every line where it is
        for at, block in sorted(todo, key=lambda x: -x[0]): lines[at:at] = block
        text = "\n".join(lines)
        results.append((path, name, text, set(keys(json.loads(text)))))      # it must still be readable before anything is saved
    if results[0][3] != results[1][3]:
        print("STOP, nothing was changed: the two files would not have the same texts:", sorted(results[0][3] ^ results[1][3])[:10]); sys.exit(1)
    for path, name, text, ks in results:
        if not os.environ.get("DRY"): open(path, "w", encoding="utf-8").write(text)
        print(f"{'would save' if os.environ.get('DRY') else 'saved'} {name}: now {len(ks)} texts")

main()
