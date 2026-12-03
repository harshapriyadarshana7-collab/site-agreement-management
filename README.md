# Site Agreement Management

A ticketing system for landlord (LL) agreements between the **SAQ** and **Legal** teams. Each site gets one ticket that runs from the management sheet to the signed agreement being handed over to Legal. Every stage is tracked against a TAT counted in **working days**: Saturdays, Sundays and Sri Lankan public holidays (including Poya days) don't count.

## Run it locally

```powershell
py -m pip install -r requirements.txt
py app.py                      # dev server  -> http://localhost:5000
py run_server.py               # production server on Windows (waitress) -> http://<pc-name>:8000
```

Default admin: **harshap@hutchison.lk / 1234**. Change this password from *My profile* once you're live.

To try the system with sample data (5 demo users, 16 tickets), use the separate `data-demo` folder:

```powershell
py seed_demo.py
$env:DATA_DIR="data-demo"; py app.py
```

The demo users are `pumuditha@demo.lk`, `anjela@demo.lk`, `tharaka@demo.lk`, `yasiru@demo.lk` (runner) and `nadeesha@demo.lk` (Legal). Their password is `1234`.

## Put it online

All data lives in a single SQLite file, `DATA_DIR/sam.db`, so the host needs **persistent storage**.

* **Render**: push this folder to a Git repo, then create a new **Blueprint** from it. `render.yaml` sets up the web service with a 1 GB persistent disk, a generated `SECRET_KEY` and secure cookies.
* **Docker** (any VM or cloud): `docker build -t sam . && docker run -d -p 80:8000 -v sam-data:/data -e COOKIE_SECURE=1 -e SECRET_KEY=<long-random> sam`
* **Office server (Windows)**: run `py run_server.py`, then open port 8000 in the firewall.

Back up `sam.db` regularly. Copying the file is enough.

## Roles

| Who | Can do |
|---|---|
| **Admin** (default account) | Everything, including **Insights** (admin only), user access flags (runner, active, department), the holiday calendar, stage TATs, reassigning tickets and the full Excel export |
| **SAQ** | Submit management sheets, pick drafts from the pool, handle their own tickets to the end, monitor the vendor (Techno), download the master sheet |
| **SAQ runner (Yasiru)** | The print request, collecting printed copies and collecting signed copies. The admin turns this on with the *Runner* switch |
| **Legal** | Create drafts (submit the *draft submitted date*) and review LL drafts. Everything else is read-only |
| **Techno (vendor)** | No login. SAQ records the handover, adds follow-up notes and confirms signing |

Ticket details are locked once a ticket is submitted. Users can only edit their own profile.

## Workflow (from the block diagram)

**2. Draft done by Legal:** management sheet to Legal (24 h) → Legal draft (3 wd) → **SAQ draft pool** → the officer who picks it up handles it to the end → LL confirmation (10 wd; if the LL rejects, it goes back to Legal and then returns to the same officer) → request Legal to print (runner, 1 wd) → collect the printed copy (runner, 2 wd) → **either** vendor handover (2 wd) → LL signs via Techno (14 wd) → collect the signed copy (runner, 1 wd) **or** sign directly with the LL (any SAQ member, 14 wd) → hand over to Legal (2 wd) → **master sheet**.

**1. Draft done by LL:** get the LL draft and pass it to Legal → Legal review → pass back to the LL → LL prints and reviews → joins the flow above at *collect printed agreement*.

The admin can change any TAT under *Admin settings*.

## Holidays

Public holidays for 2026 and 2027 are pre-loaded from the published Sri Lankan calendar. Some 2027 Muslim holidays are marked *tentative* because their dates depend on the moon sighting. Add special holidays or correct dates under **Admin settings → Sri Lankan public holidays**.
