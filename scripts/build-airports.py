"""Builds src/data/airports.json from OurAirports CSV + mwgg/Airports timezones.

Usage: python3 scripts/build-airports.py <airports.csv> <countries.csv> <mwgg-airports.json> <out.json>
"""
import csv
import json
import math
import sys

EXTRA = """
KEF NUK GOH SFJ LYR TOS ANC FAI HNL OGG KOA LIH PPT NAN APW TBU RAR NOU VLI GUM SPN MAJ
IPC USH FTE PUQ GPS CUZ LPB UIO SCL MLE SEZ MRU RUN ZNZ JRO KTM PBH LXA UBN ULN ZQN CHC
HBA DRW BME CNS ASP AYQ NRT HND ITM KIX CTS OKA FUK TSA KHH DPS LOP REP PNH VTE RGN
TFS LPA FUE ACE FNC PDL TER SID RAI BVC SSG ABJ DSS ACC LOS NBO ADD KGL DAR WDH CPT
JNB DUR VFA LVI MPM TNR GVA INN SZG BRN LUG ZRH TRN AOI BZO FLR PSA NCE BIA AJA OLB
TRD BOO TOS EVE KKN ALF LKL BJF VDS HFT IVL RVN KTT KSU AES BGO SVG MOL TOS
YYZ YVR YUL YYC YEG YOW YHZ YWG YXE YQB YYT YFB YZF YXY YEV YRB YCB
KEF AEY EGS IFJ REK
TKE JNU SIT KTN BRW OTZ OME BET ADQ DUT CDV
SDQ PUJ MBJ KIN NAS GCM BGI POS AUA CUR SXM ANU UVF
TER HOR PIX
SVO DME LED VVO KHV PKC GDX YKS OVB IKT KJA NOZ OMS SVX CEK MMK ARH NJC SGC DYR AAQ
SXF TXL
""".split()

CITY_OVERRIDES = {
    "NRT": "Tokyo", "KIX": "Osaka", "ITM": "Osaka", "KUL": "Kuala Lumpur", "TPE": "Taipei",
    "CDG": "Paris", "ORY": "Paris", "BRU": "Brussels", "IAD": "Washington", "DCA": "Washington",
    "ISB": "Islamabad", "DPS": "Bali", "ATH": "Athens", "OTP": "Bucharest", "MRS": "Marseille",
    "LYS": "Lyon", "EDI": "Edinburgh", "MXP": "Milan", "LIN": "Milan", "BGY": "Milan",
    "VCE": "Venice", "NAP": "Naples", "PTY": "Panama City", "HNL": "Honolulu", "GUM": "Guam",
    "OKA": "Okinawa", "CEB": "Cebu", "MCT": "Muscat", "IPC": "Easter Island", "GIG": "Rio de Janeiro",
    "SDU": "Rio de Janeiro", "CGN": "Cologne", "FRA": "Frankfurt", "DFW": "Dallas", "EWR": "Newark",
    "SJO": "San José", "MNL": "Manila", "LGW": "London", "STN": "London", "LTN": "London",
    "BKK": "Bangkok", "DMK": "Bangkok", "CGK": "Jakarta", "ICN": "Seoul", "PVG": "Shanghai",
    "SHA": "Shanghai", "CAN": "Guangzhou", "CTU": "Chengdu", "TFU": "Chengdu", "HAN": "Hanoi",
    "SYD": "Sydney", "OSL": "Oslo", "HEL": "Helsinki", "EZE": "Buenos Aires", "AEP": "Buenos Aires",
    "MAN": "Manchester", "BHX": "Birmingham", "NCE": "Nice", "PKX": "Beijing", "ARN": "Stockholm",
}


def clean_city(iata, city):
    if iata in CITY_OVERRIDES:
        return CITY_OVERRIDES[iata]
    for sep in (" (", ",", "/"):
        if sep in city:
            city = city.split(sep)[0]
    return city.strip()


def main(argv):
    ap_csv, co_csv, mwgg_json, out = argv[1:5]
    rows = list(csv.DictReader(open(ap_csv, encoding="utf-8")))
    countries = {r["code"]: r["name"] for r in csv.DictReader(open(co_csv, encoding="utf-8"))}
    mwgg = json.load(open(mwgg_json, encoding="utf-8"))
    tz_by_icao = {k: v.get("tz") for k, v in mwgg.items() if v.get("tz")}
    tz_points = [(math.radians(v["lat"]), math.radians(v["lon"]), v["tz"]) for v in mwgg.values() if v.get("tz")]

    def nearest_tz(lat, lon):
        la, lo = math.radians(lat), math.radians(lon)
        best, best_d = None, 9e9
        for pla, plo, tz in tz_points:
            d = (pla - la) ** 2 + ((plo - lo) * math.cos(la)) ** 2
            if d < best_d:
                best, best_d = tz, d
        return best

    extra = set(EXTRA)
    seen = set()
    picked = []
    for r in rows:
        iata = r["iata_code"].strip()
        if not iata or len(iata) != 3 or iata in seen:
            continue
        if r["scheduled_service"] != "yes":
            continue
        is_large = r["type"] == "large_airport"
        if not is_large and not (iata in extra and r["type"] in ("medium_airport", "small_airport")):
            continue
        seen.add(iata)
        icao = (r["icao_code"] or r["gps_code"] or r["ident"]).strip()
        lat = round(float(r["latitude_deg"]), 4)
        lon = round(float(r["longitude_deg"]), 4)
        tz = tz_by_icao.get(icao) or tz_by_icao.get(r["ident"]) or nearest_tz(lat, lon)
        city = clean_city(iata, r["municipality"].strip() or r["name"])
        picked.append({
            "iata": iata,
            "icao": icao,
            "name": r["name"].strip(),
            "city": city,
            "country": countries.get(r["iso_country"], r["iso_country"]),
            "cc": r["iso_country"],
            "continent": r["continent"],
            "lat": lat,
            "lon": lon,
            "elev": int(float(r["elevation_ft"] or 0)),
            "tz": tz,
        })
    picked.sort(key=lambda a: a["iata"])
    with open(out, "w", encoding="utf-8") as f:
        json.dump(picked, f, ensure_ascii=False, separators=(",", ":"))
    print(len(picked), "airports written")

if __name__ == "__main__":
    main(sys.argv)
