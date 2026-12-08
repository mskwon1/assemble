#!/usr/bin/env python3
"""Generate the shared color tokens and Stitch brief from DESIGN.md."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parents[1]


def section(source, start, end):
    if source.count(start) != 1 or source.count(end) != 1:
        raise ValueError(f"Expected one {start} and {end}")
    return source.split(start, 1)[1].split(end, 1)[0].strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    source = (ROOT / "DESIGN.md").read_text(encoding="utf-8")
    brief = section(source, "<!-- stitch:begin -->", "<!-- stitch:end -->")
    theme_source = section(source, "<!-- tokens:theme -->", "<!-- tokens:theme:end -->")
    theme = json.loads(theme_source.removeprefix("```json").removesuffix("```").strip())
    table = section(brief, "<!-- tokens:colors -->", "<!-- tokens:colors:end -->")
    colors = re.findall(r"^\| ([a-z][a-z-]*) \| (#[0-9A-Fa-f]{6}) \| (#[0-9A-Fa-f]{6}) \|", table, re.M)
    if not colors or len({name for name, _, _ in colors}) != len(colors):
        raise ValueError("Color table must have unique named six-digit colors")
    digest = hashlib.sha256((theme_source + brief).encode()).hexdigest()
    css = "/* Generated from DESIGN.md by scripts/sync_design.py; do not edit. */\n"
    css += f"/* Source block SHA-256: {digest} */\n:root {{\n"
    css += "".join(f"  --{name}: {value};\n" for name, value, _ in colors)
    for group, prefix in [("rounded", "radius"), ("spacing", "space"), ("sizes", "size")]:
        css += "".join(f"  --{prefix}-{name}: {value};\n" for name, value in theme[group].items())
    for name, values in theme["typography"].items():
        for field, value in values.items():
            suffix = re.sub(r"(?<!^)(?=[A-Z])", "-", field).lower()
            if field == "fontFamily":
                value = json.dumps(value) + ', system-ui, sans-serif'
            css += f"  --type-{name}-{suffix}: {value};\n"
    css += "}\n"
    css += '\n:root[data-theme="light"] {\n'
    css += "".join(f"  --{name}: {light};\n" for name, _, light in colors)
    css += "}\n"
    palette = {name: dark for name, dark, _ in colors}
    aliases = {
        "background": "background", "on-background": "foreground",
        "surface": "surface", "on-surface": "foreground",
        "on-surface-variant": "muted-foreground", "surface-container-low": "surface-muted",
        "primary": "primary", "on-primary": "primary-foreground",
        "primary-container": "selection", "on-primary-container": "selection-foreground",
        "secondary": "success", "secondary-container": "success-soft", "on-secondary-container": "success",
        "tertiary": "warning", "tertiary-container": "warning-soft", "on-tertiary-container": "warning",
        "error": "destructive", "on-error": "destructive-foreground", "error-container": "destructive-soft", "on-error-container": "destructive",
        "outline": "control-border", "outline-variant": "border"
    }
    frontmatter = {"name": theme["name"], "colors": {key: palette[value] for key, value in aliases.items()}, **{key: theme[key] for key in ["typography", "rounded", "spacing"]}}
    def yaml_lines(value, indent=0):
        lines = []
        for key, item in value.items():
            if isinstance(item, dict):
                lines.append(" " * indent + key + ":")
                lines.extend(yaml_lines(item, indent + 2))
            else:
                lines.append(" " * indent + key + ": " + json.dumps(str(item), ensure_ascii=False))
        return lines
    stitch = "---\n" + "\n".join(yaml_lines(frontmatter)) + "\n---\n\n"
    stitch += f"# Design System: {theme['name']}\n\n"
    stitch += "<!-- Generated from DESIGN.md; do not edit. -->\n\n"
    color_block = "<!-- tokens:colors -->\n" + table + "\n<!-- tokens:colors:end -->"
    stitch += brief.replace("### ", "## ").replace(color_block, table) + "\n"
    outputs = {ROOT / "design/tokens.css": css, ROOT / ".stitch/DESIGN.md": stitch}
    stale = []
    for path, content in outputs.items():
        if args.check:
            if not path.exists() or path.read_text(encoding="utf-8") != content:
                stale.append(str(path.relative_to(ROOT)))
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
    if stale:
        print("Out of date: " + ", ".join(stale), file=sys.stderr)
        return 1
    print(f"{'Checked' if args.check else 'Generated'} {len(outputs)} artifacts; {len(colors)} color tokens.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
