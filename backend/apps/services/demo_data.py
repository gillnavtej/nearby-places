"""Deterministic demo data for Pune and Nashik. Names are generic placeholders, not real businesses."""

import math
import random

CITIES = {
    "pune": {
        "center": (18.5204, 73.8567),
        "localities": {
            "Shivajinagar": (18.5308, 73.8475),
            "Kothrud": (18.5074, 73.8077),
            "Baner": (18.5590, 73.7868),
            "Aundh": (18.5580, 73.8075),
            "Viman Nagar": (18.5679, 73.9143),
            "Koregaon Park": (18.5362, 73.8940),
            "Hadapsar": (18.5089, 73.9260),
            "Wakad": (18.5986, 73.7609),
            "Hinjewadi": (18.5913, 73.7389),
            "Kharadi": (18.5515, 73.9348),
            "Camp": (18.5167, 73.8790),
            "Deccan": (18.5167, 73.8414),
            "Swargate": (18.5018, 73.8636),
            "Katraj": (18.4575, 73.8676),
            "Pimple Saudagar": (18.5975, 73.7997),
        },
    },
    "nashik": {
        "center": (19.9975, 73.7898),
        "localities": {
            "College Road": (20.0063, 73.7639),
            "Gangapur Road": (20.0112, 73.7512),
            "Panchavati": (20.0090, 73.7957),
            "Nashik Road": (19.9483, 73.8400),
            "Satpur": (20.0016, 73.7301),
            "Indira Nagar": (19.9867, 73.7802),
            "CIDCO": (19.9632, 73.7622),
            "Dwarka": (19.9907, 73.8017),
            "Mumbai Naka": (19.9893, 73.7869),
            "Pathardi Phata": (19.9466, 73.7570),
            "Ambad": (19.9530, 73.7360),
            "Old Nashik": (20.0028, 73.7898),
        },
    },
}

HOSPITAL = [
    "Multispeciality Hospital",
    "Care Hospital",
    "Children's Hospital",
    "General Hospital",
    "Nursing Home",
    "Eye Hospital",
    "Heart Institute",
    "Maternity Home",
    "Trauma Centre",
]
ATM_BANKS = ["Metro Bank", "Sahyadri Bank", "Deccan Co-op Bank", "Western Bank", "Unity Bank", "Godavari Bank"]
SHOP = [
    "Supermarket",
    "General Store",
    "Kirana Store",
    "Electronics",
    "Book Depot",
    "Bakery",
    "Mobile Store",
    "Hardware Store",
    "Sweet Mart",
    "Footwear",
]
PHARMACY = ["Medical Stores", "Pharmacy", "Chemist", "Wellness Pharmacy"]
PETROL = ["Fuel Station", "Petrol Pump", "Highway Fuels"]
OTHER = ["Post Office", "Public Library", "Community Hall", "Courier Point", "Police Chowki"]

MIX = [("hospital", 0.16), ("atm", 0.30), ("shop", 0.30), ("pharmacies", 0.12), ("petrol-pumps", 0.06), ("other", 0.06)]


def _jitter(rng, lat, lng, km):
    r = km * math.sqrt(rng.random())
    theta = rng.random() * 2 * math.pi
    return (
        round(lat + (r / 111.0) * math.cos(theta), 6),
        round(lng + (r / (111.0 * math.cos(math.radians(lat)))) * math.sin(theta), 6),
    )


def generate(cities=("pune", "nashik"), count=1500, seed=42):
    rng = random.Random(seed)
    per_city = count // len(cities)
    rows = []
    for city in cities:
        localities = list(CITIES[city]["localities"].items())
        for _ in range(per_city):
            loc_name, (lat, lng) = rng.choice(localities)
            lat, lng = _jitter(rng, lat, lng, 1.6)
            roll, acc, cat = rng.random(), 0.0, "other"
            for c, w in MIX:
                acc += w
                if roll <= acc:
                    cat = c
                    break
            extra, meta = [], {"address": f"{loc_name}, {city.title()}", "city": city.title()}
            if cat == "hospital":
                name = f"{loc_name} {rng.choice(HOSPITAL)}"
                meta["hours"] = "Open 24 hours" if rng.random() < 0.5 else "8 am \u2013 10 pm"
                meta["phone"] = f"+91 {20 if city == 'pune' else 253} {rng.randint(2000000, 7999999)}"
                if rng.random() < 0.25:
                    extra.append("atm")
            elif cat == "atm":
                name = f"{rng.choice(ATM_BANKS)} ATM, {loc_name}"
                meta["hours"] = "Open 24 hours"
            elif cat == "shop":
                name = f"{loc_name} {rng.choice(SHOP)}"
                meta["hours"] = "9 am \u2013 9 pm"
            elif cat == "pharmacies":
                name = f"{loc_name} {rng.choice(PHARMACY)}"
                meta["hours"] = "Open 24 hours" if rng.random() < 0.3 else "8 am \u2013 11 pm"
            elif cat == "petrol-pumps":
                name = f"{loc_name} {rng.choice(PETROL)}"
            else:
                name = f"{loc_name} {rng.choice(OTHER)}"
            if rng.random() < 0.35:
                name = f"{name} {rng.randint(2, 9)}"
            rating = None if rng.random() < 0.12 else round(rng.uniform(2.8, 4.9), 1)
            rows.append(
                {
                    "name": name,
                    "category": cat,
                    "additional_categories": extra,
                    "latitude": lat,
                    "longitude": lng,
                    "rating": rating,
                    "metadata": meta,
                }
            )
    return rows
