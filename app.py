"""
Site Agreement Management - SAQ <-> Legal landlord-agreement ticketing system.
Flask + SQLite. Run locally:  py app.py   (http://localhost:5000)
"""
import io
import os
import re
import secrets
import sqlite3
from datetime import date, datetime, timedelta, timezone
from functools import wraps

from flask import Flask, g, jsonify, request, send_file, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

from holidays import seed_list

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("DATA_DIR", os.path.join(BASE_DIR, "data"))
os.makedirs(DATA_DIR, exist_ok=True)
DB_PATH = os.path.join(DATA_DIR, "sam.db")

ADMIN_EMAIL = "harshap@hutchison.lk"
ADMIN_DEFAULT_PASSWORD = "1234"
SL_TZ = timezone(timedelta(hours=5, minutes=30))  # Sri Lanka (no DST)


def _secret_key():
    env = os.environ.get("SECRET_KEY")
    if env:
        return env
    p = os.path.join(DATA_DIR, ".secret_key")
    if not os.path.exists(p):
        with open(p, "w") as f:
            f.write(secrets.token_hex(32))
    with open(p) as f:
        return f.read().strip()


app = Flask(__name__, static_folder="static", static_url_path="/static")
app.config.update(
    SECRET_KEY=_secret_key(),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("COOKIE_SECURE", "0") == "1",
    PERMANENT_SESSION_LIFETIME=timedelta(hours=12),
)
if os.environ.get("BEHIND_PROXY", "0") == "1":
    # Render / other PaaS terminate HTTPS at a proxy; trust its X-Forwarded-* headers
    from werkzeug.middleware.proxy_fix import ProxyFix
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

# ---------------------------------------------------------------------------
# Workflow definition (from the SAQ / Legal block diagram)
# role: LEGAL = Legal dept, HANDLER = SAQ officer who owns the ticket,
#       RUNNER = document runner (Yasiru), SAQ_ANY = any SAQ team member
# ---------------------------------------------------------------------------
STAGES = {
    # Flow 2 - Draft done by Legal
    "LEGAL_DRAFT": dict(label="Legal to create draft agreement", role="LEGAL", tat=3, flow="LEGAL",
                        hint="Legal prepares the draft from the management sheet and submits the draft date."),
    "DRAFT_POOL": dict(label="Agreement received - SAQ pool", role="SAQ_ANY", tat=1, flow="LEGAL",
                       hint="Draft is in the SAQ pool. The SAQ officer who picks it handles it until the end."),
    "LL_CONFIRM": dict(label="Draft confirmation with Landlord", role="HANDLER", tat=10, flow="LEGAL",
                       hint="Confirm the draft with the landlord. If the landlord rejects, it goes back to Legal."),
    # Flow 1 - Draft done by LL
    "LL_DRAFT_TO_LEGAL": dict(label="Get LL draft & pass to Legal", role="HANDLER", tat=1, flow="LL",
                              hint="SAQ gets the draft from the landlord and passes it to Legal."),
    "LEGAL_REVIEW": dict(label="Legal to review LL draft", role="LEGAL", tat=3, flow="LL",
                         hint="Legal reviews the landlord's draft and submits the review date."),
    "PASS_TO_LL": dict(label="SAQ to pass reviewed draft to LL", role="HANDLER", tat=1, flow="LL",
                       hint="Send the Legal-reviewed draft back to the landlord."),
    "LL_PRINT_REVIEW": dict(label="LL will print and review", role="HANDLER", tat=5, flow="LL",
                            hint="Landlord prints and reviews. Follow up until the printed copy is ready."),
    # Common tail
    "PRINT_REQUEST": dict(label="Request Legal to print", role="RUNNER", tat=1, flow="BOTH",
                          hint="Only the document runner (Yasiru) requests Legal to print the agreement."),
    "COLLECT_PRINTED": dict(label="Collect printed agreement", role="RUNNER", tat=2, flow="BOTH",
                            hint="Runner collects the printed agreement, then chooses the signing route."),
    "VENDOR_HANDOVER": dict(label="Hand over to Vendor (Techno)", role="HANDLER", tat=2, flow="BOTH",
                            hint="Hand the printed agreement to the vendor Techno for landlord signature."),
    "VENDOR_SIGNING": dict(label="LL signing via Vendor (Techno)", role="HANDLER", tat=14, flow="BOTH",
                           hint="Vendor gets the landlord's signature within 14 days. SAQ monitors the vendor."),
    "COLLECT_SIGNED": dict(label="Collect signed agreement", role="RUNNER", tat=1, flow="BOTH",
                           hint="Runner (Yasiru) collects the signed agreement within 24 hours."),
    "DIRECT_SIGN": dict(label="Sign contract directly with LL", role="SAQ_ANY", tat=14, flow="BOTH",
                        hint="Any SAQ team member can get the landlord's signature directly."),
    "LEGAL_HANDOVER": dict(label="Hand over to Legal", role="HANDLER", tat=2, flow="BOTH",
                           hint="Hand the signed agreement over to Legal. This completes the ticket."),
    "COMPLETED": dict(label="Completed", role=None, tat=0, flow="BOTH", hint="Recorded in the master sheet."),
}

# stage -> list of (action_key, label, next_stage, style, needs_note)
ACTIONS = {
    "LEGAL_DRAFT": [("submit_draft", "Submit draft (draft submitted date)", "DRAFT_POOL", "primary", False)],
    "DRAFT_POOL": [("claim", "Pick from pool & handle", "LL_CONFIRM", "primary", False)],
    "LL_CONFIRM": [("ll_accept", "Landlord confirmed the draft", "PRINT_REQUEST", "primary", False),
                   ("ll_reject", "Landlord rejected - back to Legal", "LEGAL_DRAFT", "danger", True)],
    "LL_DRAFT_TO_LEGAL": [("passed_legal", "Draft passed to Legal", "LEGAL_REVIEW", "primary", False)],
    "LEGAL_REVIEW": [("review_done", "Submit review (review completed date)", "PASS_TO_LL", "primary", False)],
    "PASS_TO_LL": [("passed_ll", "Reviewed draft passed to LL", "LL_PRINT_REVIEW", "primary", False)],
    "LL_PRINT_REVIEW": [("ll_printed", "LL printed & reviewed", "COLLECT_PRINTED", "primary", False),
                        ("ll_reject2", "LL rejected - back to Legal review", "LL_DRAFT_TO_LEGAL", "danger", True)],
    "PRINT_REQUEST": [("print_requested", "Print requested from Legal", "COLLECT_PRINTED", "primary", False)],
    "COLLECT_PRINTED": [("to_vendor", "Collected - send via Vendor (Techno)", "VENDOR_HANDOVER", "primary", False),
                        ("direct", "Collected - sign directly with LL", "DIRECT_SIGN", "secondary", False)],
    "VENDOR_HANDOVER": [("vendor_handed", "Handed over to Techno", "VENDOR_SIGNING", "primary", False)],
    "VENDOR_SIGNING": [("vendor_signed", "Signed by LL (vendor returned)", "COLLECT_SIGNED", "primary", False)],
    "COLLECT_SIGNED": [("signed_collected", "Signed agreement collected", "LEGAL_HANDOVER", "primary", False)],
    "DIRECT_SIGN": [("direct_signed", "Signed directly by LL", "LEGAL_HANDOVER", "primary", False)],
    "LEGAL_HANDOVER": [("legal_handed", "Handed over to Legal - complete", "COMPLETED", "success", False)],
}

FLOW_LEGAL_PATH = ["MGMT_SHEET", "LEGAL_DRAFT", "DRAFT_POOL", "LL_CONFIRM", "PRINT_REQUEST", "COLLECT_PRINTED",
                   "SIGNING", "LEGAL_HANDOVER", "COMPLETED"]
FLOW_LL_PATH = ["MGMT_SHEET", "LL_DRAFT_TO_LEGAL", "LEGAL_REVIEW", "PASS_TO_LL", "LL_PRINT_REVIEW",
                "COLLECT_PRINTED", "SIGNING", "LEGAL_HANDOVER", "COMPLETED"]

FLOWS = {"LEGAL": "Draft done by Legal", "LL": "Draft done by LL (Landlord)"}

# ---------------------------------------------------------------------------
# DB
# ---------------------------------------------------------------------------
SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  dept TEXT NOT NULL,              -- ADMIN | SAQ | LEGAL
  password_hash TEXT NOT NULL,
  is_runner INTEGER NOT NULL DEFAULT 0,
  phone TEXT DEFAULT '',
  designation TEXT DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tickets(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT UNIQUE NOT NULL,
  flow TEXT NOT NULL,              -- LEGAL | LL
  site_id TEXT NOT NULL,
  site_name TEXT NOT NULL,
  agr_start TEXT NOT NULL,
  agr_end TEXT NOT NULL,
  received_on TEXT NOT NULL,       -- management sheet / LL draft received date
  remarks TEXT DEFAULT '',
  created_by INTEGER NOT NULL,
  handler_id INTEGER,
  stage TEXT NOT NULL,
  sign_route TEXT,                 -- VENDOR | DIRECT
  vendor TEXT,
  revisions INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TEXT NOT NULL,
  completed_on TEXT
);
CREATE TABLE IF NOT EXISTS stage_runs(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL,
  stage TEXT NOT NULL,
  started_on TEXT NOT NULL,
  due_on TEXT NOT NULL,
  tat INTEGER NOT NULL,
  ended_on TEXT,
  elapsed INTEGER,
  on_time INTEGER,
  actor_id INTEGER,
  owner_id INTEGER,
  outcome TEXT
);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL,
  user_id INTEGER,
  kind TEXT NOT NULL,
  stage TEXT,
  label TEXT,
  note TEXT DEFAULT '',
  action_date TEXT,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS holidays(date TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_runs_ticket ON stage_runs(ticket_id);
CREATE INDEX IF NOT EXISTS ix_events_ticket ON events(ticket_id);
"""


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys=ON")
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def now_sl():
    return datetime.now(SL_TZ)


def today_sl():
    return now_sl().date()


def init_db():
    db = sqlite3.connect(DB_PATH)
    db.executescript(SCHEMA)
    if not db.execute("SELECT 1 FROM users WHERE email=?", (ADMIN_EMAIL,)).fetchone():
        db.execute(
            "INSERT INTO users(email,name,dept,password_hash,designation,created_at) VALUES(?,?,?,?,?,?)",
            (ADMIN_EMAIL, "Harsha P (Admin)", "ADMIN", generate_password_hash(ADMIN_DEFAULT_PASSWORD),
             "System Administrator", now_sl().isoformat()))
    if not db.execute("SELECT 1 FROM settings WHERE key='holidays_seeded'").fetchone():
        db.executemany("INSERT OR IGNORE INTO holidays(date,name) VALUES(?,?)", seed_list())
        db.execute("INSERT INTO settings(key,value) VALUES('holidays_seeded','1')")
    db.commit()
    db.close()


# ---------------------------------------------------------------------------
# Working-day calendar (weekends + Sri Lankan public holidays excluded)
# ---------------------------------------------------------------------------
def holiday_set():
    if "hol" not in g:
        g.hol = {r["date"] for r in get_db().execute("SELECT date FROM holidays")}
    return g.hol


def tat_for(stage):
    row = get_db().execute("SELECT value FROM settings WHERE key=?", ("tat_" + stage,)).fetchone()
    return int(row["value"]) if row else STAGES[stage]["tat"]


def is_wd(d):
    return d.weekday() < 5 and d.isoformat() not in holiday_set()


def add_wd(d, n):
    x, c = d, 0
    while c < n:
        x += timedelta(days=1)
        if is_wd(x):
            c += 1
    return x


def wd_between(a, b):
    """Working days in (a, b]."""
    if b <= a:
        return 0
    c, x = 0, a
    while x < b:
        x += timedelta(days=1)
        if is_wd(x):
            c += 1
    return c


def pd(s):
    return date.fromisoformat(s) if s else None


# ---------------------------------------------------------------------------
# Auth helpers
# ---------------------------------------------------------------------------
def current_user():
    if "user" in g:
        return g.user
    uid = session.get("uid")
    g.user = None
    if uid:
        u = get_db().execute("SELECT * FROM users WHERE id=? AND active=1", (uid,)).fetchone()
        g.user = u
    return g.user


def login_required(fn):
    @wraps(fn)
    def w(*a, **k):
        if not current_user():
            return jsonify(error="Please sign in."), 401
        return fn(*a, **k)
    return w


def admin_required(fn):
    @wraps(fn)
    @login_required
    def w(*a, **k):
        if current_user()["dept"] != "ADMIN":
            return jsonify(error="Admin only."), 403
        return fn(*a, **k)
    return w


def is_admin(u):
    return u and u["dept"] == "ADMIN"


def is_saq(u):
    return u and (u["dept"] == "SAQ" or is_admin(u))


def user_public(u):
    return dict(id=u["id"], email=u["email"], name=u["name"], dept=u["dept"], is_runner=bool(u["is_runner"]),
                phone=u["phone"], designation=u["designation"], active=bool(u["active"]))


def any_runner_exists():
    return get_db().execute("SELECT 1 FROM users WHERE is_runner=1 AND active=1").fetchone() is not None


def can_act(u, t, stage):
    if not u or t["status"] != "OPEN" or stage != t["stage"]:
        return False
    if is_admin(u):
        return True
    role = STAGES[stage]["role"]
    if role == "LEGAL":
        return u["dept"] == "LEGAL"
    if role == "SAQ_ANY":
        return u["dept"] == "SAQ"
    if role == "HANDLER":
        return u["dept"] == "SAQ" and t["handler_id"] == u["id"]
    if role == "RUNNER":
        if u["dept"] != "SAQ":
            return False
        if any_runner_exists():
            return bool(u["is_runner"])
        return t["handler_id"] == u["id"]  # fallback when no runner configured
    return False


# ---------------------------------------------------------------------------
# Ticket serialisation with aging
# ---------------------------------------------------------------------------
_user_cache_key = "ucache"


def user_name(uid):
    if uid is None:
        return None
    cache = g.setdefault(_user_cache_key, {})
    if uid not in cache:
        r = get_db().execute("SELECT name FROM users WHERE id=?", (uid,)).fetchone()
        cache[uid] = r["name"] if r else "Unknown"
    return cache[uid]


def ticket_dict(t, run=None, detail=False):
    db = get_db()
    today = today_sl()
    if run is None and t["status"] == "OPEN":
        run = db.execute("SELECT * FROM stage_runs WHERE ticket_id=? AND ended_on IS NULL ORDER BY id DESC LIMIT 1",
                         (t["id"],)).fetchone()
    d = dict(id=t["id"], ref=t["ref"], flow=t["flow"], flow_label=FLOWS[t["flow"]], site_id=t["site_id"],
             site_name=t["site_name"], agr_start=t["agr_start"], agr_end=t["agr_end"], received_on=t["received_on"],
             remarks=t["remarks"], created_by=t["created_by"], created_by_name=user_name(t["created_by"]),
             handler_id=t["handler_id"], handler_name=user_name(t["handler_id"]), stage=t["stage"],
             stage_label=STAGES[t["stage"]]["label"], stage_role=STAGES[t["stage"]]["role"],
             sign_route=t["sign_route"], vendor=t["vendor"], revisions=t["revisions"], status=t["status"],
             created_at=t["created_at"], completed_on=t["completed_on"])
    opened = pd(t["received_on"])
    end = pd(t["completed_on"]) if t["completed_on"] else today
    d["total_age"] = wd_between(opened, end)
    d["calendar_age"] = (end - opened).days
    if run:
        started, due = pd(run["started_on"]), pd(run["due_on"])
        d["stage_started_on"] = run["started_on"]
        d["stage_due_on"] = run["due_on"]
        d["stage_tat"] = run["tat"]
        d["stage_age"] = wd_between(started, today)
        d["overdue"] = today > due
        d["days_left"] = wd_between(today, due) if due >= today else -wd_between(due, today)
        d["owner_id"] = run["owner_id"]
    if detail:
        u = current_user()
        d["runs"] = [dict(r) | dict(label=STAGES.get(r["stage"], {"label": "Management sheet sent to Legal"})["label"]
                     if r["stage"] in STAGES else "Management sheet sent to Legal",
                     actor_name=user_name(r["actor_id"]),
                     live_elapsed=(wd_between(pd(r["started_on"]), today) if not r["ended_on"] else r["elapsed"]))
                     for r in db.execute("SELECT * FROM stage_runs WHERE ticket_id=? ORDER BY id", (t["id"],))]
        d["events"] = [dict(e) | dict(user_name=user_name(e["user_id"]))
                       for e in db.execute("SELECT * FROM events WHERE ticket_id=? ORDER BY id DESC", (t["id"],))]
        d["actions"] = []
        if t["status"] == "OPEN" and can_act(u, t, t["stage"]):
            d["actions"] = [dict(key=a[0], label=a[1], next=a[2], style=a[3], needs_note=a[4])
                            for a in ACTIONS.get(t["stage"], [])]
        d["stage_hint"] = STAGES[t["stage"]]["hint"]
        d["path"] = FLOW_LEGAL_PATH if t["flow"] == "LEGAL" else FLOW_LL_PATH
    return d


def add_event(ticket_id, kind, label, note="", stage=None, action_date=None, user_id=None):
    get_db().execute(
        "INSERT INTO events(ticket_id,user_id,kind,stage,label,note,action_date,at) VALUES(?,?,?,?,?,?,?,?)",
        (ticket_id, user_id if user_id is not None else (current_user()["id"] if current_user() else None), kind,
         stage, label, note, action_date, now_sl().isoformat(timespec="seconds")))


def open_run(ticket_id, stage, start, owner_id):
    tat = tat_for(stage)
    get_db().execute("INSERT INTO stage_runs(ticket_id,stage,started_on,due_on,tat,owner_id) VALUES(?,?,?,?,?,?)",
                     (ticket_id, stage, start.isoformat(), add_wd(start, tat).isoformat(), tat, owner_id))


def stage_owner(t_handler, stage):
    role = STAGES[stage]["role"]
    return t_handler if role in ("HANDLER", "RUNNER") else None


# ---------------------------------------------------------------------------
# Routes - pages
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    return send_from_directory(os.path.join(BASE_DIR, "static"), "index.html")


@app.route("/healthz")
def healthz():
    return "ok"


# ---------------------------------------------------------------------------
# Auth API
# ---------------------------------------------------------------------------
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@app.post("/api/login")
def api_login():
    data = request.get_json(force=True, silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    u = get_db().execute("SELECT * FROM users WHERE lower(email)=?", (email,)).fetchone()
    if not u or not check_password_hash(u["password_hash"], data.get("password") or ""):
        return jsonify(error="Invalid email or password."), 401
    if not u["active"]:
        return jsonify(error="This account is disabled. Contact the administrator."), 403
    session.clear()
    session.permanent = True
    session["uid"] = u["id"]
    return jsonify(user=user_public(u))


@app.post("/api/logout")
def api_logout():
    session.clear()
    return jsonify(ok=True)


@app.post("/api/signup")
def api_signup():
    data = request.get_json(force=True, silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    dept = (data.get("dept") or "").strip().upper()
    pw = data.get("password") or ""
    if len(name) < 2:
        return jsonify(error="Please enter your full name."), 400
    if not EMAIL_RE.match(email):
        return jsonify(error="Please enter a valid email address."), 400
    if dept not in ("SAQ", "LEGAL"):
        return jsonify(error="Select your department (SAQ or Legal)."), 400
    if len(pw) < 4:
        return jsonify(error="Password must be at least 4 characters."), 400
    db = get_db()
    if db.execute("SELECT 1 FROM users WHERE lower(email)=?", (email,)).fetchone():
        return jsonify(error="An account with this email already exists."), 409
    cur = db.execute(
        "INSERT INTO users(email,name,dept,password_hash,designation,created_at) VALUES(?,?,?,?,?,?)",
        (email, name, dept, generate_password_hash(pw), (data.get("designation") or "").strip()[:80],
         now_sl().isoformat()))
    db.commit()
    session.clear()
    session.permanent = True
    session["uid"] = cur.lastrowid
    return jsonify(user=user_public(db.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()))


@app.get("/api/me")
def api_me():
    u = current_user()
    return jsonify(user=user_public(u) if u else None, server_time=now_sl().isoformat())


@app.put("/api/me")
@login_required
def api_me_update():
    """Users may only update their OWN profile."""
    u = current_user()
    data = request.get_json(force=True, silent=True) or {}
    name = (data.get("name") or u["name"]).strip()
    phone = (data.get("phone") or "").strip()[:30]
    designation = (data.get("designation") or "").strip()[:80]
    if len(name) < 2:
        return jsonify(error="Name is too short."), 400
    db = get_db()
    db.execute("UPDATE users SET name=?, phone=?, designation=? WHERE id=?", (name, phone, designation, u["id"]))
    if data.get("new_password"):
        if not check_password_hash(u["password_hash"], data.get("current_password") or ""):
            return jsonify(error="Current password is incorrect."), 400
        if len(data["new_password"]) < 4:
            return jsonify(error="New password must be at least 4 characters."), 400
        db.execute("UPDATE users SET password_hash=? WHERE id=?", (generate_password_hash(data["new_password"]), u["id"]))
    db.commit()
    return jsonify(user=user_public(db.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone()))


# ---------------------------------------------------------------------------
# Meta
# ---------------------------------------------------------------------------
@app.get("/api/meta")
@login_required
def api_meta():
    stages = {k: dict(v, tat=tat_for(k) if k != "COMPLETED" else 0) for k, v in STAGES.items()}
    hol = [dict(r) for r in get_db().execute("SELECT * FROM holidays ORDER BY date")]
    return jsonify(stages=stages, flows=FLOWS, holidays=hol, today=today_sl().isoformat(),
                   runner_configured=any_runner_exists())


@app.get("/api/workdays")
@login_required
def api_workdays():
    """Little calculator: due date for N working days from a date."""
    try:
        start = pd(request.args.get("from")) or today_sl()
        n = int(request.args.get("n", 1))
    except ValueError:
        return jsonify(error="Bad input"), 400
    n = max(0, min(n, 365))
    return jsonify(due=add_wd(start, n).isoformat())


# ---------------------------------------------------------------------------
# Tickets
# ---------------------------------------------------------------------------
def next_ref(db):
    y = today_sl().year
    n = db.execute("SELECT COUNT(*) c FROM tickets WHERE ref LIKE ?", (f"SAM-{y}-%",)).fetchone()["c"] + 1
    return f"SAM-{y}-{n:04d}"


@app.post("/api/tickets")
@login_required
def api_create_ticket():
    u = current_user()
    if not is_saq(u):
        return jsonify(error="Only SAQ officers can submit management sheets."), 403
    data = request.get_json(force=True, silent=True) or {}
    flow = (data.get("flow") or "").upper()
    site_id = (data.get("site_id") or "").strip().upper()
    site_name = (data.get("site_name") or "").strip()
    try:
        agr_start, agr_end = pd(data.get("agr_start")), pd(data.get("agr_end"))
        received = pd(data.get("received_on")) or today_sl()
    except ValueError:
        return jsonify(error="Invalid date."), 400
    if flow not in FLOWS:
        return jsonify(error="Select the request type."), 400
    if not site_id or not site_name:
        return jsonify(error="Site ID and Site Name are required."), 400
    if not agr_start or not agr_end:
        return jsonify(error="Agreement start and end dates are required."), 400
    if agr_end <= agr_start:
        return jsonify(error="Agreement end date must be after the start date."), 400
    today = today_sl()
    if received > today:
        return jsonify(error="Received date cannot be in the future."), 400
    db = get_db()
    dup = db.execute("SELECT ref FROM tickets WHERE site_id=? AND status='OPEN'", (site_id,)).fetchone()
    if dup:
        return jsonify(error=f"Site {site_id} already has an open ticket ({dup['ref']})."), 409
    first_stage = "LEGAL_DRAFT" if flow == "LEGAL" else "LL_DRAFT_TO_LEGAL"
    handler = None if flow == "LEGAL" else u["id"]
    ref = next_ref(db)
    cur = db.execute(
        """INSERT INTO tickets(ref,flow,site_id,site_name,agr_start,agr_end,received_on,remarks,created_by,handler_id,
           stage,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
        (ref, flow, site_id, site_name, agr_start.isoformat(), agr_end.isoformat(), received.isoformat(),
         (data.get("remarks") or "").strip()[:1000], u["id"], handler, first_stage, now_sl().isoformat()))
    tid = cur.lastrowid
    # Management sheet must reach Legal within 24h (1 working day) of being received
    elapsed = wd_between(received, today)
    db.execute("""INSERT INTO stage_runs(ticket_id,stage,started_on,due_on,tat,ended_on,elapsed,on_time,actor_id,owner_id,
                  outcome) VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
               (tid, "MGMT_SHEET", received.isoformat(), add_wd(received, 1).isoformat(), 1, today.isoformat(),
                elapsed, int(elapsed <= 1), u["id"], u["id"], "submitted"))
    open_run(tid, first_stage, today, stage_owner(handler, first_stage))
    add_event(tid, "created", f"{FLOWS[flow]} - management sheet submitted",
              note=(data.get("remarks") or "").strip()[:1000], stage="MGMT_SHEET", action_date=today.isoformat())
    db.commit()
    return jsonify(ticket=ticket_dict(db.execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone(), detail=True))


@app.get("/api/tickets")
@login_required
def api_list_tickets():
    u = current_user()
    scope = request.args.get("scope", "all")
    q = (request.args.get("q") or "").strip().upper()
    db = get_db()
    rows = db.execute("SELECT * FROM tickets ORDER BY id DESC").fetchall()
    out = []
    for t in rows:
        if scope == "mine":
            if not (t["handler_id"] == u["id"] or t["created_by"] == u["id"]):
                continue
        elif scope == "pool":
            if t["stage"] != "DRAFT_POOL":
                continue
        elif scope == "action":
            if t["status"] != "OPEN" or not can_act(u, t, t["stage"]):
                continue
        elif scope == "open":
            if t["status"] != "OPEN":
                continue
        elif scope == "vendor":
            if t["stage"] not in ("VENDOR_HANDOVER", "VENDOR_SIGNING"):
                continue
        elif scope == "completed":
            if t["status"] != "COMPLETED":
                continue
        if q and q not in t["site_id"].upper() and q not in t["site_name"].upper() and q not in t["ref"].upper():
            continue
        d = ticket_dict(t)
        d["can_act"] = t["status"] == "OPEN" and can_act(u, t, t["stage"])
        out.append(d)
    return jsonify(tickets=out)


@app.get("/api/tickets/<int:tid>")
@login_required
def api_get_ticket(tid):
    t = get_db().execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone()
    if not t:
        return jsonify(error="Ticket not found."), 404
    return jsonify(ticket=ticket_dict(t, detail=True))


@app.post("/api/tickets/<int:tid>/action")
@login_required
def api_ticket_action(tid):
    u = current_user()
    db = get_db()
    t = db.execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone()
    if not t:
        return jsonify(error="Ticket not found."), 404
    data = request.get_json(force=True, silent=True) or {}
    key = data.get("action")
    acts = {a[0]: a for a in ACTIONS.get(t["stage"], [])}
    if key not in acts:
        return jsonify(error="This action is not available at the current stage."), 400
    if not can_act(u, t, t["stage"]):
        role = STAGES[t["stage"]]["role"]
        msg = {"LEGAL": "Only the Legal team can complete this step.",
               "HANDLER": "Only the SAQ officer handling this ticket can complete this step.",
               "RUNNER": "Only the document runner (Yasiru) can complete this step.",
               "SAQ_ANY": "Only SAQ team members can complete this step."}.get(role, "Not allowed.")
        return jsonify(error=msg), 403
    _, label, nxt, _, needs_note = acts[key]
    if key == "submit_draft" and t["handler_id"]:
        # Re-draft after LL rejection goes straight back to the officer already handling the ticket
        nxt, label = "LL_CONFIRM", "Revised draft submitted - back to handling officer"
    note = (data.get("note") or "").strip()[:2000]
    if needs_note and not note:
        return jsonify(error="Please enter the reason / remarks."), 400
    run = db.execute("SELECT * FROM stage_runs WHERE ticket_id=? AND ended_on IS NULL ORDER BY id DESC LIMIT 1",
                     (tid,)).fetchone()
    today = today_sl()
    try:
        act_date = pd(data.get("date")) or today
    except ValueError:
        return jsonify(error="Invalid date."), 400
    if act_date > today:
        return jsonify(error="Date cannot be in the future."), 400
    if run and act_date < pd(run["started_on"]):
        return jsonify(error=f"Date cannot be before this stage started ({run['started_on']})."), 400
    handler = t["handler_id"]
    extra = {}
    if key == "claim":
        handler = u["id"] if not is_admin(u) else (data.get("handler_id") or u["id"])
        extra["handler_id"] = handler
    if key in ("ll_reject", "ll_reject2"):
        extra["revisions"] = t["revisions"] + 1
    if key == "to_vendor":
        extra["sign_route"] = "VENDOR"
        extra["vendor"] = "Techno"
    if key == "direct":
        extra["sign_route"] = "DIRECT"
    if run:
        elapsed = wd_between(pd(run["started_on"]), act_date)
        db.execute("UPDATE stage_runs SET ended_on=?, elapsed=?, on_time=?, actor_id=?, outcome=? WHERE id=?",
                   (act_date.isoformat(), elapsed, int(act_date <= pd(run["due_on"])), u["id"], key, run["id"]))
    extra["stage"] = nxt
    if nxt == "COMPLETED":
        extra["status"] = "COMPLETED"
        extra["completed_on"] = act_date.isoformat()
    else:
        open_run(tid, nxt, act_date, stage_owner(handler, nxt))
    sets = ", ".join(f"{k}=?" for k in extra)
    db.execute(f"UPDATE tickets SET {sets} WHERE id=?", (*extra.values(), tid))
    add_event(tid, "action", label, note=note, stage=t["stage"], action_date=act_date.isoformat())
    db.commit()
    return jsonify(ticket=ticket_dict(db.execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone(), detail=True))


@app.post("/api/tickets/<int:tid>/comment")
@login_required
def api_ticket_comment(tid):
    u = current_user()
    db = get_db()
    t = db.execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone()
    if not t:
        return jsonify(error="Ticket not found."), 404
    # Legal is read-only except on its own steps; SAQ handler / admin may add follow-up notes.
    if not (is_admin(u) or (u["dept"] == "SAQ") or can_act(u, t, t["stage"])):
        return jsonify(error="Legal has read-only access on this step."), 403
    note = ((request.get_json(force=True, silent=True) or {}).get("note") or "").strip()[:2000]
    if not note:
        return jsonify(error="Comment is empty."), 400
    kind = "followup" if t["stage"] in ("VENDOR_HANDOVER", "VENDOR_SIGNING") else "comment"
    add_event(tid, kind, "Vendor follow-up" if kind == "followup" else "Note", note=note, stage=t["stage"])
    db.commit()
    return jsonify(ticket=ticket_dict(t, detail=True))


# ---------------------------------------------------------------------------
# Dashboard / aging / notifications
# ---------------------------------------------------------------------------
@app.get("/api/dashboard")
@login_required
def api_dashboard():
    u = current_user()
    db = get_db()
    rows = db.execute("SELECT * FROM tickets").fetchall()
    open_t = [ticket_dict(t) for t in rows if t["status"] == "OPEN"]
    mine = [d for d in open_t if d["handler_id"] == u["id"] or d["created_by"] == u["id"]]
    action = [ticket_dict(t) for t in rows if t["status"] == "OPEN" and can_act(u, t, t["stage"])]
    by_stage = {}
    for d in open_t:
        by_stage[d["stage"]] = by_stage.get(d["stage"], 0) + 1
    today = today_sl()
    soon = []
    for t in rows:
        if t["status"] == "COMPLETED":
            days = (pd(t["agr_end"]) - today).days
            if days <= 180:
                soon.append(dict(id=t["id"], ref=t["ref"], site_id=t["site_id"], site_name=t["site_name"],
                                 agr_end=t["agr_end"], days=days))
    soon.sort(key=lambda x: x["days"])
    done_month = sum(1 for t in rows if t["completed_on"] and t["completed_on"][:7] == today.isoformat()[:7])
    upcoming_hol = [dict(r) for r in db.execute("SELECT * FROM holidays WHERE date>=? ORDER BY date LIMIT 4",
                                                (today.isoformat(),))]
    return jsonify(
        counts=dict(open=len(open_t), mine=len(mine), action=len(action),
                    pool=sum(1 for d in open_t if d["stage"] == "DRAFT_POOL"),
                    overdue=sum(1 for d in open_t if d.get("overdue")),
                    my_overdue=sum(1 for d in action if d.get("overdue")),
                    vendor=sum(1 for d in open_t if d["stage"] in ("VENDOR_HANDOVER", "VENDOR_SIGNING")),
                    completed=sum(1 for t in rows if t["status"] == "COMPLETED"), done_month=done_month),
        action=sorted(action, key=lambda d: d.get("days_left", 0))[:12],
        mine=sorted(mine, key=lambda d: -d.get("stage_age", 0))[:12],
        by_stage=by_stage, expiring=soon[:8], holidays=upcoming_hol,
        is_working_day=is_wd(today))


def aging_rows():
    db = get_db()
    users = db.execute("SELECT * FROM users WHERE active=1 ORDER BY dept, name").fetchall()
    tickets = [t for t in db.execute("SELECT * FROM tickets WHERE status='OPEN'")]
    tds = [(t, ticket_dict(t)) for t in tickets]
    out = []
    for us in users:
        if us["dept"] == "ADMIN":
            continue
        if us["dept"] == "LEGAL":
            pending = [d for t, d in tds if STAGES[t["stage"]]["role"] == "LEGAL"]
        else:
            pending = [d for t, d in tds if t["handler_id"] == us["id"] or
                       (us["is_runner"] and STAGES[t["stage"]]["role"] == "RUNNER")]
        ages = [d["stage_age"] for d in pending]
        b = dict(b0=0, b1=0, b2=0, b3=0)
        for a in ages:
            b["b0" if a <= 2 else "b1" if a <= 5 else "b2" if a <= 10 else "b3"] += 1
        done = db.execute("SELECT COUNT(*) c, SUM(on_time) ok, AVG(elapsed) av FROM stage_runs WHERE actor_id=? "
                          "AND ended_on IS NOT NULL AND stage!='MGMT_SHEET'", (us["id"],)).fetchone()
        out.append(dict(id=us["id"], name=us["name"], dept=us["dept"], is_runner=bool(us["is_runner"]),
                        open=len(pending), overdue=sum(1 for d in pending if d.get("overdue")),
                        avg_age=round(sum(ages) / len(ages), 1) if ages else 0, max_age=max(ages) if ages else 0,
                        oldest=max(pending, key=lambda d: d["stage_age"])["ref"] if pending else None,
                        buckets=b, steps_done=done["c"] or 0,
                        on_time_pct=round(100 * (done["ok"] or 0) / done["c"]) if done["c"] else None,
                        avg_step=round(done["av"], 1) if done["av"] is not None else None))
    return out


@app.get("/api/aging")
@login_required
def api_aging():
    return jsonify(users=aging_rows())


@app.get("/api/notifications")
@login_required
def api_notifications():
    u = current_user()
    db = get_db()
    if is_admin(u):
        ev = db.execute("SELECT e.*, t.ref, t.site_id FROM events e JOIN tickets t ON t.id=e.ticket_id "
                        "ORDER BY e.id DESC LIMIT 25").fetchall()
    elif u["dept"] == "LEGAL":
        ev = db.execute("SELECT e.*, t.ref, t.site_id FROM events e JOIN tickets t ON t.id=e.ticket_id "
                        "WHERE t.stage IN ('LEGAL_DRAFT','LEGAL_REVIEW') OR e.user_id=? OR e.stage IN "
                        "('LEGAL_DRAFT','LEGAL_REVIEW','LL_CONFIRM','LL_PRINT_REVIEW','LEGAL_HANDOVER') "
                        "ORDER BY e.id DESC LIMIT 25", (u["id"],)).fetchall()
    else:
        ev = db.execute("SELECT e.*, t.ref, t.site_id FROM events e JOIN tickets t ON t.id=e.ticket_id "
                        "WHERE t.handler_id=? OR t.created_by=? OR t.stage='DRAFT_POOL' "
                        "ORDER BY e.id DESC LIMIT 25", (u["id"], u["id"])).fetchall()
    return jsonify(items=[dict(e) | dict(user_name=user_name(e["user_id"])) for e in ev])


# ---------------------------------------------------------------------------
# Master sheet
# ---------------------------------------------------------------------------
def master_rows():
    db = get_db()
    rows = db.execute("SELECT * FROM tickets WHERE status='COMPLETED' ORDER BY completed_on DESC").fetchall()
    out = []
    for t in rows:
        runs = db.execute("SELECT stage, ended_on FROM stage_runs WHERE ticket_id=?", (t["id"],)).fetchall()
        rmap = {r["stage"]: r["ended_on"] for r in runs}
        out.append(dict(ref=t["ref"], site_id=t["site_id"], site_name=t["site_name"], flow=FLOWS[t["flow"]],
                        agr_start=t["agr_start"], agr_end=t["agr_end"], received_on=t["received_on"],
                        draft_on=rmap.get("LEGAL_DRAFT") or rmap.get("LEGAL_REVIEW"),
                        sign_route=("Vendor (Techno)" if t["sign_route"] == "VENDOR" else
                                    "Direct with LL" if t["sign_route"] == "DIRECT" else ""),
                        handler=user_name(t["handler_id"]), requested_by=user_name(t["created_by"]),
                        revisions=t["revisions"], completed_on=t["completed_on"],
                        working_days=wd_between(pd(t["received_on"]), pd(t["completed_on"]))))
    return out


@app.get("/api/master")
@login_required
def api_master():
    return jsonify(rows=master_rows(), can_download=is_saq(current_user()))


@app.get("/api/master.xlsx")
@login_required
def api_master_xlsx():
    if not is_saq(current_user()):
        return jsonify(error="Only SAQ team members can download the master sheet."), 403
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = "Agreement Master"
    head = ["Ticket Ref", "Site ID", "Site Name", "Process", "Agreement Start", "Agreement End",
            "Mgmt Sheet / Draft Received", "Draft / Review Date", "Signing Route", "SAQ Handler", "Requested By",
            "LL Rejections", "Completed On", "Total Working Days"]
    ws.append(["Site Agreement Management - Agreement Master Sheet"])
    ws.append([f"Generated {now_sl().strftime('%Y-%m-%d %H:%M')} (Asia/Colombo) by {current_user()['name']}"])
    ws.append([])
    ws.append(head)
    ws["A1"].font = Font(bold=True, size=14, color="0F766E")
    ws["A2"].font = Font(italic=True, color="64748B")
    fill = PatternFill("solid", fgColor="0F766E")
    for c in ws[4]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = fill
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    keys = ["ref", "site_id", "site_name", "flow", "agr_start", "agr_end", "received_on", "draft_on", "sign_route",
            "handler", "requested_by", "revisions", "completed_on", "working_days"]
    for r in master_rows():
        ws.append([date.fromisoformat(r[k]) if k in ("agr_start", "agr_end", "received_on", "draft_on",
                                                     "completed_on") and r[k] else r[k] for k in keys])
    for i, w in enumerate([16, 12, 28, 24, 15, 15, 18, 16, 18, 22, 22, 12, 15, 14], 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for row in ws.iter_rows(min_row=5):
        for c in row:
            if isinstance(c.value, date):
                c.number_format = "yyyy-mm-dd"
    ws.freeze_panes = "A5"
    if ws.max_row >= 5:
        ws.auto_filter.ref = f"A4:{get_column_letter(len(head))}{ws.max_row}"
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return send_file(buf, as_attachment=True,
                     download_name=f"Agreement_Master_{today_sl().isoformat()}.xlsx",
                     mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


# ---------------------------------------------------------------------------
# Admin: insights, users, holidays, TAT settings
# ---------------------------------------------------------------------------
@app.get("/api/insights")
@admin_required
def api_insights():
    db = get_db()
    tickets = db.execute("SELECT * FROM tickets").fetchall()
    stage_stats = []
    for k in ["MGMT_SHEET"] + [s for s in STAGES if s != "COMPLETED"]:
        r = db.execute("SELECT COUNT(*) c, AVG(elapsed) av, SUM(on_time) ok, MAX(elapsed) mx FROM stage_runs "
                       "WHERE stage=? AND ended_on IS NOT NULL", (k,)).fetchone()
        open_c = db.execute("SELECT COUNT(*) c FROM stage_runs WHERE stage=? AND ended_on IS NULL", (k,)).fetchone()["c"]
        stage_stats.append(dict(stage=k, label=STAGES[k]["label"] if k in STAGES else "Mgmt sheet sent to Legal",
                                tat=tat_for(k) if k in STAGES else 1, done=r["c"],
                                avg=round(r["av"], 1) if r["av"] is not None else None,
                                on_time=round(100 * (r["ok"] or 0) / r["c"]) if r["c"] else None,
                                max=r["mx"], open=open_c))
    months = {}
    for t in tickets:
        m = t["received_on"][:7]
        months.setdefault(m, dict(created=0, completed=0))["created"] += 1
        if t["completed_on"]:
            months.setdefault(t["completed_on"][:7], dict(created=0, completed=0))["completed"] += 1
    done = [t for t in tickets if t["status"] == "COMPLETED"]
    cycle = [wd_between(pd(t["received_on"]), pd(t["completed_on"])) for t in done]
    runs_all = db.execute("SELECT COUNT(*) c, SUM(on_time) ok FROM stage_runs WHERE ended_on IS NOT NULL").fetchone()
    open_t = [ticket_dict(t) for t in tickets if t["status"] == "OPEN"]
    oldest = sorted(open_t, key=lambda d: -d["total_age"])[:8]
    return jsonify(
        kpi=dict(total=len(tickets), open=len(open_t), completed=len(done),
                 overdue=sum(1 for d in open_t if d.get("overdue")),
                 avg_cycle=round(sum(cycle) / len(cycle), 1) if cycle else None,
                 best_cycle=min(cycle) if cycle else None,
                 on_time=round(100 * (runs_all["ok"] or 0) / runs_all["c"]) if runs_all["c"] else None,
                 rejections=sum(t["revisions"] for t in tickets),
                 legal_flow=sum(1 for t in tickets if t["flow"] == "LEGAL"),
                 ll_flow=sum(1 for t in tickets if t["flow"] == "LL"),
                 vendor_route=sum(1 for t in tickets if t["sign_route"] == "VENDOR"),
                 direct_route=sum(1 for t in tickets if t["sign_route"] == "DIRECT")),
        stages=stage_stats, months=[dict(month=k, **v) for k, v in sorted(months.items())][-12:],
        people=aging_rows(), oldest=oldest)


@app.get("/api/admin/users")
@admin_required
def api_admin_users():
    rows = get_db().execute("SELECT * FROM users ORDER BY dept, name").fetchall()
    return jsonify(users=[user_public(r) | dict(created_at=r["created_at"]) for r in rows])


@app.put("/api/admin/users/<int:uid>")
@admin_required
def api_admin_user_update(uid):
    """Admin can only change access flags (runner / active / department) - not personal details."""
    db = get_db()
    u = db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    if not u:
        return jsonify(error="User not found."), 404
    if u["email"] == ADMIN_EMAIL:
        return jsonify(error="The default admin account cannot be changed here."), 400
    data = request.get_json(force=True, silent=True) or {}
    if "is_runner" in data:
        db.execute("UPDATE users SET is_runner=? WHERE id=?", (int(bool(data["is_runner"])), uid))
    if "active" in data:
        db.execute("UPDATE users SET active=? WHERE id=?", (int(bool(data["active"])), uid))
    if data.get("dept") in ("SAQ", "LEGAL"):
        db.execute("UPDATE users SET dept=? WHERE id=?", (data["dept"], uid))
    if data.get("reset_password"):
        if len(data["reset_password"]) < 4:
            return jsonify(error="Password must be at least 4 characters."), 400
        db.execute("UPDATE users SET password_hash=? WHERE id=?",
                   (generate_password_hash(data["reset_password"]), uid))
    db.commit()
    return jsonify(user=user_public(db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()))


@app.post("/api/admin/tickets/<int:tid>/reassign")
@admin_required
def api_admin_reassign(tid):
    db = get_db()
    t = db.execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone()
    data = request.get_json(force=True, silent=True) or {}
    nu = db.execute("SELECT * FROM users WHERE id=? AND dept='SAQ' AND active=1", (data.get("handler_id"),)).fetchone()
    if not t or not nu:
        return jsonify(error="Ticket or SAQ officer not found."), 404
    db.execute("UPDATE tickets SET handler_id=? WHERE id=?", (nu["id"], tid))
    db.execute("UPDATE stage_runs SET owner_id=? WHERE ticket_id=? AND ended_on IS NULL AND owner_id IS NOT NULL",
               (nu["id"], tid))
    add_event(tid, "reassign", f"Reassigned to {nu['name']}", note=(data.get("note") or "")[:500], stage=t["stage"])
    db.commit()
    return jsonify(ticket=ticket_dict(db.execute("SELECT * FROM tickets WHERE id=?", (tid,)).fetchone(), detail=True))


@app.post("/api/admin/holidays")
@admin_required
def api_add_holiday():
    data = request.get_json(force=True, silent=True) or {}
    try:
        d = pd(data.get("date"))
    except ValueError:
        d = None
    name = (data.get("name") or "").strip()
    if not d or not name:
        return jsonify(error="Date and name are required."), 400
    db = get_db()
    db.execute("INSERT OR REPLACE INTO holidays(date,name) VALUES(?,?)", (d.isoformat(), name[:100]))
    db.commit()
    return jsonify(ok=True)


@app.delete("/api/admin/holidays/<d>")
@admin_required
def api_del_holiday(d):
    db = get_db()
    db.execute("DELETE FROM holidays WHERE date=?", (d,))
    db.commit()
    return jsonify(ok=True)


@app.put("/api/admin/tat")
@admin_required
def api_set_tat():
    data = request.get_json(force=True, silent=True) or {}
    db = get_db()
    for k, v in data.items():
        if k in STAGES and k != "COMPLETED":
            try:
                n = int(v)
            except (TypeError, ValueError):
                continue
            if 0 < n <= 60:
                db.execute("INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)", ("tat_" + k, str(n)))
    db.commit()
    return jsonify(ok=True)


@app.get("/api/admin/export.xlsx")
@admin_required
def api_admin_export():
    """Full ticket + stage log export for admin records."""
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill

    db = get_db()
    wb = Workbook()
    ws = wb.active
    ws.title = "Tickets"
    head = ["Ref", "Process", "Site ID", "Site Name", "Agr Start", "Agr End", "Received", "Stage", "Status",
            "Handler", "Requested By", "LL Rejections", "Working-day age", "Completed On"]
    ws.append(head)
    for t in db.execute("SELECT * FROM tickets ORDER BY id"):
        d = ticket_dict(t)
        ws.append([d["ref"], d["flow_label"], d["site_id"], d["site_name"], d["agr_start"], d["agr_end"],
                   d["received_on"], d["stage_label"], d["status"], d["handler_name"], d["created_by_name"],
                   d["revisions"], d["total_age"], d["completed_on"]])
    ws2 = wb.create_sheet("Stage Log")
    ws2.append(["Ref", "Stage", "Started", "Due", "TAT (wd)", "Ended", "Elapsed (wd)", "On time", "Done by",
                "Outcome"])
    for r in db.execute("SELECT r.*, t.ref FROM stage_runs r JOIN tickets t ON t.id=r.ticket_id ORDER BY r.id"):
        ws2.append([r["ref"], STAGES[r["stage"]]["label"] if r["stage"] in STAGES else "Mgmt sheet sent to Legal",
                    r["started_on"], r["due_on"], r["tat"], r["ended_on"], r["elapsed"],
                    "" if r["on_time"] is None else ("Yes" if r["on_time"] else "No"), user_name(r["actor_id"]),
                    r["outcome"]])
    for s in (ws, ws2):
        for c in s[1]:
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = PatternFill("solid", fgColor="0F766E")
        for col in s.columns:
            s.column_dimensions[col[0].column_letter].width = 18
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return send_file(buf, as_attachment=True, download_name=f"SAM_Full_Export_{today_sl().isoformat()}.xlsx",
                     mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


init_db()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=os.environ.get("FLASK_DEBUG") == "1")
