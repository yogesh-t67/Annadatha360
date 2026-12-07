"""Sample news and success stories, to see how the app shows them before the team writes real ones.

    python -m app.jobs.seed_sample_posts            # add them (again: replaces the earlier samples)
    python -m app.jobs.seed_sample_posts --remove   # take every sample out

Everything here is made up: the farmers don't exist and the news isn't real. Each post is saved with sample=True and
the app and ERP label it "Sample". Editing a sample in the ERP makes it the team's own (no longer a sample).
Refuses to run when APP_ENV=production.
"""

import argparse
import sys
from datetime import timedelta

from sqlalchemy import delete

import app.models  # noqa: F401  (every table, for the foreign keys)
from app.core.config import get_settings
from app.core.security import utcnow
from app.db.session import SessionLocal
from app.modules.posts.models import Post

SOURCE = "Annadata team (sample)"


def _t(en: str, te: str) -> dict[str, str]:
    return {"en": en, "te": te}


# (kind, title, summary, body, crop, districts, farmer name, farmer place, days ago)
SAMPLES = [
    (
        "news",
        _t("Kharif paddy procurement centres open next week", "వచ్చే వారం ఖరీఫ్ వరి కొనుగోలు కేంద్రాలు ప్రారంభం"),
        _t(
            "Bring your passbook and Aadhaar to sell at the support price.",
            "మద్దతు ధరకు అమ్మడానికి పాస్‌బుక్, ఆధార్ తీసుకురండి.",
        ),
        _t(
            "Paddy procurement centres in your mandal will start buying next week.\n\n"
            "Dry the grain well before you bring it: moisture should be below 17%. Carry your land passbook, Aadhaar "
            "and bank details so the money reaches your account.\n\n"
            "This is sample news to show how news looks in the app.",
            "మీ మండలంలో వరి కొనుగోలు కేంద్రాలు వచ్చే వారం నుంచి కొనుగోలు ప్రారంభిస్తాయి.\n\n"
            "ధాన్యాన్ని తీసుకురావడానికి ముందు బాగా ఆరబెట్టండి: తేమ 17% కంటే తక్కువ ఉండాలి. డబ్బు మీ ఖాతాలోకి రావడానికి "
            "పట్టాదారు పాస్‌బుక్, ఆధార్, బ్యాంక్ వివరాలు తీసుకురండి.\n\n"
            "ఇది యాప్‌లో వార్తలు ఎలా కనిపిస్తాయో చూపించడానికి ఒక నమూనా వార్త.",
        ),
        "paddy",
        [],
        None,
        None,
        0,
    ),
    (
        "news",
        _t("Heavy rain expected: protect harvested cotton", "భారీ వర్షాలు: కోసిన పత్తిని కాపాడుకోండి"),
        _t(
            "Cover picked cotton and keep it off wet ground for the next three days.",
            "రాబోయే మూడు రోజులు కోసిన పత్తిని కప్పి, తడి నేలపై ఉంచకండి.",
        ),
        _t(
            "Heavy rain is expected over the next three days.\n\n"
            "Store picked cotton under cover, off the ground. Delay spraying until the rain stops, and clear "
            "drains in the field so water doesn't stand around the plants.\n\n"
            "This is sample news to show how news looks in the app.",
            "రాబోయే మూడు రోజులు భారీ వర్షాలు పడే అవకాశం ఉంది.\n\n"
            "కోసిన పత్తిని నేలకు తగలకుండా కప్పి ఉంచండి. వర్షం ఆగే వరకు పిచికారీ వాయిదా వేయండి, మొక్కల చుట్టూ నీరు "
            "నిలవకుండా పొలంలో కాలువలు శుభ్రం చేయండి.\n\n"
            "ఇది యాప్‌లో వార్తలు ఎలా కనిపిస్తాయో చూపించడానికి ఒక నమూనా వార్త.",
        ),
        "cotton",
        [],
        None,
        None,
        1,
    ),
    (
        "news",
        _t("Free soil testing camp at your Rythu Bharosa Kendram", "రైతు భరోసా కేంద్రంలో ఉచిత మట్టి పరీక్ష శిబిరం"),
        _t(
            "Bring a soil sample from your field and get a Soil Health Card.",
            "మీ పొలం మట్టి నమూనా తెచ్చి సాయిల్ హెల్త్ కార్డు పొందండి.",
        ),
        _t(
            "A free soil testing camp is being held this month.\n\n"
            "Take soil from 8–10 spots in your field at plough depth, mix it, and bring about half a kilo in a clean "
            "bag. You will get a card saying which fertilizer, and how much, your field needs.\n\n"
            "This is sample news to show how news looks in the app.",
            "ఈ నెలలో ఉచిత మట్టి పరీక్ష శిబిరం జరుగుతోంది.\n\n"
            "మీ పొలంలో 8–10 చోట్ల దుక్కి లోతు వరకు మట్టి తీసి కలిపి, అర కిలో మట్టిని శుభ్రమైన సంచిలో తీసుకురండి. మీ "
            "పొలానికి ఏ ఎరువు ఎంత కావాలో చెప్పే కార్డు మీకు ఇస్తారు.\n\n"
            "ఇది యాప్‌లో వార్తలు ఎలా కనిపిస్తాయో చూపించడానికి ఒక నమూనా వార్త.",
        ),
        None,
        [],
        None,
        None,
        3,
    ),
    (
        "story",
        _t("Drip irrigation doubled my chilli yield", "డ్రిప్ సాగుతో నా మిరప దిగుబడి రెట్టింపు"),
        _t(
            "Ramesh moved two acres of chilli to drip and now uses half the water.",
            "రమేష్ రెండు ఎకరాల మిరపను డ్రిప్‌కు మార్చి సగం నీటితోనే సాగు చేస్తున్నారు.",
        ),
        _t(
            "Ramesh grows chilli on two acres. Water was always short in summer, and the crop suffered.\n\n"
            "Two seasons ago he put in drip irrigation with help from the subsidy scheme. Water and fertilizer now go "
            "straight to the roots. He got 25 quintals an acre, against 12 before, and spends less on labour.\n\n"
            '"Start small, one acre is enough to see the difference," he says.\n\n'
            "This is a sample story to show how success stories look in the app.",
            "రమేష్ రెండు ఎకరాల్లో మిరప సాగు చేస్తారు. వేసవిలో ఎప్పుడూ నీటి కొరత ఉండేది, పంట దెబ్బతినేది.\n\n"
            "రెండు సీజన్ల క్రితం సబ్సిడీ పథకం సహాయంతో డ్రిప్ పెట్టారు. ఇప్పుడు నీరు, ఎరువు నేరుగా వేర్లకు చేరుతున్నాయి. "
            "ముందు ఎకరానికి 12 క్వింటాళ్లు వస్తే, ఇప్పుడు 25 క్వింటాళ్లు వచ్చాయి, కూలీ ఖర్చు కూడా తగ్గింది.\n\n"
            '"చిన్నగా మొదలుపెట్టండి, తేడా చూడడానికి ఒక ఎకరం చాలు" అంటారు ఆయన.\n\n'
            "ఇది యాప్‌లో విజయగాథలు ఎలా కనిపిస్తాయో చూపించడానికి ఒక నమూనా కథ.",
        ),
        "chilli",
        [],
        "Ramesh",
        "Tenali, Guntur",
        2,
    ),
    (
        "story",
        _t("From one crop to three: Lakshmi's year-round income", "ఒక పంట నుంచి మూడు పంటలకు: లక్ష్మి ఏడాది పొడవునా ఆదాయం"),
        _t(
            "Lakshmi added vegetables and pulses after paddy and now earns every season.",
            "వరి తర్వాత కూరగాయలు, పప్పుధాన్యాలు వేసి లక్ష్మి ప్రతి సీజన్‌లో ఆదాయం పొందుతున్నారు.",
        ),
        _t(
            "Lakshmi used to grow only paddy and wait months for income.\n\n"
            "Now, after the paddy harvest, she sows green gram, which also feeds the soil, and grows tomato and "
            "brinjal "
            "on half an acre near the borewell. She sells the vegetables every week in the town market.\n\n"
            '"The pulses cost me almost nothing, and the next paddy needs less urea," she says.\n\n'
            "This is a sample story to show how success stories look in the app.",
            "లక్ష్మి ఇంతకు ముందు వరి మాత్రమే సాగు చేసి, ఆదాయం కోసం నెలల తరబడి ఎదురుచూసేవారు.\n\n"
            "ఇప్పుడు వరి కోత తర్వాత పెసలు వేస్తున్నారు, అవి నేలకు కూడా బలం ఇస్తాయి. బోరు దగ్గర అర ఎకరంలో టమాటా, వంకాయ "
            "పండించి ప్రతి వారం పట్టణ మార్కెట్‌లో అమ్ముతున్నారు.\n\n"
            '"పప్పుధాన్యాలకు దాదాపు ఖర్చే లేదు, తర్వాతి వరికి యూరియా కూడా తక్కువ పడుతుంది" అంటారు ఆమె.\n\n'
            "ఇది యాప్‌లో విజయగాథలు ఎలా కనిపిస్తాయో చూపించడానికి ఒక నమూనా కథ.",
        ),
        "paddy",
        [],
        "Lakshmi",
        "Hanamkonda, Hanumakonda",
        4,
    ),
    (
        "story",
        _t("Testing the soil saved me ₹6,000 on fertilizer", "మట్టి పరీక్షతో ఎరువులపై ₹6,000 ఆదా"),
        _t(
            "Venkat stopped guessing and now buys only the fertilizer his cotton needs.",
            "వెంకట్ అంచనాలు మానేసి, తన పత్తికి అవసరమైన ఎరువులు మాత్రమే కొంటున్నారు.",
        ),
        _t(
            "Venkat used to put the same fertilizer as his neighbours, every season.\n\n"
            "His soil test showed the field already had plenty of phosphorus but was short of potash. He cut back on "
            "DAP, added potash, and saved about ₹6,000 on three acres, with a better cotton crop.\n\n"
            "This is a sample story to show how success stories look in the app.",
            "వెంకట్ ప్రతి సీజన్‌లో పక్కవాళ్లు వేసిన ఎరువులే వేసేవారు.\n\n"
            "మట్టి పరీక్షలో పొలంలో భాస్వరం సరిపడా ఉందని, పొటాష్ తక్కువ ఉందని తెలిసింది. డీఏపీ తగ్గించి పొటాష్ వేశారు. "
            "మూడు ఎకరాల్లో సుమారు ₹6,000 ఆదా అయింది, పత్తి పంట కూడా బాగా వచ్చింది.\n\n"
            "ఇది యాప్‌లో విజయగాథలు ఎలా కనిపిస్తాయో చూపించడానికి ఒక నమూనా కథ.",
        ),
        "cotton",
        [],
        "Venkat",
        "Adoni, Kurnool",
        6,
    ),
]


def remove(db) -> int:
    n = db.execute(delete(Post).where(Post.sample.is_(True))).rowcount
    db.commit()
    return n


# Sample news about the end of the season reaches only farmers whose crop is that far (posts.stages).
LATE_SEASON = ["harvested", "maturity"]
LATE_SEASON_NEWS = ("Heavy rain expected: protect harvested cotton", "Kharif paddy procurement centres open next week")


def add(db) -> int:
    remove(db)
    now = utcnow()
    for kind, title, summary, body, crop, districts, name, place, days_ago in SAMPLES:
        db.add(
            Post(
                kind=kind,
                status="published",
                title=title,
                summary=summary,
                body=body,
                source_name=SOURCE if kind == "news" else None,
                district_codes=districts,
                crop_code=crop,
                stages=LATE_SEASON if kind == "news" and title["en"] in LATE_SEASON_NEWS else [],
                farmer_name=name,
                farmer_place=place,
                consent_note="Sample: not a real farmer" if kind == "story" else None,
                sample=True,
                published_at=now - timedelta(days=days_ago, minutes=len(name or "")),
            )
        )
    db.commit()
    return len(SAMPLES)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--remove", action="store_true", help="take every sample post out")
    args = parser.parse_args(argv)
    if not args.remove and get_settings().is_production:
        print("Refusing: APP_ENV=production. Sample posts are only for local and test servers.")
        return 2
    with SessionLocal() as db:
        if args.remove:
            print(f"Removed {remove(db)} sample posts.")
        else:
            print(f"Added {add(db)} sample posts (3 news, 3 success stories), labelled Sample.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
