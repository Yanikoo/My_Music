"""Stage the deployable player in a directory outside the source tree."""
import json
import shutil
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import COLLECTION_FILES

stage = Path(sys.argv[1]).resolve()
if stage == ROOT or ROOT in stage.parents or stage in ROOT.parents:
    raise ValueError("Choose a dedicated staging directory outside the project")
stage.mkdir(parents=True, exist_ok=True)
for name in ("dist", "api", "vault", "lyrics"):
    target = stage / name
    if target.exists():
        raise ValueError(f"Use an empty release directory: {target}")
shutil.copytree(ROOT / "dist", stage / "dist")
shutil.copytree(ROOT / "lyrics", stage / "lyrics")
(stage / "api").mkdir()
shutil.copyfile(ROOT / "api/index.py", stage / "api/index.py")
for name in ("app.py", "requirements.txt"):
    shutil.copyfile(ROOT / name, stage / name)
(stage / ".python-version").write_text("3.13\n", encoding="utf8")
config = json.loads((ROOT / "vercel.json").read_text(encoding="utf8"))
config.update(framework=None, buildCommand=None, installCommand=None)
(stage / "vercel.json").write_text(json.dumps(config), encoding="utf8")
vault = stage / "vault"
vault.mkdir()
for name in COLLECTION_FILES.values():
    shutil.copyfile(ROOT / "local-audio" / name, vault / name)
for name in ("collection-chords.json", "collection-lyrics.json", "author-notes.json", "first-preview.wav", "first-version.mp3"):
    shutil.copyfile(ROOT / "data" / name, vault / name)
with sqlite3.connect((ROOT / "data/library.sqlite3").as_uri() + "?mode=ro", uri=True) as db:
    db.row_factory = sqlite3.Row
    rows = [dict(row) for row in db.execute("SELECT * FROM tracks WHERE owner=? AND title=?", ("Никита", "ТУК ТУК"))]
if len(rows) != 1:
    raise ValueError("Expected exactly one private recording for Nikita")
for row in rows:
    name = row["id"] + row["extension"]
    shutil.copyfile(ROOT / "data" / name, vault / name)
(vault / "tracks.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf8")
