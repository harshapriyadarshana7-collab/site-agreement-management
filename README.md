# Site Agreement Management

A ticketing system for landlord (LL) agreements between the **SAQ** and **Legal** teams. Each site gets one ticket that runs from the management sheet to the signed agreement being handed over to Legal. Every stage is tracked against a TAT counted in **working days**: Saturdays, Sundays and Sri Lankan public holidays (including Poya days) don't count.

It is set up the same way as HUTCH BO:

* The app is static files hosted on **GitHub Pages**. A **GitHub Action** builds and deploys it on every push to `main`.
* The shared database, logins and live updates run on **Supabase** (Postgres, Auth and Realtime).
* Until Supabase is connected, the app runs in **demo mode**: data is stored only in that browser.

**Live:** https://harshapriyadarshana7-collab.github.io/site-agreement-management/
(Supabase project `site-agreement-management` in the HUTCH BO organisation, region Mumbai.)

## Go live (how it was set up)

### 1. Database (Supabase, free tier)
1. At supabase.com, create a **new project**. Singapore is the closest region to Sri Lanka. All tables are prefixed `sam_`, so an existing project works too.
2. Go to **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. Then do the same with [`supabase/002_renewal_ownership.sql`](supabase/002_renewal_ownership.sql) (Agreement Renewal and Ownership Change), [`supabase/003_master_data.sql`](supabase/003_master_data.sql) (master data) and [`supabase/004_approval_newsite_legal.sql`](supabase/004_approval_newsite_legal.sql) (New Site, management approval, Legal registration steps, Agreement Renewal Data Base).
3. Go to **Authentication → Sign In / Providers → Email** and turn **Confirm email** OFF.
4. Go to **Project Settings → API** and copy the **Project URL** and the **anon public** key.

### 2. Publish (GitHub)
1. Open repository **Settings → Secrets and variables → Actions** and add the secrets `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Alternatively, put the two values in `assets/config.js`. The anon key is designed to be public; the database rules decide what each person can do.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Push to `main`, or run **Actions → Build and deploy → Run workflow**.
4. Open `https://<you>.github.io/site-agreement-management/` and sign in as **harshap@hutchison.lk / 1234**. The admin account creates itself on that first sign-in. Then change the password under **My profile**.

## Roles

| Who | Can do |
|---|---|
| **Admin** (harshap@hutchison.lk) | Everything, including **Insights** (admin only), user access flags (runner, active, department), the holiday calendar, stage TATs, reassigning tickets and the full Excel export |
| **SAQ** | Submit management sheets, pick drafts from the pool, handle their own tickets to the end, monitor the vendor (Techno), download the master sheet |
| **SAQ runner (Yasiru)** | The print request, collecting printed copies and collecting signed copies. The admin turns this on with the *Runner* switch |
| **Legal** | Create drafts (submit the *draft submitted date*) and review LL drafts. Everything else is read-only |
| **Techno (vendor)** | No login. SAQ records the handover, adds follow-up notes and confirms signing |

People sign up with their email address and choose their department. Ticket details are locked once a ticket is submitted, and users can only edit their own profile. Every change goes through a database function that checks the caller's department and role, so the browser cannot write to the tables directly.

## Master data (Agreement list)

The **Master data** page holds the company's site and agreement list. It uses the same layout as the *Master data (Agreement list)* workbook: sheets **Main** and **Sub**, with the headers Agreement ID, Site ID, Site Name, Tower Owner / Other Party, Land Owner, Site Address, Site Status, Category, Agreement Start/End Date, Start/End Quarter and Type.

* **Import Excel** (admin only) replaces the whole master with the chosen workbook.
* **Export Excel** (SAQ and admin) downloads it in the same layout, ready to re-import.
* **Autofill:** on every new request, typing a Site ID fills the Site Name, and typing a Site Name fills the Site ID. The current agreement and any sub-agreements are shown. If several sites share a name, you pick one.
* **New agreement dates** are entered during the process: on the new request, at the datasheet step, or with *Set new agreement dates* on the ticket. A ticket can't be completed without them. On completion they are written to the site's Main row, with the quarters calculated automatically. A site that isn't in the master yet is added with the next AG number. Reverting the completion restores the previous row.

The workbook contains company data. Keep it out of this public repository: `*.xlsx` is git-ignored. The data is stored only in Supabase, behind the login.

## Datasheet PDF, management approval and Legal steps

* **Agreement Renewal Data Base** (admin: *Master data → Import Renewal Data Base*): only the **New DB** sheet (latest datasheet per site) and the **Revenue and opex** sheet are read. When a datasheet is created, the form is filled from the master data, that site's last datasheet and its revenue and opex. The **Download datasheet PDF** button produces the layout of the sample data sheet.
* **Datasheet form:** the tower is entered as *height (m)* + *tower type* from a list (GF_Tower, GF_Pole, RT_Tower, RT_Pole, Wallmount, COW, Tripod_Tower, Monopole, IBS, or Other); Wallmount and IBS have no height. The site owner's name falls back to the master's Land Owner. If the site has no row in the renewal data base, the latest datasheet made in this system for that site fills the form. The proposed side has a labelled **1st / Adv Payment- WHT impact** field, which also appears on the PDF. The PDF signature boxes are tall enough for an e-signature and still fit on one A4 page.
* **Revenue & opex** can also be imported on its own: an Excel file with *Site ID*, *Revenue* (or Net Total), *Sharing income* and *Opex* columns. Each import replaces only what the file contains. Apply [`supabase/005_datasheet_feedback.sql`](supabase/005_datasheet_feedback.sql), which also lets rows whose applied date is text (e.g. "In Pro") import.
* **Management approval** is done by email. The SAQ officer records either *Approval obtained*, which sends the management sheet to Legal, or *Not approved*, which needs a reason and sends the case back to the start.
* **New Site** uses the Renewal path. Responsible officers are shown as guidance: Renewal is Chamika & Pumuditha, New Site is Tharaka & Pumuditha.
* **After handover to Legal:** stamp duty from Finance and the Hutch signature (in parallel, by Legal), then send to registration, then hand the registered copy to SAQ (Legal), then send the LL's copy (SAQ). That completes the ticket and updates the master. Default TATs (admin can change them): approval 3, stamp & signature 5, registration 2, registered copy 20, LL's copy 2 working days.

## Workflow (from the block diagram)

**Before the agreement (existing sites).** The SAQ officer who opens the case handles it to the end. Documents are collected by the DOC runner.
* **Agreement Renewal:** contact the LL and make the initial offer (consent letter). If the LL accepts, go straight to collecting documents. If the LL rejects, negotiate, then finalize the agreement and rental details, then collect documents. Finally, create the datasheet.
* **Ownership Change:** the LL sends a termination notice and the case proceeds with the existing terms. Collect documents; if the new LL demands a rent revision, negotiate first. Finally, create the datasheet.
* **Create datasheet:** records the agreement dates, monthly rent and how the draft is prepared. This sends the management sheet to Legal the same day and starts the process below. After Legal's draft, the ticket goes straight back to the same officer, not the pool.

The TATs for these steps are defaults (contact 5, negotiation 10, finalize 3, documents 3, proceed 3, datasheet 2 working days), because the diagram doesn't give them. The admin can change them under *Admin settings*.

**2. Draft done by Legal:** management sheet to Legal (24 h) → Legal draft (3 wd) → **SAQ draft pool** → the officer who picks it up handles it to the end → LL confirmation (10 wd; if the LL rejects, it goes back to Legal and then returns to the same officer) → request Legal to print (runner, 1 wd) → collect the printed copy (runner, 2 wd) → **either** vendor handover (2 wd) → LL signs via Techno (14 wd) → collect the signed copy (runner, 1 wd) **or** sign directly with the LL (any SAQ member, 14 wd) → hand over to Legal (2 wd) → **master sheet** (Excel download for SAQ).

**1. Draft done by LL:** get the LL draft and pass it to Legal → Legal review → pass back to the LL → LL prints and reviews → joins the flow above at *collect printed agreement*.

The admin can change any TAT under *Admin settings*. Public holidays for 2026 and 2027 are pre-loaded; some 2027 Muslim holidays are marked tentative.

## Files
```
index.html                    the app (one page, all roles)
assets/app.js                 screens
assets/core.js                workflow, working-day calendar, aging, insights, Excel
assets/api-supabase.js        live backend (Supabase)
assets/api-demo.js            demo backend (browser only)
assets/config.js              Supabase URL + anon key (empty = demo)
supabase/schema.sql           tables, security rules, workflow functions
.github/workflows/deploy.yml  build + deploy to GitHub Pages
```

To run it locally, use any static server, for example `py -m http.server 8000`, then open http://localhost:8000.
