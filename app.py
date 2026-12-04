import json
import os
import sqlite3
import secrets
from contextlib import contextmanager
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from fastapi import Cookie, Depends, FastAPI, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("MY_MUSIC_DATA", ROOT / "data"))
DATA.mkdir(parents=True, exist_ok=True)
PROFILE_KEY = DATA / "nikita-access.txt"
try:
    with PROFILE_KEY.open("x", encoding="utf8") as key_file:
        key_file.write(secrets.token_urlsafe(18))
except FileExistsError:
    pass

AUDIO_TYPES = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
               ".m4a": "audio/mp4", ".flac": "audio/flac", ".webm": "audio/webm"}
app = FastAPI(title="My Music")


@contextmanager
def database():
    connection = sqlite3.connect(DATA / "library.sqlite3")
    connection.row_factory = sqlite3.Row
    try:
        with connection:
            yield connection
    finally:
        connection.close()


with database() as db:
    db.executescript("""
        CREATE TABLE IF NOT EXISTS accounts (name TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS verified_sessions (token TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS tracks (
            id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL,
            artist TEXT NOT NULL, lyrics TEXT NOT NULL, notes TEXT NOT NULL,
            extension TEXT NOT NULL
        );
    """)


class Name(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    code: str = Field(default="", max_length=128)


def profile_key(name: str) -> str | None:
    if name.casefold() == "никита":
        return PROFILE_KEY.read_text(encoding="utf8").strip() if PROFILE_KEY.is_file() else ""
    return None


def current_user(music_session: Annotated[str | None, Cookie()] = None) -> str:
    with database() as db:
        session = db.execute("SELECT name FROM sessions WHERE token = ?", (music_session,)).fetchone()
        if session and profile_key(session["name"]) is not None:
            verified = db.execute("SELECT 1 FROM verified_sessions WHERE token = ?", (music_session,)).fetchone()
            if not verified:
                raise HTTPException(401, "Войди с личным кодом")
    if session is None:
        raise HTTPException(401, "Войди по имени")
    return session["name"]


User = Annotated[str, Depends(current_user)]


@app.post("/api/login")
def login(payload: Name, response: Response):
    name = payload.name.strip()
    if not name:
        raise HTTPException(400, "Введи имя")
    key = profile_key(name)
    if key is not None:
        if not key or not secrets.compare_digest(payload.code.encode(), key.encode()):
            raise HTTPException(403, "Для входа нужен личный код Никиты")
        name = "Никита"
    token = uuid4().hex
    with database() as db:
        db.execute("INSERT OR IGNORE INTO accounts VALUES (?)", (name,))
        if key is not None:
            db.execute("INSERT INTO verified_sessions VALUES (?)", (token,))
        db.execute("INSERT INTO sessions VALUES (?, ?)", (token, name))
    response.set_cookie("music_session", token, httponly=True, samesite="strict")
    return {"name": name}


@app.post("/api/logout")
def logout(response: Response, music_session: Annotated[str | None, Cookie()] = None):
    with database() as db:
        db.execute("DELETE FROM verified_sessions WHERE token = ?", (music_session,))
        db.execute("DELETE FROM sessions WHERE token = ?", (music_session,))
    response.delete_cookie("music_session")
    return {"ok": True}


@app.get("/api/me")
def me(user: User):
    return {"name": user}


@app.get("/api/tracks")
def tracks(user: User):
    with database() as db:
        rows = db.execute(
            "SELECT id, title, artist, lyrics, notes FROM tracks WHERE owner = ? ORDER BY rowid DESC",
            (user,),
        ).fetchall()
    return [dict(row) | {"notes": json.loads(row["notes"])} for row in rows]


@app.post("/api/tracks", status_code=201)
def upload(
    user: User,
    title: Annotated[str, Form(max_length=180)],
    audio: Annotated[UploadFile, File()],
    artist: Annotated[str, Form(max_length=180)] = "",
    lyrics: Annotated[str, Form(max_length=80000)] = "",
    notes: Annotated[str, Form(max_length=40000)] = "",
):
    title = title.strip()
    extension = Path(audio.filename or "").suffix.lower()
    if not title or extension not in AUDIO_TYPES:
        raise HTTPException(400, "Укажи название и выбери поддерживаемый аудиофайл")
    if not audio.size or audio.size > 80 * 1024 * 1024:
        raise HTTPException(400, "Размер аудиофайла должен быть от 1 байта до 80 МБ")
    annotations = {}
    for line in notes.splitlines():
        if not line.strip():
            continue
        phrase, separator, explanation = line.partition("|")
        if not separator or not phrase.strip() or not explanation.strip() or phrase.strip() not in lyrics:
            raise HTTPException(400, "Каждая аннотация должна содержать фразу из текста и пояснение через |")
        annotations[phrase.strip()] = explanation.strip()

    track_id = uuid4().hex
    path = DATA / f"{track_id}{extension}"
    try:
        with path.open("xb") as target:
            while chunk := audio.file.read(1024 * 1024):
                target.write(chunk)
        with database() as db:
            db.execute(
                "INSERT INTO tracks VALUES (?, ?, ?, ?, ?, ?, ?)",
                (track_id, user, title, artist.strip(), lyrics, json.dumps(annotations), extension),
            )
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return {"id": track_id, "title": title, "artist": artist.strip(), "lyrics": lyrics,
            "notes": annotations}


@app.get("/api/first-version/preview")
def first_preview():
    path = DATA / "first-preview.wav"
    if not path.is_file():
        raise HTTPException(404, "Фрагмент пока недоступен")
    return FileResponse(path, media_type="audio/wav")


@app.get("/api/first-version/audio")
def first_audio(user: User):
    if user != "Никита":
        raise HTTPException(403, "Нужен доступ к первой версии")
    path = DATA / "first-version.mp3"
    if not path.is_file():
        raise HTTPException(404, "Запись пока недоступна")
    return FileResponse(path, media_type="audio/mpeg", headers={"Cache-Control": "private, no-store"})


@app.get("/api/tracks/{track_id}/audio")
def stream(track_id: str, user: User):
    with database() as db:
        track = db.execute(
            "SELECT extension FROM tracks WHERE id = ? AND owner = ?", (track_id, user)
        ).fetchone()
    if track is None:
        raise HTTPException(404, "Трек не найден")
    extension = track["extension"]
    return FileResponse(DATA / f"{track_id}{extension}", media_type=AUDIO_TYPES[extension],
                        headers={"Cache-Control": "private, no-store"})


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="frontend")
