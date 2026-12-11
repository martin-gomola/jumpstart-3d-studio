#!/usr/bin/env python3
"""Slice the fixed LRS-75 catalog part from the local Docker export directory."""
import hashlib
import fcntl
import json
import re
import runpy
import subprocess
import tempfile
import time
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
PROFILE = "x2d-petg-020-face-down-v1"
STUDIO = Path("/Applications/BambuStudio.app/Contents/MacOS/BambuStudio")
PRESETS = Path.home() / "Library/Application Support/BambuStudio/system/BBL"
STEP = ROOT / "src/assets/minirack/Tray-1U-LRS75-Face-Down.step"
HELPER = runpy.run_path(str(ROOT / "scripts/make-x2d-profile-pack.py"))


def atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        file.write(data)
    Path(file.name).replace(path)


def overhang_layers(gcode):
    height = None
    result = set()
    for line in gcode.splitlines():
        if line.startswith(b"; Z_HEIGHT:"):
            height = float(line.split(b":", 1)[1])
        elif height is not None and line.startswith((b"; FEATURE: Bridge", b"; FEATURE: Floating vertical shell")):
            result.add(height)
    return sorted(result)


def slice_tray(digest, prefix):
    with tempfile.TemporaryDirectory(prefix="jumpstart-rack-slice-") as temp:
        work = Path(temp)
        subprocess.run(["node", str(ROOT / "scripts/rack-print-mesh.mjs"), temp, digest],
                       check=True, timeout=30)
        process = HELPER["expand_preset"](PRESETS, "process", HELPER["managed_preset"]("process", HELPER["PROCESS"]))
        process.update(enable_support="0", raft_layers="0")
        for key, settings in [
            ("machine", HELPER["read_preset"](PRESETS / "machine", HELPER["PRINTER"])),
            ("process", process),
            ("filament", HELPER["expand_preset"](PRESETS, "filament", HELPER["managed_preset"]("filament", "X2D PETG"))),
        ]:
            (work / f"{key}.json").write_text(json.dumps(settings))
        project = work / "tray.3mf"
        subprocess.run([str(STUDIO), "--datadir", str(work / "studio"),
                        "--load-settings", f"{work / 'machine.json'};{work / 'process.json'}",
                        "--load-filaments", str(work / "filament.json"), "--curr-bed-type", "Textured PEI Plate",
                        "--orient", "0", "--arrange", "1", "--slice", "1", "--outputdir", temp,
                        "--export-3mf", project.name, str(work / "LRS-75-tray.stl")],
                       cwd=work, check=True, timeout=120)
        result = json.loads((work / "result.json").read_text())
        plate, = result["sliced_plates"]
        model, = plate["objects"]
        box = model["bbox"]
        if result["return_code"] or abs(box["z"]) > .01 or any(
                abs(box[key] - size) > .05 for key, size in [("width", 199.6), ("depth", 44.45), ("height", 106.7)]):
            raise ValueError("Slicer did not keep the face-down pose")
        if project.stat().st_size > 24 * 1024 * 1024:
            raise ValueError("Slice project exceeds the export budget")
        with ZipFile(project) as archive:
            if archive.testzip() is not None:
                raise ValueError("Sliced project failed archive verification")
            settings = json.loads(archive.read("Metadata/project_settings.config"))
            if (settings["enable_support"] != "0" or settings["raft_layers"] != "0" or
                settings["printer_settings_id"] != HELPER["PRINTER"] or settings["filament_settings_id"] != ["X2D PETG"] or
                abs(float(settings["layer_height"]) - .20) > .001):
                raise ValueError("Sliced project settings do not match the requested profile")
            gcode = archive.read("Metadata/plate_1.gcode")
            if re.search(rb"^;\s*(?:FEATURE|TYPE):\s*[^\r\n]*support", gcode, re.M | re.I):
                raise ValueError("Slicer emitted support paths")
        blob = project.read_bytes()
        atomic(prefix.with_suffix(".3mf"), blob)
        return {"status": "sliced", "seconds": plate["total_predication"],
                "grams": sum(item["total_used_g"] for item in plate["filaments"]),
                "warnings": plate["warning_message"], "overhangLayers": overhang_layers(gcode),
                "sha256": hashlib.sha256(blob).hexdigest(),
                "supports": False, "raft": False, "pose": "front face down"}


def main():
    if not STUDIO.is_file():
        raise SystemExit("Install Bambu Studio on the host first.")
    env = (ROOT / ".env").read_text().splitlines()
    data_dir = next((line.split("=", 1)[1].strip().strip('"') for line in env if line.startswith("JUMPSTART_DATA_DIR=")), "")
    if not Path(data_dir).is_absolute():
        raise SystemExit("Set JUMPSTART_DATA_DIR in .env to the absolute Docker data directory.")
    queue = Path(data_dir) / "exports/.rack-print"
    queue.mkdir(parents=True, exist_ok=True, mode=0o700)
    lock = (queue / "worker.lock").open("a")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit("The Mini rack slicer runner is already running.")
    print("Watching the local Mini rack print queue.", flush=True)
    while True:
        (queue / "worker").touch(mode=0o600)
        digest = hashlib.sha256(STEP.read_bytes()).hexdigest()
        prefix = queue / f"{digest}-{PROFILE}"
        request = prefix.with_suffix(".request")
        if request.exists():
            try:
                report = slice_tray(digest, prefix)
                print(f"LRS-75 {digest[:12]} sliced.", flush=True)
            except Exception as error:
                print(f"LRS-75 slice failed: {error}", flush=True)
                report = {"status": "failed", "error": "Bambu Studio could not verify this tray. See the local runner output."}
            atomic(prefix.with_suffix(".json"), json.dumps({**report, "assetId": digest, "profile": PROFILE}).encode())
            request.unlink(missing_ok=True)
        time.sleep(1)


if __name__ == "__main__":
    main()
