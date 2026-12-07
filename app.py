import json
import os
import sqlite3
import secrets
from contextlib import contextmanager
from pathlib import Path
from tempfile import gettempdir
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import Cookie, Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from pwdlib import PasswordHash

ROOT = Path(__file__).resolve().parent
HOSTED = os.environ.get("MY_MUSIC_HOSTED") == "1"
DATA = Path(os.environ.get("MY_MUSIC_DATA", Path(gettempdir()) / "my-music" if HOSTED else ROOT / "data"))
ARCHIVE = ROOT / "vault" if HOSTED else DATA
DATA.mkdir(parents=True, exist_ok=True)
PROFILE_KEY = ARCHIVE / "nikita-access.txt"
if not HOSTED:
    try:
        with PROFILE_KEY.open("x", encoding="utf8") as key_file:
            key_file.write(secrets.token_urlsafe(18))
    except FileExistsError:
        pass

AUDIO_TYPES = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
               ".m4a": "audio/mp4", ".flac": "audio/flac", ".webm": "audio/webm"}
app = FastAPI(title="My Music")
password_hash = PasswordHash.recommended()

if HOSTED:
    from starlette.middleware.sessions import SessionMiddleware

    app.add_middleware(SessionMiddleware, secret_key=os.environ["MY_MUSIC_SESSION_KEY"],
                       session_cookie="music_access", https_only=True, same_site="strict", max_age=43200)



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
        CREATE TABLE IF NOT EXISTS audio_grants (
            token TEXT PRIMARY KEY, scope TEXT NOT NULL, expires INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS code_attempts (
            client TEXT, scope TEXT, failures INTEGER, started INTEGER, PRIMARY KEY (client, scope)
        );
        CREATE TABLE IF NOT EXISTS accounts (name TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS visitor_emails (name TEXT NOT NULL, email TEXT NOT NULL, PRIMARY KEY(name, email));
        CREATE TABLE IF NOT EXISTS password_accounts (
            name TEXT PRIMARY KEY COLLATE NOCASE,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS verified_sessions (token TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS friend_sessions (token TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS session_emails (token TEXT PRIMARY KEY, email TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS track_likes (
            track_id TEXT NOT NULL, identity TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL,
            PRIMARY KEY(track_id, identity)
        );
        CREATE TABLE IF NOT EXISTS tracks (
            id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL,
            artist TEXT NOT NULL, lyrics TEXT NOT NULL, notes TEXT NOT NULL,
            extension TEXT NOT NULL
        );
    """)

    if HOSTED:
        archived = json.loads((ARCHIVE / "tracks.json").read_text(encoding="utf8"))
        db.executemany("INSERT OR IGNORE INTO tracks VALUES (:id,:owner,:title,:artist,:lyrics,:notes,:extension)", archived)



class Name(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    code: str = Field(default="", max_length=128)
    email: str = Field(default="", max_length=254)
    password: str = Field(default="", max_length=128)


def profile_key(name: str) -> str | None:
    if name.casefold() in {"никита", "никита фил", "nikrofil", "nikoфил"}:
        if HOSTED:
            return os.environ.get("MY_MUSIC_PROFILE_CODE", "")
        return PROFILE_KEY.read_text(encoding="utf8").strip() if PROFILE_KEY.is_file() else ""
    return None


def current_user(request: Request, music_session: Annotated[str | None, Cookie()] = None) -> str:
    if HOSTED:
        name = request.session.get("name")
        if not name:
            raise HTTPException(401, "Войди по имени")
        return name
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


@app.post("/api/register")
def register(payload: Name):
    if HOSTED:
        raise HTTPException(503, "Регистрация доступна локально")
    name = payload.name.strip()
    email = payload.email.strip().casefold()
    if not name or not email or "@" not in email or len(payload.password) < 8:
        raise HTTPException(400, "Укажи имя, почту и пароль от 8 символов")
    if profile_key(name) is not None or email == "nikov1763@gmail.com":
        raise HTTPException(409, "Имя или почта зарезервированы")
    hashed = password_hash.hash(payload.password)
    with database() as db:
        if db.execute("SELECT 1 FROM accounts WHERE name = ? COLLATE NOCASE", (name,)).fetchone():
            raise HTTPException(409, "Такое имя уже используется")
        try:
            db.execute("INSERT INTO password_accounts VALUES (?, ?, ?)", (name, email, hashed))
            db.execute("INSERT INTO accounts VALUES (?)", (name,))
            db.execute("INSERT OR IGNORE INTO visitor_emails VALUES (?, ?)", (name, email))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Имя или почта уже зарегистрированы")
    return {"ok": True}


@app.post("/api/login")
def login(payload: Name, request: Request, response: Response):
    name = payload.name.strip()
    if not name:
        raise HTTPException(400, "Введи имя")
    owner_email = "nikov1763@gmail.com"
    if payload.email.strip().casefold() == owner_email and name.casefold() not in {"никита фил", "nikrofil", "nikoфил"}:
        raise HTTPException(403, "Для почты владельца используй имя NikroFil")
    with database() as db:
        registered = db.execute("SELECT name, email, password_hash FROM password_accounts WHERE name = ? COLLATE NOCASE", (name,)).fetchone()
    if registered:
        if not payload.password:
            raise HTTPException(403, "Для этого аккаунта введи пароль")
        if payload.email.strip().casefold() != registered["email"].casefold() or not password_hash.verify(payload.password, registered["password_hash"]):
            raise HTTPException(403, "Неверное имя, почта или пароль")
        name = registered["name"]
    key = profile_key(name)
    aliases = {"oblom": "облом", "sasha": "саша", "danil": "данил"}
    friend_name = aliases.get(name.casefold(), name.casefold())
    friend_file = ARCHIVE / "friend-codes.json"
    friend_codes = json.loads(friend_file.read_text(encoding="utf8")) if friend_file.is_file() else {}
    owner_verified = False
    friend_verified = False
    if key is not None:
        if payload.code:
            check_code(request, "profile", payload.code, key)
            owner_verified = True
            name = "Никита" if name.casefold() == "никита" else "Никита Фил"
        else:
            name = name + " (гость)"
    elif payload.code:
        friend_key = friend_codes.get(friend_name)
        if not friend_key:
            raise HTTPException(403, "Личный код не подходит этому имени")
        check_code(request, "profile", payload.code, friend_key)
        friend_verified = True
    if HOSTED:
        request.session["name"] = name
        request.session["friend"] = friend_verified
        return {"name": name}
    token = uuid4().hex
    with database() as db:
        db.execute("INSERT OR IGNORE INTO accounts VALUES (?)", (name,))
        if payload.email.strip():
            db.execute("INSERT OR IGNORE INTO visitor_emails VALUES (?, ?)", (name, payload.email.strip()))
        if owner_verified:
            db.execute("INSERT INTO verified_sessions VALUES (?)", (token,))
        if friend_verified:
            db.execute("INSERT INTO friend_sessions VALUES (?)", (token,))
        db.execute("INSERT INTO sessions VALUES (?, ?)", (token, name))
        db.execute("INSERT INTO session_emails VALUES (?, ?)", (token, payload.email.strip()))
    response.set_cookie("music_session", token, httponly=True, samesite="strict")
    return {"name": name}


@app.post("/api/logout")
def logout(request: Request, response: Response, music_session: Annotated[str | None, Cookie()] = None):
    if HOSTED:
        request.session.clear()
        return {"ok": True}
    with database() as db:
        for scope in ACCESS_KEYS:
            cookie = f"audio_{scope}"
            db.execute("DELETE FROM audio_grants WHERE token = ?", (request.cookies.get(cookie),))
            response.delete_cookie(cookie)
        db.execute("DELETE FROM friend_sessions WHERE token = ?", (music_session,))
        db.execute("DELETE FROM verified_sessions WHERE token = ?", (music_session,))
        db.execute("DELETE FROM session_emails WHERE token = ?", (music_session,))
        db.execute("DELETE FROM sessions WHERE token = ?", (music_session,))
    response.delete_cookie("music_session")
    return {"ok": True}


@app.get("/api/me")
def me(user: User):
    return {"name": user}


@app.get("/api/likes/{track_id}")
def get_likes(track_id: str, request: Request, user: User):
    if HOSTED:
        raise HTTPException(503, "Лайки пока доступны в локальной библиотеке")
    with database() as db:
        session = db.execute("SELECT email FROM session_emails WHERE token = ?", (request.cookies.get("music_session"),)).fetchone()
        email = session["email"] if session else ""
        identity = f"email:{email.casefold()}" if email else f"name:{user.casefold()}"
        liked = db.execute("SELECT 1 FROM track_likes WHERE track_id = ? AND identity = ?", (track_id, identity)).fetchone()
        count = db.execute("SELECT COUNT(*) FROM track_likes WHERE track_id = ?", (track_id,)).fetchone()[0]
        people = []
        if user == "Никита Фил":
            people = [dict(row) for row in db.execute("SELECT name, email FROM track_likes WHERE track_id = ? ORDER BY rowid", (track_id,))]
    return {"liked": bool(liked), "count": count, "people": people}


class LikeChange(BaseModel):
    liked: bool


@app.put("/api/likes/{track_id}")
def set_like(track_id: str, payload: LikeChange, request: Request, user: User):
    if HOSTED:
        raise HTTPException(503, "Лайки пока доступны в локальной библиотеке")
    if len(track_id) > 100 or not track_id.replace("-", "").isalnum():
        raise HTTPException(400, "Некорректный трек")
    with database() as db:
        session = db.execute("SELECT email FROM session_emails WHERE token = ?", (request.cookies.get("music_session"),)).fetchone()
        email = session["email"] if session else ""
        identity = f"email:{email.casefold()}" if email else f"name:{user.casefold()}"
        if payload.liked:
            db.execute("INSERT INTO track_likes VALUES (?, ?, ?, ?) ON CONFLICT(track_id, identity) DO UPDATE SET name=excluded.name, email=excluded.email", (track_id, identity, user, email))
        else:
            db.execute("DELETE FROM track_likes WHERE track_id = ? AND identity = ?", (track_id, identity))
    return get_likes(track_id, request, user)


@app.get("/api/author-notes")
def author_notes(user: User, response: Response):
    if user != "Никита Фил":
        raise HTTPException(403, "Доступно только автору")
    response.headers["Cache-Control"] = "private, no-store"
    path = ARCHIVE / "author-notes.json"
    return json.loads(path.read_text(encoding="utf8")) if path.is_file() else {}


def is_friend(request: Request) -> bool:
    if HOSTED:
        return request.session.get("friend") is True
    with database() as db:
        return db.execute("SELECT 1 FROM friend_sessions WHERE token = ?", (request.cookies.get("music_session"),)).fetchone() is not None


@app.get("/api/tracks")
def tracks(user: User, request: Request):
    with database() as db:
        rows = db.execute(
            "SELECT id, title, artist, lyrics, notes FROM tracks WHERE owner = ? ORDER BY rowid DESC",
            ("Никита" if user == "Никита Фил" else user,),
        ).fetchall()
    result = [dict(row) | {"notes": json.loads(row["notes"])} for row in rows]
    if user == "Никита Фил":
        result.extend([
            {"id": "penumbra", "title": "PENUMBRA", "artist": "REZAX", "lyrics": "", "notes": {}, "audioOnly": True, "collectionAudio": True},
            {"id": "my-v-ray", "title": "МЫ В РАЙ", "artist": "", "credit": "Версия с голосами", "lyrics": "", "notes": {}, "draft": True, "collectionAudio": True},
            {"id": "struny-v-temnote", "title": "Струны в темноте", "artist": "", "credit": "Авторские стихи и бит", "lyrics": "", "notes": {}, "collectionAudio": True},
            {"id": "anzorchik", "title": "я ебал твою телку, Анзорчик", "artist": "", "lyrics": "", "notes": {}, "audioOnly": True, "collectionAudio": True},
        ])
    if is_friend(request):
        with database() as db:
            shared = db.execute("SELECT id, title, artist, lyrics, notes FROM tracks WHERE owner = ? AND title = ?", ("Никита", "ТУК ТУК")).fetchone()
        if shared:
            result.append(dict(shared) | {"notes": json.loads(shared["notes"])})
    return result


@app.post("/api/tracks", status_code=201)
def upload(
    user: User,
    title: Annotated[str, Form(max_length=180)],
    audio: Annotated[UploadFile, File()],
    artist: Annotated[str, Form(max_length=180)] = "",
    lyrics: Annotated[str, Form(max_length=80000)] = "",
    notes: Annotated[str, Form(max_length=40000)] = "",
):
    if HOSTED:
        raise HTTPException(405, "Добавление треков доступно в домашней библиотеке")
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
                (track_id, "Никита" if user == "Никита Фил" else user, title, artist.strip(), lyrics, json.dumps(annotations), extension),
            )
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return {"id": track_id, "title": title, "artist": artist.strip(), "lyrics": lyrics,
            "notes": annotations}


AccessScope = Literal["premium", "collection"]
ACCESS_KEYS = {scope: ARCHIVE / f"{scope}-access.txt" for scope in ("premium", "collection")}
COLLECTION_FILES = {
    "pod-kolpakom-2": "pod-kolpakom-2.wav",
    **{name: f"{name}.mp3" for name in (
        "pod-kolpakom-jazz", "kosmos-fyuche", "penumbra", "vazhno-beat", "yaponskaya",
        "akkordeon", "struny-v-temnote", "anzorchik", "my-v-ray",
    )},
}


class AccessCode(BaseModel):
    code: str = Field(min_length=1, max_length=128)


def has_access(request: Request, scope: AccessScope) -> bool:
    try:
        if current_user(request, request.cookies.get("music_session")) == "Никита Фил":
            return True
    except HTTPException:
        pass
    if HOSTED:
        return (scope == "premium" and is_friend(request)) or request.session.get(scope) is True
    if scope == "premium" and is_friend(request):
        return True
    token = request.cookies.get(f"audio_{scope}")
    with database() as db:
        grant = db.execute(
            "SELECT 1 FROM audio_grants WHERE token = ? AND scope = ? AND expires > unixepoch()",
            (token, scope),
        ).fetchone()
    return grant is not None


@app.get("/api/access")
def access_state(request: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    collection = has_access(request, "collection")
    lyrics_file = ARCHIVE / "collection-lyrics.json"
    charts_file = ARCHIVE / "collection-chords.json"
    charts = json.loads(charts_file.read_text(encoding="utf8")) if collection and charts_file.is_file() else {}
    lyrics = json.loads(lyrics_file.read_text(encoding="utf8")) if collection and lyrics_file.is_file() else {}
    final_text = (ROOT / "lyrics/underTheDome.txt").read_text(encoding="utf-8-sig").rstrip()
    if collection:
        lyrics.update({"pod-kolpakom-2": final_text, "pod-kolpakom-jazz": final_text})
    if has_access(request, "premium"):
        lyrics["first-version"] = final_text
    videos = {"my-v-ray": "https://www.youtube.com/watch?v=7magaP-F-1E"} if collection else {}
    friend = is_friend(request)
    if friend and not collection:
        lyrics_file = ARCHIVE / "collection-lyrics.json"
        saved = json.loads(lyrics_file.read_text(encoding="utf8")) if lyrics_file.is_file() else {}
        lyrics.update({key: final_text for key in ("pod-kolpakom-2", "pod-kolpakom-jazz") if key in saved})
    return {"premium": has_access(request, "premium"), "collection": collection, "friend": friend, "lyrics": lyrics, "videos": videos, "charts": charts}


def check_code(request: Request, scope: str, code: str, key: str):
    valid = bool(key) and secrets.compare_digest(key.encode(), code.encode())
    client = request.client.host if request.client else "local"
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM code_attempts WHERE started <= unixepoch() - 60")
        row = db.execute("SELECT failures FROM code_attempts WHERE client = ? AND scope = ?", (client, scope)).fetchone()
        if row and row["failures"] >= 10:
            raise HTTPException(429, "Много попыток. Попробуй через минуту.")
        if valid:
            db.execute("DELETE FROM code_attempts WHERE client = ? AND scope = ?", (client, scope))
        else:
            db.execute(
                "INSERT INTO code_attempts VALUES (?, ?, 1, unixepoch()) ON CONFLICT(client,scope) "
                "DO UPDATE SET failures = failures + 1", (client, scope),
            )
    if not valid:
        raise HTTPException(403, "Неверный код")


@app.post("/api/access/{scope}")
def unlock_audio(scope: AccessScope, payload: AccessCode, request: Request, response: Response):
    key_file = ACCESS_KEYS[scope]
    key = os.environ.get(f"MY_MUSIC_{scope.upper()}_CODE", "") if HOSTED else (
        key_file.read_text(encoding="utf8").strip() if key_file.is_file() else ""
    )
    if not key:
        raise HTTPException(503, "Код доступа пока не настроен")
    check_code(request, scope, payload.code, key)
    if HOSTED:
        request.session[scope] = True
        return {"ok": True}
    token = secrets.token_urlsafe(32)
    with database() as db:
        db.execute("DELETE FROM audio_grants WHERE expires <= unixepoch() OR token = ?", (request.cookies.get(f"audio_{scope}"),))
        db.execute("INSERT INTO audio_grants VALUES (?, ?, unixepoch() + 43200)", (token, scope))
    response.set_cookie(f"audio_{scope}", token, httponly=True, samesite="strict", max_age=43200)
    return {"ok": True}


@app.get("/api/collection/{track_id}/audio")
def collection_audio(track_id: str, request: Request):
    if track_id in {"anzorchik", "penumbra", "struny-v-temnote", "my-v-ray"}:
        try:
            owner = current_user(request, request.cookies.get("music_session")) == "Никита Фил"
        except HTTPException:
            owner = False
        if not owner:
            raise HTTPException(403, "Запись недоступна")
    friend_dome = track_id in {"pod-kolpakom-jazz", "pod-kolpakom-2"} and is_friend(request)
    if not friend_dome and not has_access(request, "collection"):
        raise HTTPException(403, "Введи код коллекции")
    filename = COLLECTION_FILES.get(track_id)
    if filename is None:
        raise HTTPException(404, "Трек не найден")
    path = (ARCHIVE if HOSTED else ROOT / "local-audio") / filename
    if not path.is_file():
        raise HTTPException(404, "Запись пока недоступна")
    return FileResponse(path, media_type=AUDIO_TYPES[path.suffix], headers={"Cache-Control": "private, no-store"})


@app.get("/api/first-version/preview")
def first_preview():
    path = ARCHIVE / "first-preview.wav"
    if not path.is_file():
        raise HTTPException(404, "Фрагмент пока недоступен")
    return FileResponse(path, media_type="audio/wav")


@app.get("/api/first-version/audio")
def first_audio(request: Request):
    if not has_access(request, "premium"):
        raise HTTPException(403, "Нужен доступ к первой версии")
    path = ARCHIVE / "first-version.mp3"
    if not path.is_file():
        raise HTTPException(404, "Запись пока недоступна")
    return FileResponse(path, media_type="audio/mpeg", headers={"Cache-Control": "private, no-store"})


@app.get("/api/tracks/{track_id}/audio")
def stream(track_id: str, user: User, request: Request):
    with database() as db:
        track = db.execute(
            "SELECT extension FROM tracks WHERE id = ? AND owner = ?", (track_id, "Никита" if user == "Никита Фил" else user)
        ).fetchone()
        if track is None and is_friend(request):
            track = db.execute("SELECT extension FROM tracks WHERE id = ? AND owner = ? AND title = ?", (track_id, "Никита", "ТУК ТУК")).fetchone()
    if track is None:
        raise HTTPException(404, "Трек не найден")
    extension = track["extension"]
    return FileResponse(ARCHIVE / f"{track_id}{extension}", media_type=AUDIO_TYPES[extension],
                        headers={"Cache-Control": "private, no-store"})


if not HOSTED and (ROOT / "dist").is_dir():
    @app.get("/login", include_in_schema=False)
    def login_page():
        return FileResponse(ROOT / "dist" / "index.html")

    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="frontend")
