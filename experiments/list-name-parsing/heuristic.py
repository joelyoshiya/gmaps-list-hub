import json, re, sys, collections

titles = [o["file"] for o in json.load(open(sys.argv[1]))]

CITIES = {
    "new york": ("New York", "US"), "nyc": ("New York", "US"), "ny": ("New York", "US"),
    "la": ("Los Angeles", "US"), "sf": ("San Francisco", "US"), "dc": ("Washington DC", "US"),
    "chicago": ("Chicago", "US"), "seattle": ("Seattle", "US"), "boston": ("Boston", "US"),
    "philly": ("Philadelphia", "US"), "milwaukee": ("Milwaukee", "US"), "fort lee": ("Fort Lee", "US"),
    "hawaii": ("Hawaii", "US"), "twin cities": ("Twin Cities", "US"),
    "tokyo": ("Tokyo", "JP"), "kyoto": ("Kyoto", "JP"), "osaka": ("Osaka", "JP"), "fukuoka": ("Fukuoka", "JP"),
    "kanazawa": ("Kanazawa", "JP"), "hakone": ("Hakone", "JP"), "kamakura": ("Kamakura", "JP"),
    "karuizawa": ("Karuizawa", "JP"), "okinawa": ("Okinawa", "JP"), "takamatsu": ("Takamatsu", "JP"),
    "takayama": ("Takayama", "JP"), "toyama": ("Toyama", "JP"), "hakuba": ("Hakuba", "JP"), "izu": ("Izu", "JP"),
    "aomori": ("Aomori", "JP"), "shibuya": ("Tokyo", "JP"),
    "berlin": ("Berlin", "DE"), "london": ("London", "GB"), "paris": ("Paris", "FR"),
    "barcelona": ("Barcelona", "ES"), "girona": ("Girona", "ES"), "mallorca": ("Mallorca", "ES"),
    "copenhagen": ("Copenhagen", "DK"), "vienna": ("Vienna", "AT"),
    "bangkok": ("Bangkok", "TH"), "seoul": ("Seoul", "KR"), "jeju": ("Jeju", "KR"),
    "beijing": ("Beijing", "CN"), "shanghai": ("Shanghai", "CN"), "hk": ("Hong Kong", "HK"),
    "taipei": ("Taipei", "TW"), "tapei": ("Taipei", "TW"), "taiwan": ("Taiwan", "TW"),
    "vancouver": ("Vancouver", "CA"), "toronto": ("Toronto", "CA"), "montreal": ("Montreal", "CA"),
    "sydney": ("Sydney", "AU"), "cdmx": ("Mexico City", "MX"),
    "jp": (None, "JP"), "japan": (None, "JP"), "de": (None, "DE"), "dk": (None, "DK"),
}

TOPICS = [  # (topic, keywords) first match wins; order matters
    ("nightlife", r"\bclubs?\b|clubbing|karaoke|nigh?tlife|listening|jazz"),
    ("bars", r"\bbars?\b|pubs?\b|cocktail|izakaya|sake|wine|speakeasies"),
    ("cafes", r"cafes?|coffee|kissa|matcha|\btea\b|boba|bakeries|bakery|bakeries|パン屋"),
    ("food", r"\beats?\b|restaurants?|ramen|sushi|pizza|tacos|banh mi|bistro|italian|chinese|udon|tonkatsu|desserts?|wagashi|food|want to eat|お寿司|night market"),
    ("stays", r"stays?|hotels?|hostels?|lodg|ryokan|旅館"),
    ("shopping", r"fashion|shops?|stores?|retail|malls?|boutique|vintage|furniture|kitchenware|goods|home goods|flowers|plant|supermarkets|markets?|record|vinyl|books?|本屋|parfum|pharmacy|flea|thrift|camera"),
    ("culture", r"museums?|art\b|galleries|theat|cinema|libraries|architecture|temples|sites|pilgrimage"),
    ("outdoors", r"parks?|beach|climbing|ski|running|run spots|hik|cycling|bike|cherry blossom|day trips|getaways|trip"),
    ("wellness", r"wellness|sento|hair|salon|gym|badminton|spa|retreat|ice rinks"),
]

def parse(title):
    t = re.sub(r"\(\d+\)$", "", title).strip()
    t = t.replace("_", "/")
    low = t.lower()
    city = country = None
    rest = low
    for key in sorted(CITIES, key=len, reverse=True):
        if low == key or low.startswith(key + " ") or low.startswith(key + "-"):
            city, country = CITIES[key]
            rest = low[len(key):].strip(" -")
            break
    topic = None
    for name, pat in TOPICS:
        if re.search(pat, rest):
            topic = name
            break
    if topic is None and city and not rest:
        topic = "general"
    return {"title": title, "city": city, "country": country, "topic": topic}

res = [parse(t) for t in titles]
json.dump(res, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
n = len(res)
print("lists:", n)
print("city or country found:", sum(1 for r in res if r["country"]))
print("city found:", sum(1 for r in res if r["city"]))
print("topic found:", sum(1 for r in res if r["topic"]))
print("both city and topic:", sum(1 for r in res if r["city"] and r["topic"]))
print("\nno city/country:", [r["title"] for r in res if not r["country"]])
print("\ncity but no topic:", [r["title"] for r in res if r["country"] and not r["topic"]])
print("\ntopic counts:", collections.Counter(r["topic"] for r in res).most_common())
