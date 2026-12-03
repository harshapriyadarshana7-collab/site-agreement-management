"""
Fill a DEMO database with sample users and tickets so you can explore the system.

    py seed_demo.py            -> writes to ./data-demo/sam.db
    set DATA_DIR=data-demo & py app.py   (PowerShell: $env:DATA_DIR="data-demo"; py app.py)

Demo users (password 1234): pumuditha@demo.lk, anjela@demo.lk, tharaka@demo.lk, yasiru@demo.lk (runner),
nadeesha@demo.lk (Legal). Never point this at your production DATA_DIR.
"""
import os
import random
import sys
from datetime import date, timedelta

os.environ.setdefault("DATA_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "data-demo"))
if os.path.exists(os.path.join(os.environ["DATA_DIR"], "sam.db")) and "--force" not in sys.argv:
    sys.exit("Demo DB already exists. Delete data-demo/sam.db or pass --force.")

import app as A  # noqa: E402

random.seed(7)
FAKE = {"d": date.today()}
A.today_sl = lambda: FAKE["d"]

c = A.app.test_client()
USERS = [("Pumuditha Jayasinghe", "pumuditha@demo.lk", "SAQ"), ("Anjela Fernando", "anjela@demo.lk", "SAQ"),
         ("Tharaka Silva", "tharaka@demo.lk", "SAQ"), ("Yasiru Perera", "yasiru@demo.lk", "SAQ"),
         ("Nadeesha Wickramasinghe", "nadeesha@demo.lk", "LEGAL")]
for n, e, d in USERS:
    c.post("/api/signup", json=dict(name=n, email=e, dept=d, password="1234"))
c.post("/api/logout")


def login(email, pw="1234"):
    c.post("/api/logout")
    r = c.post("/api/login", json=dict(email=email, password=pw))
    assert r.status_code == 200, r.json


login(A.ADMIN_EMAIL, "1234")
uid = {u["email"]: u["id"] for u in c.get("/api/admin/users").json["users"]}
c.put(f"/api/admin/users/{uid['yasiru@demo.lk']}", json=dict(is_runner=True))

SITES = [("CMB0112", "Kollupitiya Rooftop"), ("KDY0457", "Peradeniya Junction"), ("GAL0210", "Galle Fort Tower"),
         ("NEG0333", "Negombo Beach Rd"), ("JAF0099", "Jaffna Town Hall"), ("KUR0761", "Kurunegala Clock Tower"),
         ("MTR0145", "Matara Uyanwatta"), ("ANU0520", "Anuradhapura New Town"), ("BAD0302", "Badulla Muthiyangana"),
         ("TRI0418", "Trinco Harbour View"), ("RAT0084", "Ratnapura Gem Mkt"), ("HMB0277", "Hambantota Port Rd"),
         ("CMB0890", "Rajagiriya Flyover"), ("GAM0611", "Gampaha Station"), ("KEG0190", "Kegalle Bypass"),
         ("NUW0035", "Nuwara Eliya Gregory")]
SAQ = ["pumuditha@demo.lk", "anjela@demo.lk", "tharaka@demo.lk"]


def act(tid, who, action, note=""):
    login(who)
    r = c.post(f"/api/tickets/{tid}/action", json=dict(action=action, date=FAKE["d"].isoformat(), note=note))
    assert r.status_code == 200, (action, r.json)


def step(n):
    """move the fake clock forward n working days"""
    with A.app.app_context():
        FAKE["d"] = A.add_wd(FAKE["d"], n)
    if FAKE["d"] > date.today():
        raise StopIteration


start = date.today() - timedelta(days=150)
for i, (sid, sname) in enumerate(SITES):
    FAKE["d"] = start + timedelta(days=i * 9)
    with A.app.app_context():
        while not A.is_wd(FAKE["d"]):
            FAKE["d"] += timedelta(days=1)
    officer = SAQ[i % 3]
    flow = "LL" if i % 4 == 3 else "LEGAL"
    login(officer)
    s = FAKE["d"] + timedelta(days=random.randint(10, 60))
    r = c.post("/api/tickets", json=dict(flow=flow, site_id=sid, site_name=sname, agr_start=s.isoformat(),
                                         agr_end=(s + timedelta(days=365 * random.choice([1, 2, 3, 5]))).isoformat(),
                                         received_on=(FAKE["d"] - timedelta(days=random.choice([0, 0, 1, 3]))).isoformat()))
    assert r.status_code == 200, r.json
    tid = r.json["ticket"]["id"]
    depth = 99 if i < 9 else random.randint(0, 6)  # first 9 finish, rest stop mid-way
    try:
        if flow == "LEGAL":
            if depth < 1: raise StopIteration
            step(random.randint(1, 5)); act(tid, "nadeesha@demo.lk", "submit_draft")
            if depth < 2: raise StopIteration
            step(random.randint(0, 2)); act(tid, officer, "claim")
            if i % 5 == 1:
                step(random.randint(3, 8)); act(tid, officer, "ll_reject", "Landlord wants rent escalation clause changed to 10% every 3 years.")
                step(random.randint(1, 4)); act(tid, "nadeesha@demo.lk", "submit_draft")
            if depth < 3: raise StopIteration
            step(random.randint(4, 13)); act(tid, officer, "ll_accept")
        else:
            if depth < 1: raise StopIteration
            step(random.randint(0, 2)); act(tid, officer, "passed_legal")
            if depth < 2: raise StopIteration
            step(random.randint(1, 4)); act(tid, "nadeesha@demo.lk", "review_done")
            step(1); act(tid, officer, "passed_ll")
            if depth < 3: raise StopIteration
            step(random.randint(2, 7)); act(tid, officer, "ll_printed")
        if flow == "LEGAL":
            if depth < 4: raise StopIteration
            step(random.randint(0, 2)); act(tid, "yasiru@demo.lk", "print_requested")
        if depth < 5: raise StopIteration
        step(random.randint(1, 3))
        vendor = i % 3 != 2
        act(tid, "yasiru@demo.lk", "to_vendor" if vendor else "direct")
        if depth < 6: raise StopIteration
        if vendor:
            step(random.randint(1, 3)); act(tid, officer, "vendor_handed")
            step(random.randint(7, 17)); act(tid, officer, "vendor_signed")
            step(random.randint(0, 2)); act(tid, "yasiru@demo.lk", "signed_collected")
        else:
            step(random.randint(5, 15)); act(tid, "tharaka@demo.lk", "direct_signed")
        step(random.randint(1, 3)); act(tid, officer, "legal_handed")
    except StopIteration:
        pass
    except AssertionError as e:
        # action date would be in the (real) future - leave ticket where it is
        if "future" not in str(e):
            print("warn", sid, e)

print("Demo data ready in", os.environ["DATA_DIR"])
