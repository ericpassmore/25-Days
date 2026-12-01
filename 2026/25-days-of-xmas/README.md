# 25 Days of Adventure

A 25-day fantasy-character adventure. Each day opens at **08:00 UTC** on its December 2026 date, which is midnight Pacific Standard Time. The unlock is a client-side date check: it keeps the journey surprising but is not a security boundary. The clock used is the visitor's device clock.

## What is included

- `index.html`, `day-01.html` through `day-25.html`, `content.js`, `app.js`, `style.css`, and the `assets/` illustrations.
- `server.py`: a Python 3.9+ standard-library HTTP server, SQLite storage, PIN accounts, and drawing-photo storage. No npm packages or database server are required.
- `tests/`: basic account, storage, upload, and unlock-boundary checks.

Each four-digit PIN is unique for the site. A child who already has a PIN can use it from another device. Progress is saved automatically; a Save now button is also provided. The final day assembles a printable page from the saved character name, race, class, origin and class paragraphs, stats, and final drawing. Uploaded pictures are resized in the browser and stored privately by the server. Saved work from one PIN does not appear under another PIN.

Four-digit PINs are inherently easy to guess. Treat the site as a lighthearted family activity, not a place for private information. There is no password-recovery mechanism: keep the PIN somewhere safe. Simultaneous editing of the same PIN on different devices may overwrite the latest answers; use one device at a time. The server offers basic request throttling, not strong authentication.

## Run locally

From this directory:

```sh
python3 server.py
```

Open <http://127.0.0.1:8765/25-days-of-xmas/>. The server listens only on localhost by default. Saved data and the PIN lookup secret are placed outside this folder in `~/.local/share/25-days-of-xmas`. To change the path or port:

```sh
ADVENTURE_DATA_DIR=/path/outside/web/root ADVENTURE_PORT=8765 python3 server.py
```

The default URL prefix is `/25-days-of-xmas`. Set `ADVENTURE_BASE_PATH` to change it, and match that setting in the reverse proxy. Keep the database and `secret.key` together and outside the web root. Back them up together; losing the secret means existing PINs can no longer be found. Stop the service before copying the SQLite files to make a simple backup.

## Install on an existing Linux web server

The website must run through `server.py`: simply serving its HTML as static files will not provide accounts or progress. Use HTTPS and reverse proxy the full adventure prefix to the localhost server. Do not expose port 8765 directly to the internet.

1. Copy this folder to your existing document root as `25-days-of-xmas`. The Mac mount and the Linux server may use different paths for that same directory.
2. On the Linux host, run `python3 server.py` from the copied folder and verify locally that `http://127.0.0.1:8765/25-days-of-xmas/` responds.
3. Configure your existing HTTPS web server to proxy `/25-days-of-xmas/` to `http://127.0.0.1:8765`, **without removing the URL prefix**. Forward `Host` and `X-Forwarded-Proto`. Do not trust an `X-Forwarded-Proto` supplied directly by a public client; have the proxy overwrite it.
4. Run the Python process as a persistent unprivileged service. Keep `ADVENTURE_DATA_DIR` outside the document root and back it up regularly. If using systemd, use `StateDirectory=25-days-of-xmas` and point `ADVENTURE_DATA_DIR` at `/var/lib/25-days-of-xmas`.

Example nginx location, to add inside the existing HTTPS `server` block (preserving existing configuration):

```nginx
location = /25-days-of-xmas { return 308 /25-days-of-xmas/; }
location /25-days-of-xmas/ {
    client_max_body_size 4m;
    proxy_pass http://127.0.0.1:8765;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $remote_addr;
}
```

Example systemd unit. Replace `LINUX_USER` and `/PATH/TO/HTML` with the actual Linux user and document-root path before installing. The server cannot guess these from the Mac mount.

```ini
[Unit]
Description=25 Days of Adventure
After=network.target

[Service]
User=LINUX_USER
WorkingDirectory=/PATH/TO/HTML/25-days-of-xmas
Environment=ADVENTURE_DATA_DIR=/var/lib/25-days-of-xmas
Environment=ADVENTURE_PORT=8765
StateDirectory=25-days-of-xmas
ExecStart=/usr/bin/python3 /PATH/TO/HTML/25-days-of-xmas/server.py
Restart=on-failure
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

After updating nginx, validate its configuration before reloading it. Visit the HTTPS URL and test account creation, sign-in from a second device, saving, and an image upload. Because the activity unlocks are date-based, the first day is unavailable before 08:00 UTC on December 1, 2026.

## Test

```sh
python3 -m unittest discover -s tests -v
node tests/test_schedule.js
node tests/test_render.js
```
