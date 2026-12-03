# Sri Lankan public holidays (source: timeanddate.com, Sri Lanka public holidays 2026/2027).
# Admin can add/remove holidays from the Admin > Holidays screen; this list only seeds the DB.
SEED_HOLIDAYS = """
2026-01-03|Duruthu Full Moon Poya Day
2026-01-15|Tamil Thai Pongal Day
2026-02-01|Navam Full Moon Poya Day
2026-02-04|National Day
2026-02-15|Mahasivarathri Day
2026-03-02|Madin Full Moon Poya Day
2026-03-21|Id-Ul-Fitr (Ramazan Festival Day)
2026-04-01|Bak Full Moon Poya Day
2026-04-03|Good Friday
2026-04-13|Sinhala and Tamil New Year's Eve
2026-04-14|Sinhala and Tamil New Year's Day
2026-05-01|Adhi Vesak Full Moon Poya Day / May Day
2026-05-28|Id-Ul-Alha (Hadji Festival Day)
2026-05-30|Vesak Full Moon Poya Day
2026-05-31|Day after Vesak Full Moon Poya Day
2026-06-29|Poson Full Moon Poya Day
2026-07-29|Esala Full Moon Poya Day
2026-08-26|Milad-Un-Nabi
2026-08-27|Nikini Full Moon Poya Day
2026-09-26|Binara Full Moon Poya Day
2026-10-25|Vap Full Moon Poya Day
2026-11-08|Deepavali
2026-11-24|Il Full Moon Poya Day
2026-12-23|Unduvap Full Moon Poya Day
2026-12-25|Christmas Day
2027-01-15|Tamil Thai Pongal Day
2027-01-22|Duruthu Full Moon Poya Day
2027-02-04|National Day
2027-02-20|Navam Full Moon Poya Day
2027-03-06|Mahasivarathri Day
2027-03-10|Id-Ul-Fitr (Ramazan Festival Day) - tentative
2027-03-22|Madin Full Moon Poya Day
2027-03-26|Good Friday
2027-04-13|Sinhala and Tamil New Year's Eve
2027-04-14|Sinhala and Tamil New Year's Day
2027-04-20|Bak Full Moon Poya Day
2027-05-01|May Day
2027-05-17|Id-Ul-Alha (Hadji Festival Day) - tentative
2027-05-19|Vesak Full Moon Poya Day
2027-05-20|Day after Vesak Full Moon Poya Day
2027-06-18|Poson Full Moon Poya Day
2027-07-18|Esala Full Moon Poya Day
2027-08-15|Milad-Un-Nabi - tentative
2027-08-16|Nikini Full Moon Poya Day
2027-09-15|Binara Full Moon Poya Day
2027-10-15|Vap Full Moon Poya Day
2027-10-28|Deepavali
2027-11-13|Il Full Moon Poya Day
2027-12-13|Unduvap Full Moon Poya Day
2027-12-25|Christmas Day
"""


def seed_list():
    out = []
    for line in SEED_HOLIDAYS.strip().splitlines():
        d, n = line.split("|", 1)
        out.append((d.strip(), n.strip()))
    return out
