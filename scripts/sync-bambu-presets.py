#!/usr/bin/env python3
"""Install the repo's named X2D presets into a local Bambu Studio user folder."""
import argparse
import difflib
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / "profiles" / "bambu-x2d"
USERS = Path.home() / "Library/Application Support/BambuStudio/user"
RECEIPT = ".jumpstart-bambu-presets.json"


def json_text(value):
    return json.dumps(value, indent=2, sort_keys=True) + "\n"


def digest(value):
    return hashlib.sha256(json_text(value).encode()).hexdigest()


def replace(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as handle:
        temp = Path(handle.name)
        handle.write(text)
    try:
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def user_folder():
    accounts = [path for path in USERS.iterdir() if path.is_dir() and path.name.isdecimal()]
    if len(accounts) > 1:
        raise ValueError("Multiple Bambu Studio accounts found. Set BAMBU_USER_DIR explicitly.")
    return accounts[0] if accounts else USERS / "default"


def sync(target, apply):
    if not target.is_dir():
        raise ValueError("Bambu Studio user folder does not exist. Open Studio once or set BAMBU_USER_DIR.")
    receipt = target / RECEIPT
    if receipt.is_symlink():
        raise ValueError("The sync receipt must not be a symlink.")
    owned = json.loads(receipt.read_text()) if receipt.exists() else {}
    pending = []
    conflicts = []
    for kind in ("filament", "process"):
        for source in sorted((SOURCE / kind).glob("*.json")):
            relative = f"{kind}/{source.name}"
            dest = target / relative
            desired = json.loads(source.read_text())
            if desired.get("name") != source.stem or desired.get("from") != "User":
                raise ValueError(f"Invalid managed preset: {source.name}")
            if dest.is_symlink() or dest.parent.is_symlink():
                conflicts.append(f"{relative}: symlink")
                continue
            existing = json.loads(dest.read_text()) if dest.exists() else None
            if existing == desired:
                print(f"Unchanged {relative}")
            elif existing is not None and digest(existing) != owned.get(relative):
                conflicts.append(f"{relative}: edited in Studio or not managed by this command")
            else:
                print(f"{'Create' if existing is None else 'Update'} {relative}")
                if existing is not None:
                    print("".join(difflib.unified_diff(
                        json_text(existing).splitlines(keepends=True),
                        json_text(desired).splitlines(keepends=True),
                        "Studio/" + relative, "repo/" + relative)), end="")
            pending.append((relative, dest, existing, desired))
    if conflicts:
        raise ValueError("No presets written. Conflicts:\n" + "\n".join(conflicts))
    if not apply:
        print("Dry run. To write these presets, run make bambu-sync APPLY=1.")
        return
    if subprocess.run(["pgrep", "-x", "BambuStudio"], capture_output=True).returncode == 0:
        raise ValueError("Close Bambu Studio before applying a sync.")
    for relative, dest, existing, desired in pending:
        if existing != desired:
            replace(dest, json_text(desired))
        owned[relative] = digest(desired)
    replace(receipt, json_text(owned))
    print("Presets synchronized. Open Bambu Studio to load them.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    try:
        sync((args.target or user_folder()).expanduser(), args.apply)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
