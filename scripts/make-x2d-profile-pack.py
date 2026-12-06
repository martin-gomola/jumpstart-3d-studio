#!/usr/bin/env python3
"""Build a JumpStart pack and Bambu projects from the repo's X2D presets."""
import argparse
import json
import subprocess
import tempfile
import shutil
from pathlib import Path
from zipfile import ZipFile

PRINTER = "Bambu Lab X2D 0.4 nozzle"
PROCESS = "0.20mm MiniRack Overhangs @X2D"
FILAMENTS = ("X2D PETG", "X2D PLA")
PRESET_SOURCE = Path(__file__).resolve().parents[1] / "profiles" / "bambu-x2d"


def read_preset(directory, name):
    preset = json.loads((directory / (name + ".json")).read_text())
    parent = preset.pop("inherits", None)
    return {**(read_preset(directory, parent) if parent else {}), **preset}


def managed_preset(kind, name):
    profile = json.loads((PRESET_SOURCE / kind / f"{name}.json").read_text())
    if profile.get("name") != name or profile.get("from") != "User" or not profile.get("inherits"):
        raise ValueError(f"Invalid managed preset: {name}")
    return profile


def expand_preset(directory, kind, preset):
    return {**read_preset(directory / kind, preset["inherits"]),
            **{key: value for key, value in preset.items() if key != "inherits"}}


def write_cube(path):
    vertices = [(0, 0, 0), (10, 0, 0), (10, 10, 0), (0, 10, 0),
                (0, 0, 10), (10, 0, 10), (10, 10, 10), (0, 10, 10)]
    triangles = [(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7),
                 (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5),
                 (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7)]
    lines = ["solid reference"]
    for triangle in triangles:
        lines.extend(["facet normal 0 0 0", "outer loop"])
        lines.extend("vertex %s %s %s" % vertices[i] for i in triangle)
        lines.extend(["endloop", "endfacet"])
    path.write_text("\n".join([*lines, "endsolid reference", ""]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--studio", type=Path, default=Path("/Applications/BambuStudio.app/Contents/MacOS/BambuStudio"))
    parser.add_argument("--presets", type=Path, default=Path.home() / "Library/Application Support/BambuStudio/system/BBL")
    parser.add_argument("--bed", default="Textured PEI Plate")
    parser.add_argument("--model", type=Path, help="Local STL to use in the check projects instead of a cube")
    args = parser.parse_args()
    profiles = []
    with tempfile.TemporaryDirectory(prefix="jumpstart-x2d-") as directory:
        work = Path(directory)
        model = work / "reference.stl"
        if args.model:
            shutil.copyfile(args.model, model)
        else:
            write_cube(model)
        process = managed_preset("process", PROCESS)
        (work / "machine.json").write_text(json.dumps(read_preset(args.presets / "machine", PRINTER)))
        (work / "process.json").write_text(json.dumps(expand_preset(args.presets, "process", process)))
        for filament in FILAMENTS:
            preset = managed_preset("filament", filament)
            (work / "filament.json").write_text(json.dumps(expand_preset(args.presets, "filament", preset)))
            project = work / "reference.3mf"
            project.unlink(missing_ok=True)
            subprocess.run([
                str(args.studio), "--datadir", str(work / "studio-data"),
                "--load-settings", f"{work / 'machine.json'};{work / 'process.json'}",
                "--load-filaments", str(work / "filament.json"), "--curr-bed-type", args.bed,
                "--arrange", "1", "--outputdir", str(work), "--export-3mf",
                project.name, str(model),
            ], cwd=work, check=True)
            with ZipFile(project) as archive:
                profile = json.loads(archive.read("Metadata/project_settings.config"))
            if profile.get("filament_settings_id") != [filament] or profile.get("printer_settings_id") != PRINTER or profile.get("print_settings_id") != PROCESS:
                raise RuntimeError(f"Bambu Studio did not export the requested settings for {filament}.")
            for key, values in process.items():
                if key != "enable_overhang_speed" and not key.startswith("overhang_"):
                    continue
                actual = profile.get(key)
                if not isinstance(actual, list) or list(map(float, actual)) != list(map(float, values)):
                    raise RuntimeError(f"Bambu Studio exported the wrong {key} for {filament}: {actual}")
            if profile.get("override_process_overhang_speed") != ["0"]:
                raise RuntimeError(f"{filament} overrides the MiniRack process speeds.")
            # The X2D preset has one 0.4 mm Standard nozzle in each of its two positions.
            # A CLI export from a bare STL does not populate both positions by default.
            profile.update(
                extruder_nozzle_count=["1", "1"], extruder_nozzle_diameter=["0.4", "0.4"],
                extruder_nozzle_volume_type=["Standard", "Standard"],
                extruder_nozzle_stats=["Standard#1", "Standard#1"],
                extruder_nozzle_stats_new=["Standard#1", "Standard#1"],
            )
            profiles.append(profile)
            output = args.output.with_name(f"x2d-minirack-{filament.split()[-1].lower()}.3mf")
            output.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(project, output)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({"format": "jumpstart-bambu-x2d-v1", "profiles": profiles}, indent=2) + "\n")
    print(f"Saved {len(profiles)} X2D filament profiles to {args.output}")


if __name__ == "__main__":
    main()
