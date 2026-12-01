#!/usr/bin/env python3
"""A small standard-library server for the 25 Days of Adventure website."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote
from http.cookies import SimpleCookie
from collections import defaultdict, deque
import base64, hashlib, hmac, json, mimetypes, os, re, secrets, sqlite3, threading, time

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('ADVENTURE_DATA_DIR', Path.home() / '.local/share/25-days-of-xmas')).expanduser()
HOST = os.environ.get('ADVENTURE_HOST', '127.0.0.1')
PORT = int(os.environ.get('ADVENTURE_PORT', '8765'))
BASE = '/' + os.environ.get('ADVENTURE_BASE_PATH', '25-days-of-xmas').strip('/')
COOKIE = 'adventure_session'
PHOTO_KEYS = {'sketch05', 'sketch16', 'final22'}
DATA.mkdir(parents=True, exist_ok=True, mode=0o700)
secret_path = DATA / 'secret.key'
try:
    fd = os.open(secret_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'wb') as f: f.write(secrets.token_bytes(32))
except FileExistsError:
    pass
SECRET = secret_path.read_bytes()
if len(SECRET) != 32: raise RuntimeError('Invalid secret key')
DB = DATA / 'adventure.sqlite3'
with sqlite3.connect(DB) as db:
    db.executescript('''PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, pin_key BLOB NOT NULL UNIQUE, progress TEXT NOT NULL DEFAULT '{}');
      CREATE TABLE IF NOT EXISTS sessions (token_hash BLOB PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS photos (user_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY(user_id,name));''')
os.chmod(DB, 0o600)
rate_lock = threading.Lock()
attempts = defaultdict(deque)

def connection():
    db = sqlite3.connect(DB, timeout=10)
    db.execute('PRAGMA foreign_keys=ON')
    return db

def pin_key(pin): return hmac.digest(SECRET, pin.encode('ascii'), 'sha256')
def token_hash(token): return hashlib.sha256(token.encode('ascii')).digest()

def allow_attempt(key):
    now=time.monotonic()
    with rate_lock:
        # Limit the whole process as well as each peer; users can still wait and retry.
        for k in (key, '*'):
            q=attempts[k]
            while q and q[0] < now-60: q.popleft()
            if len(q) >= (30 if k == '*' else 10): return False
        attempts[key].append(now); attempts['*'].append(now)
    return True

class Handler(BaseHTTPRequestHandler):
    server_version = 'Adventure/1.0'
    def log_message(self, fmt, *args):
        # Do not log query strings or request bodies.
        print(f'{self.address_string()} {fmt % args}', flush=True)
    def route(self):
        p=unquote(urlsplit(self.path).path)
        if p == BASE: return '/'
        if p.startswith(BASE+'/'): return p[len(BASE):]
        return None
    def headers_common(self):
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','same-origin')
        self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'")
    def respond(self, status, body, mime='application/json; charset=utf-8', cookie=None, cache='no-store'):
        if isinstance(body, (dict,list)): body=json.dumps(body,ensure_ascii=False).encode()
        if isinstance(body,str): body=body.encode()
        self.send_response(status); self.send_header('Content-Type',mime); self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control',cache); self.headers_common()
        if cookie: self.send_header('Set-Cookie',cookie)
        self.end_headers(); self.wfile.write(body)
    def cookie(self, token, expire=False):
        secure = self.headers.get('X-Forwarded-Proto','').split(',')[0].strip() == 'https'
        return f'{COOKIE}={token}; Path={BASE}/; HttpOnly; SameSite=Strict; Max-Age={0 if expire else 2592000}' + ('; Secure' if secure else '')
    def session(self):
        try:
            c=SimpleCookie(); c.load(self.headers.get('Cookie','')); token=c[COOKIE].value
            if not re.fullmatch(r'[A-Za-z0-9_-]{40,100}', token): return None
            with connection() as db:
                row=db.execute('SELECT user_id FROM sessions WHERE token_hash=? AND expires>?',(token_hash(token),int(time.time()))).fetchone()
            return row[0] if row else None
        except (KeyError,ValueError): return None
    def parse_json(self, maximum=120000):
        try:
            length=int(self.headers.get('Content-Length','0'))
            if length <= 0 or length>maximum: return None
            content=json.loads(self.rfile.read(length))
            return content if isinstance(content,dict) else None
        except (ValueError, UnicodeError, json.JSONDecodeError): return None
    def allowed_origin(self):
        origin=self.headers.get('Origin')
        if not origin: return self.headers.get('Sec-Fetch-Site','same-origin') in ('same-origin','none')
        parsed=urlsplit(origin)
        return parsed.scheme in ('http','https') and parsed.netloc.lower()==self.headers.get('Host','').lower()
    def do_GET(self):
        if urlsplit(self.path).path == BASE:
            self.send_response(308); self.send_header('Location', BASE + '/'); self.send_header('Content-Length', '0'); self.end_headers(); return
        route=self.route()
        if route is None: return self.respond(404,{'error':'Not found.'})
        if route == '/api/session':
            return self.respond(200,{'signedIn':bool(self.session())})
        if route == '/api/progress':
            uid=self.session()
            if not uid:return self.respond(401,{'error':'Please enter your PIN.'})
            with connection() as db:
                row=db.execute('SELECT progress FROM users WHERE id=?',(uid,)).fetchone()
                photos=[x[0] for x in db.execute('SELECT name FROM photos WHERE user_id=?',(uid,))]
            return self.respond(200,{'values':json.loads(row[0]),'photos':photos})
        if route.startswith('/api/photo/'):
            uid=self.session(); name=route.removeprefix('/api/photo/')
            if not uid:return self.respond(401,{'error':'Please enter your PIN.'})
            if name not in PHOTO_KEYS:return self.respond(404,{'error':'Not found.'})
            with connection() as db: row=db.execute('SELECT mime,data FROM photos WHERE user_id=? AND name=?',(uid,name)).fetchone()
            return self.respond(200,row[1],row[0]) if row else self.respond(404,{'error':'No drawing yet.'})
        if route.startswith('/api/'):return self.respond(404,{'error':'Not found.'})
        if route == '/':route='/index.html'
        filename=Path(route.lstrip('/'))
        if any(p.startswith('.') or p == '..' for p in filename.parts) or filename.suffix.lower() not in {'.html','.css','.js','.jpg','.png','.svg','.ico','.webp'}:
            return self.respond(404,{'error':'Not found.'})
        target=(ROOT/filename).resolve()
        if not target.is_relative_to(ROOT) or not target.is_file():return self.respond(404,{'error':'Not found.'})
        return self.respond(200,target.read_bytes(),mimetypes.guess_type(str(target))[0] or 'application/octet-stream',cache='public, max-age=300')
    def do_POST(self):
        route=self.route()
        if not self.allowed_origin():return self.respond(403,{'error':'Request origin not allowed.'})
        if route in ('/api/register','/api/login'):
            if not allow_attempt(self.client_address[0]):return self.respond(429,{'error':'Too many attempts. Please wait a minute and try again.'})
            data=self.parse_json(); pin=data.get('pin') if data else None
            if not isinstance(pin,str) or not re.fullmatch(r'[0-9]{4}',pin):return self.respond(400,{'error':'Your PIN must be four digits.'})
            with connection() as db:
                if route == '/api/register':
                    try: uid=db.execute('INSERT INTO users (pin_key) VALUES (?)',(pin_key(pin),)).lastrowid
                    except sqlite3.IntegrityError:return self.respond(409,{'error':'That PIN is already in use. Try another, or sign in.'})
                else:
                    row=db.execute('SELECT id FROM users WHERE pin_key=?',(pin_key(pin),)).fetchone()
                    if not row:return self.respond(401,{'error':'PIN not found. Try again or create an adventure.'})
                    uid=row[0]
                token=secrets.token_urlsafe(32)
                db.execute('DELETE FROM sessions WHERE expires<?',(int(time.time()),))
                db.execute('INSERT INTO sessions VALUES (?,?,?)',(token_hash(token),uid,int(time.time())+2592000))
            return self.respond(200,{'ok':True},cookie=self.cookie(token))
        if route == '/api/logout':
            try:
                c=SimpleCookie();c.load(self.headers.get('Cookie',''));token=c[COOKIE].value
                with connection() as db:db.execute('DELETE FROM sessions WHERE token_hash=?',(token_hash(token),))
            except (KeyError,ValueError):pass
            return self.respond(200,{'ok':True},cookie=self.cookie('',True))
        uid=self.session()
        if not uid:return self.respond(401,{'error':'Please enter your PIN.'})
        if route == '/api/progress':
            body=self.parse_json(); values=body.get('values') if body else None
            if not isinstance(values,dict) or len(values)>150 or any(not isinstance(k,str) or not re.fullmatch(r'[a-zA-Z0-9_]{1,50}',k) or not isinstance(v,(str,bool,int,float)) or (isinstance(v,str) and len(v)>10000) for k,v in values.items()):return self.respond(400,{'error':'Could not save those answers.'})
            with connection() as db:db.execute('UPDATE users SET progress=? WHERE id=?',(json.dumps(values,ensure_ascii=False),uid))
            return self.respond(200,{'ok':True})
        if route and route.startswith('/api/photo/'):
            name=route.removeprefix('/api/photo/')
            if name not in PHOTO_KEYS:return self.respond(404,{'error':'Not found.'})
            body=self.parse_json(4000000); data=body.get('data') if body else None
            if not isinstance(data,str) or not data.startswith('data:image/jpeg;base64,'):return self.respond(400,{'error':'Please choose an image.'})
            try: raw=base64.b64decode(data.split(',',1)[1],validate=True)
            except (ValueError,TypeError):return self.respond(400,{'error':'Could not read the image.'})
            if len(raw)>2500000 or not raw.startswith(b'\xff\xd8\xff'):return self.respond(400,{'error':'The image is too large or invalid.'})
            with connection() as db:db.execute('INSERT OR REPLACE INTO photos VALUES (?,?,?,?)',(uid,name,'image/jpeg',raw))
            return self.respond(200,{'ok':True})
        return self.respond(404,{'error':'Not found.'})

if __name__ == '__main__':
    print(f'Adventure listening on http://{HOST}:{PORT}{BASE}/',flush=True)
    ThreadingHTTPServer((HOST,PORT),Handler).serve_forever()
