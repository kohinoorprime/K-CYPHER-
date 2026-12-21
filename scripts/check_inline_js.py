#!/usr/bin/env python3
"""Syntax-check inline JavaScript blocks in index.html using Node.js."""
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import tempfile

class ScriptCollector(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.blocks = []
        self.current = None

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "script":
            return
        attrs = {key.lower(): value for key, value in attrs}
        script_type = (attrs.get("type") or "").split(";", 1)[0].strip().lower()
        is_javascript = not script_type or script_type in {
            "text/javascript", "application/javascript", "module"
        }
        if "src" not in attrs and is_javascript:
            self.current = []

    def handle_data(self, data):
        if self.current is not None:
            self.current.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "script" and self.current is not None:
            self.blocks.append("".join(self.current))
            self.current = None

html = Path("index.html").read_text(encoding="utf-8")
parser = ScriptCollector()
parser.feed(html)
if not parser.blocks:
    raise SystemExit("No inline JavaScript blocks found.")

for number, source in enumerate(parser.blocks, start=1):
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8") as temp:
        temp.write(source)
        temp.flush()
        result = subprocess.run(["node", "--check", temp.name], text=True)
        if result.returncode:
            raise SystemExit(f"JavaScript syntax check failed in inline script #{number}.")

print(f"JavaScript syntax check passed for {len(parser.blocks)} inline script block(s).")
