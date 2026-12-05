"""More crop-stage steps, so the crop guide walks the farmer from sowing to harvest (watering, weeding, gap filling,
when to harvest), alongside the fertiliser and pest tips of seed.TIPS.

General good practice for AP / Telangana, written for the app; like every starting tip they show as "not reviewed"
until the team checks them in the ERP's Rule book. Added by migration 0045; staff edits are never overwritten.
"""

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import Crop
from app.modules.croprules.models import CropTip

SOURCE = "Annadata crop guide: general practice (not reviewed)"

# crop, from day, to day, topic, title en, title te, body en, body te
GUIDE_TIPS: list[tuple[str, int, int, str, str, str, str, str]] = [
    # ---------- Paddy ----------
    (
        "paddy", 0, 7, "irrigation",
        "Keep shallow water after transplanting",
        "నాటిన తర్వాత పొలంలో పలుచగా నీరు ఉంచండి",
        "Keep 2–3 cm of water in the field for the first week so the seedlings settle. Too much water drowns them.",
        "మొదటి వారం మొక్కలు నిలదొక్కుకోవడానికి పొలంలో 2–3 సెం.మీ. నీరు ఉంచండి. ఎక్కువ నీరు ఉంటే మొక్కలు మునిగిపోతాయి.",
    ),
    (
        "paddy", 7, 14, "general",
        "Fill the gaps",
        "ఖాళీలు పూరించండి",
        "Where seedlings died, plant new ones from the nursery now, so the whole field gives a crop.",
        "మొక్కలు చనిపోయిన చోట ఇప్పుడే నారుమడి నుంచి కొత్త మొక్కలు నాటండి, పొలం అంతా పంట వస్తుంది.",
    ),
    (
        "paddy", 15, 40, "general",
        "Remove weeds",
        "కలుపు తీయండి",
        "Weeds take the fertiliser meant for your crop. Weed by hand or with a cono weeder, once around day 20 and "
        "again around day 40.",
        "కలుపు మీ పంటకు వేసిన ఎరువును తీసుకుంటుంది. 20వ రోజు దగ్గర ఒకసారి, 40వ రోజు దగ్గర మరోసారి చేతితో లేదా "
        "కోనో వీడర్‌తో కలుపు తీయండి.",
    ),
    (
        "paddy", 20, 60, "irrigation",
        "Water when the soil surface just dries",
        "నేల పైపొర ఆరిన వెంటనే నీరు పెట్టండి",
        "Let the water go down until the soil surface just dries (small cracks), then water again to about 5 cm. "
        "This saves water and gives stronger roots.",
        "నేల పైపొర ఆరి చిన్న పగుళ్లు వచ్చే వరకు నీరు తగ్గనివ్వండి, తర్వాత మళ్లీ సుమారు 5 సెం.మీ. నీరు పెట్టండి. "
        "దీనివల్ల నీరు ఆదా అవుతుంది, వేర్లు బలంగా ఉంటాయి.",
    ),
    (
        "paddy", 65, 90, "irrigation",
        "Never let the field dry at flowering",
        "పూత దశలో పొలం ఎండనివ్వకండి",
        "From flowering until the grains fill, keep about 5 cm of water all the time. Drying now gives empty grains.",
        "పూత నుంచి గింజ నిండే వరకు ఎప్పుడూ సుమారు 5 సెం.మీ. నీరు ఉంచండి. ఇప్పుడు ఎండితే గింజలు తాలు అవుతాయి.",
    ),
    (
        "paddy", 110, 135, "harvest",
        "Harvest when most grains are golden",
        "ఎక్కువ గింజలు బంగారు రంగుకు మారినప్పుడు కోయండి",
        "Harvest when 80–85% of the grains in the panicle have turned golden yellow. Dry the grain well before "
        "selling or storing.",
        "కంకిలో 80–85% గింజలు బంగారు పసుపు రంగుకు మారినప్పుడు కోయండి. అమ్మే ముందు లేదా నిల్వ చేసే ముందు "
        "ధాన్యాన్ని బాగా ఆరబెట్టండి.",
    ),
    # ---------- Cotton ----------
    (
        "cotton", 0, 10, "irrigation",
        "Light watering for germination",
        "మొలక కోసం తేలికగా నీరు పెట్టండి",
        "If there is no rain after sowing, give a light watering so the seeds come up evenly. Don't flood the field.",
        "విత్తిన తర్వాత వర్షం లేకపోతే, విత్తనాలు సమానంగా మొలవడానికి తేలికగా నీరు పెట్టండి. పొలం ముంచకండి.",
    ),
    (
        "cotton", 10, 20, "general",
        "Thin and fill gaps",
        "పలుచన చేసి ఖాళీలు పూరించండి",
        "Keep one healthy plant per spot and remove the extra ones. Sow again where nothing came up.",
        "ఒక్కో చోట ఒక ఆరోగ్యమైన మొక్క ఉంచి మిగతావి తీసేయండి. మొలవని చోట మళ్లీ విత్తండి.",
    ),
    (
        "cotton", 20, 50, "general",
        "Weeding and earthing up",
        "కలుపు తీసి మట్టి ఎగదోయండి",
        "Remove weeds two or three times with a hoe or blade harrow, and pile soil around the base of the plants.",
        "గొర్రు లేదా గుంటకతో రెండు మూడు సార్లు కలుపు తీసి, మొక్కల మొదళ్ల దగ్గర మట్టి ఎగదోయండి.",
    ),
    (
        "cotton", 60, 110, "irrigation",
        "Water at flowering and boll setting",
        "పూత, కాయ దశలో నీరు పెట్టండి",
        "This is when cotton needs water most. If the rains stop, water every 10–15 days. Dry soil now makes "
        "flowers and small bolls fall.",
        "ఈ దశలో పత్తికి నీరు చాలా అవసరం. వర్షాలు ఆగితే 10–15 రోజులకు ఒకసారి నీరు పెట్టండి. ఇప్పుడు నేల ఎండితే "
        "పూత, చిన్న కాయలు రాలిపోతాయి.",
    ),
    # ---------- Chilli ----------
    (
        "chilli", 0, 10, "irrigation",
        "Water right after transplanting",
        "నాటిన వెంటనే నీరు పెట్టండి",
        "Water the field the same day you plant, and again after 3–4 days, so the seedlings take root.",
        "నాటిన రోజే నీరు పెట్టండి, 3–4 రోజుల తర్వాత మళ్లీ పెట్టండి, మొక్కలు వేరు పట్టుకుంటాయి.",
    ),
    (
        "chilli", 7, 15, "general",
        "Replace dead seedlings",
        "చనిపోయిన మొక్కల స్థానంలో కొత్తవి నాటండి",
        "Within two weeks, plant new seedlings where the old ones died.",
        "రెండు వారాల లోపు, చనిపోయిన మొక్కల స్థానంలో కొత్త మొక్కలు నాటండి.",
    ),
    (
        "chilli", 15, 60, "general",
        "Keep the field free of weeds",
        "పొలంలో కలుపు లేకుండా చూడండి",
        "Weed every 2–3 weeks until the plants cover the ground. Weeds also hide thrips and mites.",
        "మొక్కలు నేలను కప్పే వరకు 2–3 వారాలకు ఒకసారి కలుపు తీయండి. కలుపులో తామర పురుగులు, నల్లి దాక్కుంటాయి.",
    ),
    (
        "chilli", 15, 150, "irrigation",
        "Water every 7–10 days, little at a time",
        "7–10 రోజులకు ఒకసారి కొద్దిగా నీరు పెట్టండి",
        "Chilli does not like standing water. Water lightly every 7–10 days (more often in hot weather) and drain "
        "any water that collects after rain.",
        "మిరపకు నిలిచిన నీరు నచ్చదు. 7–10 రోజులకు ఒకసారి (ఎండ ఎక్కువగా ఉంటే త్వరగా) కొద్దిగా నీరు పెట్టండి, "
        "వర్షం తర్వాత నిలిచిన నీటిని బయటకు పంపండి.",
    ),
    # ---------- Groundnut ----------
    (
        "groundnut", 0, 10, "irrigation",
        "Water for even germination",
        "సమానంగా మొలవడానికి నీరు పెట్టండి",
        "Give a light watering after sowing if the soil is dry, and again 4–5 days later.",
        "విత్తిన తర్వాత నేల పొడిగా ఉంటే తేలికగా నీరు పెట్టండి, 4–5 రోజుల తర్వాత మళ్లీ పెట్టండి.",
    ),
    (
        "groundnut", 15, 40, "general",
        "Weed before pegging",
        "ఊడలు దిగే ముందు కలుపు తీయండి",
        "Remove weeds twice before day 45. After the pegs go into the soil, don't dig around the plants.",
        "45వ రోజు లోపు రెండు సార్లు కలుపు తీయండి. ఊడలు నేలలోకి దిగిన తర్వాత మొక్కల చుట్టూ తవ్వకండి.",
    ),
    (
        "groundnut", 40, 90, "irrigation",
        "Water at pegging and pod filling",
        "ఊడలు, కాయ నిండే దశలో నీరు పెట్టండి",
        "Keep the soil moist while the pegs go in and the pods fill: water every 8–10 days if it doesn't rain.",
        "ఊడలు దిగే సమయంలో, కాయలు నిండే సమయంలో నేల తేమగా ఉంచండి: వర్షం లేకపోతే 8–10 రోజులకు ఒకసారి నీరు పెట్టండి.",
    ),
    # ---------- Maize ----------
    (
        "maize", 0, 10, "irrigation",
        "Water right after sowing",
        "విత్తిన వెంటనే నీరు పెట్టండి",
        "Water lightly after sowing if the soil is dry. Make sure water doesn't stand in the field.",
        "నేల పొడిగా ఉంటే విత్తిన తర్వాత తేలికగా నీరు పెట్టండి. పొలంలో నీరు నిలవకుండా చూడండి.",
    ),
    (
        "maize", 15, 35, "general",
        "Weeding and earthing up",
        "కలుపు తీసి మట్టి ఎగదోయండి",
        "Weed once around day 20 and pile soil at the base of the plants so they don't fall over later.",
        "20వ రోజు దగ్గర కలుపు తీసి, మొక్కలు తర్వాత పడిపోకుండా మొదళ్ల దగ్గర మట్టి ఎగదోయండి.",
    ),
    (
        "maize", 60, 90, "irrigation",
        "Water while the cobs fill",
        "కంకులు నిండే సమయంలో నీరు పెట్టండి",
        "Water every 10–12 days while the grains in the cob fill, until the husks start turning dry.",
        "కంకిలో గింజలు నిండే సమయంలో, పొట్టు ఎండటం మొదలయ్యే వరకు 10–12 రోజులకు ఒకసారి నీరు పెట్టండి.",
    ),
]  # fmt: skip


def add_guide_tips(db: Session) -> int:
    """Adds the steps not there yet (matched on crop and English title). Returns how many were added."""
    crops = set(db.scalars(select(Crop.code)))
    have = {(c, t) for c, t in db.execute(select(CropTip.crop_code, CropTip.title_en))}
    added = 0
    for crop, a, b, topic, title_en, title_te, body_en, body_te in GUIDE_TIPS:
        if crop in crops and (crop, title_en) not in have:
            db.add(CropTip(crop_code=crop, from_day=a, to_day=b, topic=topic, title_en=title_en, title_te=title_te,
                           body_en=body_en, body_te=body_te, source=SOURCE))  # fmt: skip
            added += 1
    db.flush()
    return added


def remove_guide_tips(db: Session) -> None:
    """Undo: the guide steps nobody has reviewed yet."""
    db.execute(delete(CropTip).where(CropTip.source == SOURCE, CropTip.reviewed_at.is_(None)))
