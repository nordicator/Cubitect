#!/usr/bin/env python3
"""Fill missing block-state properties in Sponge schematics for the web viewer."""

from __future__ import annotations

import gzip
import json
import sys
import zipfile
from pathlib import Path

import nbtlib
from nbtlib.tag import String


def load_blockstate_defaults(jar_path: Path) -> dict[str, str | None]:
    defaults: dict[str, str | None] = {}
    with zipfile.ZipFile(jar_path) as jar:
        for name in jar.namelist():
            if not name.startswith("assets/minecraft/blockstates/") or not name.endswith(".json"):
                continue
            block_id = name.split("/")[-1][:-5]
            data = json.loads(jar.read(name))
            variants = data.get("variants")
            if not variants or "" in variants:
                defaults[block_id] = None
                continue
            keys = list(variants.keys())
            preferred = next(
                (key for key in keys if "shape=straight" in key and "half=bottom" in key),
                keys[0],
            )
            defaults[block_id] = preferred
    return defaults


def normalize_palette_key(block_key: str, defaults: dict[str, str | None]) -> str:
    if "[" in block_key:
        return block_key

    block_id = block_key.split(":", 1)[-1]
    default_state = defaults.get(block_id)
    if not default_state:
        return block_key

    return f"{block_key}[{default_state}]"


def normalize_schem(schem_path: Path, jar_path: Path) -> int:
    defaults = load_blockstate_defaults(jar_path)
    raw = gzip.decompress(schem_path.read_bytes())
    temp_nbt = schem_path.with_suffix(".nbt")
    temp_nbt.write_bytes(raw)

    try:
        nbt = nbtlib.load(temp_nbt)
        root = nbt["Schematic"] if "Schematic" in nbt else nbt
        palette = root["Palette"]
        replacements = 0

        for old_key in list(palette.keys()):
            old_name = str(old_key)
            new_name = normalize_palette_key(old_name, defaults)
            if new_name == old_name:
                continue

            new_key = String(new_name)
            if new_key not in palette:
                palette[new_key] = palette[old_key]
            del palette[old_key]
            replacements += 1

        if replacements:
            nbt.save(temp_nbt)
            schem_path.write_bytes(gzip.compress(temp_nbt.read_bytes()))

        return replacements
    finally:
        temp_nbt.unlink(missing_ok=True)


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: normalize_schem.py <path/to/file.schem> <path/to/client.jar>", file=sys.stderr)
        return 1

    schem_path = Path(sys.argv[1])
    jar_path = Path(sys.argv[2])
    if not schem_path.is_file():
        print(f"Schematic not found: {schem_path}", file=sys.stderr)
        return 1
    if not jar_path.is_file():
        print(f"Client jar not found: {jar_path}", file=sys.stderr)
        return 1

    count = normalize_schem(schem_path, jar_path)
    print(f"Normalized {count} palette entries")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
