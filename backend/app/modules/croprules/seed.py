# ruff: noqa: E501  (advice text and Telugu read better unwrapped)
"""Starting data for the rule book (5 AP crops: paddy, cotton, chilli, groundnut, maize).

IMPORTANT: everything here is entered as NOT REVIEWED. Waiting periods and doses are sample values to build and test
with; an agronomist must check each one against the CIB&RC label claim (ppqs.gov.in) and mark it reviewed in the ERP
(Rule book) before farmers rely on it. The app always adds "follow the label on the packet".
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Crop
from app.modules.croprules.models import AgroProduct, CropTip, ProductCropUse

SAMPLE = "Sample value: check against the CIB&RC label claim"
BAN_2018 = "Govt of India order S.O. 3951(E), 8 Aug 2018 (Insecticides Act, 1968)"

# name, kind, active ingredient, brands, uses [(crop, target, dose, waiting days)]
PRODUCTS: list[tuple[str, str, str, str, list[tuple[str, str, str, int | None]]]] = [
    (
        "Chlorantraniliprole 18.5% SC",
        "insecticide",
        "Chlorantraniliprole",
        "Coragen",
        [
            ("paddy", "Stem borer, leaf folder", "60 ml per acre", 40),
            ("maize", "Fall armyworm", "80 ml per acre", 21),
            ("chilli", "Fruit borer", "60 ml per acre", 3),
        ],
    ),
    (
        "Imidacloprid 17.8% SL",
        "insecticide",
        "Imidacloprid",
        "Confidor, Tatamida, Media",
        [
            ("cotton", "Aphids, jassids", "40 ml per acre", 40),
            ("paddy", "Brown planthopper", "50 ml per acre", 40),
            ("chilli", "Aphids, thrips", "40 ml per acre", 40),
        ],
    ),
    (
        "Thiamethoxam 25% WG",
        "insecticide",
        "Thiamethoxam",
        "Actara, Areva",
        [
            ("paddy", "Brown planthopper", "40 g per acre", 14),
            ("cotton", "Jassids, whitefly", "40 g per acre", 21),
        ],
    ),
    (
        "Acephate 75% SP",
        "insecticide",
        "Acephate",
        "Asataf, Lancer, Starthene",
        [
            ("cotton", "Jassids, bollworm", "300 g per acre", 21),
        ],
    ),
    (
        "Profenofos 50% EC",
        "insecticide",
        "Profenofos",
        "Curacron, Carina",
        [
            ("cotton", "Bollworm", "400 ml per acre", 20),
        ],
    ),
    (
        "Emamectin benzoate 5% SG",
        "insecticide",
        "Emamectin benzoate",
        "Proclaim, Missile",
        [
            ("cotton", "Bollworm", "80 g per acre", 10),
            ("chilli", "Fruit borer", "80 g per acre", 7),
            ("maize", "Fall armyworm", "80 g per acre", 14),
        ],
    ),
    (
        "Fipronil 5% SC",
        "insecticide",
        "Fipronil",
        "Regent, Fax",
        [
            ("paddy", "Stem borer, leaf folder", "400 ml per acre", 30),
            ("chilli", "Thrips", "320 ml per acre", 7),
        ],
    ),
    (
        "Spinosad 45% SC",
        "insecticide",
        "Spinosad",
        "Tracer, Spintor",
        [
            ("cotton", "Bollworm", "70 ml per acre", 3),
            ("chilli", "Fruit borer, thrips", "70 ml per acre", 3),
        ],
    ),
    (
        "Flubendiamide 39.35% SC",
        "insecticide",
        "Flubendiamide",
        "Fame, Takumi",
        [
            ("paddy", "Stem borer, leaf folder", "20 ml per acre", 30),
            ("chilli", "Fruit borer", "40 ml per acre", 7),
        ],
    ),
    (
        "Cartap hydrochloride 4% G",
        "insecticide",
        "Cartap hydrochloride",
        "Padan, Caldan, Sanvex",
        [
            ("paddy", "Stem borer", "8 kg per acre (granules)", 30),
        ],
    ),
    (
        "Buprofezin 25% SC",
        "insecticide",
        "Buprofezin",
        "Applaud",
        [
            ("paddy", "Brown planthopper", "320 ml per acre", 20),
        ],
    ),
    (
        "Pymetrozine 50% WG",
        "insecticide",
        "Pymetrozine",
        "Chess, Pyrazine",
        [
            ("paddy", "Brown planthopper", "120 g per acre", 21),
        ],
    ),
    (
        "Diafenthiuron 50% WP",
        "insecticide",
        "Diafenthiuron",
        "Pegasus, Polo",
        [
            ("cotton", "Whitefly", "240 g per acre", 21),
            ("chilli", "Mites", "240 g per acre", 7),
        ],
    ),
    (
        "Spiromesifen 22.9% SC",
        "insecticide",
        "Spiromesifen",
        "Oberon",
        [
            ("chilli", "Mites", "160 ml per acre", 7),
            ("cotton", "Whitefly", "240 ml per acre", 15),
        ],
    ),
    (
        "Chlorpyrifos 20% EC",
        "insecticide",
        "Chlorpyrifos",
        "Dursban, Tafaban, Classic",
        [
            ("paddy", "Stem borer, leaf folder", "500 ml per acre", 30),
            ("groundnut", "White grub, aphids", "500 ml per acre", 30),
        ],
    ),
    (
        "Quinalphos 25% EC",
        "insecticide",
        "Quinalphos",
        "Ekalux, Kinalux",
        [
            ("groundnut", "Leaf miner, Spodoptera", "400 ml per acre", 30),
            ("paddy", "Stem borer, leaf folder", "400 ml per acre", 30),
        ],
    ),
    (
        "Tricyclazole 75% WP",
        "fungicide",
        "Tricyclazole",
        "Beam, Baan, Blastin",
        [
            ("paddy", "Blast", "120 g per acre", 30),
        ],
    ),
    (
        "Hexaconazole 5% EC",
        "fungicide",
        "Hexaconazole",
        "Contaf, Sitara",
        [
            ("paddy", "Sheath blight", "400 ml per acre", 30),
            ("groundnut", "Tikka leaf spot", "400 ml per acre", 30),
        ],
    ),
    (
        "Propiconazole 25% EC",
        "fungicide",
        "Propiconazole",
        "Tilt, Bumper",
        [
            ("paddy", "Sheath blight", "200 ml per acre", 30),
        ],
    ),
    (
        "Mancozeb 75% WP",
        "fungicide",
        "Mancozeb",
        "Indofil M-45, Dithane M-45",
        [
            ("groundnut", "Tikka leaf spot", "600 g per acre", 15),
            ("chilli", "Fruit rot, leaf spot", "600 g per acre", 7),
        ],
    ),
    (
        "Carbendazim 50% WP",
        "fungicide",
        "Carbendazim",
        "Bavistin, Derosal",
        [
            ("groundnut", "Leaf spot", "200 g per acre", 25),
            ("paddy", "Blast", "200 g per acre", 25),
        ],
    ),
    (
        "Azoxystrobin 23% SC",
        "fungicide",
        "Azoxystrobin",
        "Amistar",
        [
            ("chilli", "Fruit rot, powdery mildew", "200 ml per acre", 5),
            ("paddy", "Sheath blight", "200 ml per acre", 30),
        ],
    ),
    (
        "Validamycin 3% L",
        "fungicide",
        "Validamycin",
        "Sheathmar, Valimon",
        [
            ("paddy", "Sheath blight", "800 ml per acre", 14),
        ],
    ),
    (
        "Pretilachlor 50% EC",
        "herbicide",
        "Pretilachlor",
        "Rifit, Eraze",
        [
            ("paddy", "Weeds (within 3 days of transplanting)", "400 ml per acre", None),
        ],
    ),
    (
        "Pendimethalin 30% EC",
        "herbicide",
        "Pendimethalin",
        "Stomp, Pendistar",
        [
            ("cotton", "Weeds (pre-emergence)", "1 litre per acre", None),
            ("groundnut", "Weeds (pre-emergence)", "1 litre per acre", None),
            ("maize", "Weeds (pre-emergence)", "1 litre per acre", None),
            ("chilli", "Weeds (pre-emergence)", "1 litre per acre", None),
        ],
    ),
    (
        "Atrazine 50% WP",
        "herbicide",
        "Atrazine",
        "Atrataf, Solaro",
        [
            ("maize", "Weeds (pre-emergence)", "400 g per acre", None),
        ],
    ),
    (
        "Neem oil 1500 ppm (Azadirachtin 0.15% EC)",
        "bio",
        "Azadirachtin",
        "Neem oil, Nimbecidine, Achook",
        [
            (c, "Sucking pests, early stage pests", "1 litre per acre", None)
            for c in ("paddy", "cotton", "chilli", "groundnut", "maize")
        ],
    ),
]

FERTILIZERS = [
    ("Urea (46% N)", "Urea, Neem coated urea"),
    ("DAP (18-46-0)", "DAP, Di-ammonium phosphate"),
    ("MOP (Muriate of potash, 60% K)", "MOP, Potash"),
    ("SSP (Single super phosphate)", "SSP, Super"),
    ("10-26-26", "Complex 10-26-26"),
    ("20-20-0-13", "Complex 20-20, Gromor"),
    ("28-28-0", "Complex 28-28"),
    ("Zinc sulphate", "Zinc"),
    ("Gypsum", "Gypsum"),
]

# Government of India bans and restrictions (status, note).
RESTRICTED = [
    ("Endosulfan", "insecticide", "banned", "Banned by the Supreme Court of India, 2011"),
    *[
        (n, k, "banned", BAN_2018)
        for n, k in (
            ("Benomyl", "fungicide"),
            ("Carbaryl", "insecticide"),
            ("Diazinon", "insecticide"),
            ("Fenarimol", "fungicide"),
            ("Fenthion", "insecticide"),
            ("Linuron", "herbicide"),
            ("Methoxy ethyl mercury chloride", "fungicide"),
            ("Methyl parathion", "insecticide"),
            ("Sodium cyanide", "other"),
            ("Thiometon", "insecticide"),
            ("Tridemorph", "fungicide"),
            ("Trifluralin", "herbicide"),
            ("Alachlor", "herbicide"),
            ("Dichlorvos", "insecticide"),
            ("Phorate", "insecticide"),
            ("Phosphamidon", "insecticide"),
            ("Triazophos", "insecticide"),
            ("Trichlorfon", "insecticide"),
        )
    ],
    ("Monocrotophos", "insecticide", "restricted", "Not allowed on vegetables (chilli, tomato, onion…)"),
    ("Glyphosate", "herbicide", "restricted", "Only through licensed pest control operators (Govt order, Oct 2022)"),
]

# crop, from day, to day, topic, title en, title te, body en, body te
TIPS: list[tuple[str, int, int, str, str, str, str, str]] = [
    (
        "paddy",
        0,
        10,
        "fertilizer",
        "Basal fertiliser",
        "అడుగు మందు ఎరువు",
        "Apply DAP and potash (MOP) at the last ploughing or at transplanting, as per your soil test.",
        "ఆఖరి దుక్కిలో లేదా నాటే సమయంలో భూసార పరీక్ష ప్రకారం DAP, పొటాష్ (MOP) వేయండి.",
    ),
    (
        "paddy",
        20,
        30,
        "fertilizer",
        "First urea top dressing",
        "మొదటి విడత యూరియా",
        "Give the first urea dose at tillering. Drain the water before applying and re-flood after 2 days.",
        "పిలకలు వచ్చే దశలో మొదటి విడత యూరియా వేయండి. వేసే ముందు నీరు తీసివేసి, 2 రోజుల తర్వాత మళ్లీ నీరు పెట్టండి.",
    ),
    (
        "paddy",
        15,
        60,
        "pest",
        "Watch for stem borer and leaf folder",
        "కాండం తొలుచు పురుగు, ఆకుముడత గమనించండి",
        "Look for dead hearts and folded leaves. Set pheromone traps. Spray only if the damage is high; ask your RSK.",
        "మొవ్వు చనిపోవడం, ఆకులు ముడుచుకోవడం గమనించండి. లింగాకర్షక బుట్టలు పెట్టండి. నష్టం ఎక్కువైతేనే పిచికారీ చేయండి; రైతు సేవా కేంద్రంలో అడగండి.",
    ),
    (
        "paddy",
        40,
        50,
        "fertilizer",
        "Second urea at panicle initiation",
        "అంకురం దశలో రెండవ విడత యూరియా",
        "Give the second urea dose with potash when the panicle starts forming.",
        "కంకి ఏర్పడే దశలో రెండవ విడత యూరియాను పొటాష్‌తో కలిపి వేయండి.",
    ),
    (
        "paddy",
        50,
        90,
        "pest",
        "Watch for brown planthopper",
        "సుడిదోమ గమనించండి",
        "Check the base of the plants for brown hoppers. Don't give too much urea. Leave a walking gap every 2 m for air.",
        "దుబ్బుల అడుగున సుడిదోమ ఉందేమో చూడండి. యూరియా ఎక్కువ వేయకండి. ప్రతి 2 మీటర్లకు కాలిబాటలు తీయండి.",
    ),
    (
        "paddy",
        55,
        85,
        "pest",
        "Blast disease risk",
        "అగ్గి తెగులు ప్రమాదం",
        "Eye-shaped spots on leaves or a black neck below the panicle mean blast. Act early.",
        "ఆకులపై కన్ను ఆకారపు మచ్చలు లేదా కంకి మెడ నల్లబడటం అగ్గి తెగులు లక్షణం. వెంటనే చర్య తీసుకోండి.",
    ),
    (
        "paddy",
        100,
        125,
        "harvest",
        "Drain the field before harvest",
        "కోతకు ముందు నీరు ఆపండి",
        "Stop watering 10–15 days before harvest. Harvest when 80–85% of the grains turn golden. Check the waiting period of your last spray.",
        "కోతకు 10–15 రోజుల ముందు నీరు ఆపండి. 80–85% గింజలు బంగారు రంగుకు వచ్చినప్పుడు కోయండి. చివరి పిచికారీ వేచి ఉండే రోజులు చూసుకోండి.",
    ),
    (
        "cotton",
        0,
        25,
        "pest",
        "Watch for aphids, jassids and thrips",
        "పేనుబంక, పచ్చదోమ, తామర పురుగులు గమనించండి",
        "Check the underside of the leaves twice a week. Yellow sticky traps help.",
        "వారానికి రెండుసార్లు ఆకుల అడుగు భాగం చూడండి. పసుపు జిగురు అట్టలు పెట్టండి.",
    ),
    (
        "cotton",
        25,
        35,
        "fertilizer",
        "First urea dose",
        "మొదటి విడత యూరియా",
        "Put the first split of nitrogen near the plants and cover it with soil.",
        "మొక్కల దగ్గర మొదటి విడత నత్రజని వేసి మట్టితో కప్పండి.",
    ),
    (
        "cotton",
        55,
        65,
        "fertilizer",
        "Urea and potash at square formation",
        "మొగ్గ దశలో యూరియా, పొటాష్",
        "Give the second split of nitrogen with potash when flower buds (squares) appear.",
        "పూమొగ్గలు వచ్చినప్పుడు రెండవ విడత నత్రజనిని పొటాష్‌తో కలిపి వేయండి.",
    ),
    (
        "cotton",
        60,
        140,
        "pest",
        "Pink bollworm: set pheromone traps",
        "గులాబీ రంగు పురుగు: లింగాకర్షక బుట్టలు పెట్టండి",
        "Set 4–5 traps per acre. Open a few green bolls every week; flowers that stay closed like a rosette are a warning sign.",
        "ఎకరానికి 4–5 బుట్టలు పెట్టండి. వారానికి కొన్ని పచ్చ కాయలు విప్పి చూడండి; గులాబీ పువ్వులా ముడుచుకున్న పూలు ప్రమాద సంకేతం.",
    ),
    (
        "cotton",
        140,
        190,
        "harvest",
        "Pick clean, dry cotton",
        "శుభ్రమైన, పొడి పత్తి తీయండి",
        "Pick after the dew dries. Keep it free of leaves and plastic: buyers pay more for clean cotton.",
        "మంచు ఆరిన తర్వాత ఏరండి. ఆకులు, ప్లాస్టిక్ లేకుండా ఉంచండి: శుభ్రమైన పత్తికి కొనుగోలుదారులు ఎక్కువ ధర ఇస్తారు.",
    ),
    (
        "chilli",
        0,
        15,
        "general",
        "Protect young plants",
        "చిన్న మొక్కలను కాపాడండి",
        "Don't let water stand in the field; remove wilted plants.",
        "పొలంలో నీరు నిలవకుండా చూడండి; వాడిన మొక్కలు తీసివేయండి.",
    ),
    (
        "chilli",
        20,
        30,
        "fertilizer",
        "First top dressing",
        "మొదటి పై పాటు ఎరువు",
        "Give nitrogen and potash in splits, and water lightly after.",
        "నత్రజని, పొటాష్ విడతలుగా వేసి తేలికగా నీరు పెట్టండి.",
    ),
    (
        "chilli",
        30,
        90,
        "pest",
        "Watch for thrips and mites (leaf curl)",
        "తామర పురుగులు, నల్లి (ఆకు ముడత) గమనించండి",
        "Leaves curling up or down mean thrips or mites. Blue sticky traps help against thrips.",
        "ఆకులు పైకి లేదా కిందకు ముడుచుకుంటే తామర లేదా నల్లి. తామరకు నీలి జిగురు అట్టలు పెట్టండి.",
    ),
    (
        "chilli",
        60,
        150,
        "pest",
        "Fruit rot and dieback",
        "కాయ కుళ్లు, కొమ్మ ఎండు తెగులు",
        "Remove infected fruits. Don't spray close to picking: check the waiting period.",
        "తెగులు వచ్చిన కాయలు తీసివేయండి. కోతకు దగ్గరగా పిచికారీ చేయకండి: వేచి ఉండే రోజులు చూసుకోండి.",
    ),
    (
        "chilli",
        90,
        200,
        "harvest",
        "Picking: respect the waiting period",
        "కాయల కోత: వేచి ఉండే రోజులు పాటించండి",
        "Chilli is picked many times. Pick before you spray, and don't pick again until the waiting period is over. Export buyers test for residues.",
        "మిరప చాలాసార్లు కోస్తారు. పిచికారీకి ముందే కోయండి, వేచి ఉండే రోజులు అయ్యే వరకు మళ్లీ కోయకండి. ఎగుమతి కొనుగోలుదారులు అవశేషాలు పరీక్షిస్తారు.",
    ),
    (
        "groundnut",
        7,
        12,
        "general",
        "Fill the gaps",
        "ఖాళీలు నింపండి",
        "Sow again where seeds didn't come up, within 10 days of sowing.",
        "మొలకెత్తని చోట్ల విత్తిన 10 రోజుల్లోనే మళ్లీ విత్తండి.",
    ),
    (
        "groundnut",
        30,
        80,
        "pest",
        "Watch for leaf miner and Spodoptera",
        "ఆకుముడత పురుగు, పొగాకు లద్దె పురుగు గమనించండి",
        "Set pheromone traps; collect and destroy egg masses.",
        "లింగాకర్షక బుట్టలు పెట్టండి; గుడ్ల సముదాయాలు ఏరి నాశనం చేయండి.",
    ),
    (
        "groundnut",
        40,
        45,
        "fertilizer",
        "Gypsum at pegging",
        "ఊడలు దిగే దశలో జిప్సం",
        "Apply gypsum near the plants at flowering and pegging, then earth up. The pods fill better.",
        "పూత, ఊడలు దిగే దశలో మొక్కల దగ్గర జిప్సం వేసి మట్టి ఎగదోయండి. కాయలు బాగా నిండుతాయి.",
    ),
    (
        "groundnut",
        95,
        120,
        "harvest",
        "Harvest and dry well",
        "కోసి బాగా ఆరబెట్టండి",
        "Harvest when the inside of the shell turns dark. Dry the pods well (below 8–9% moisture) to avoid aflatoxin: buyers test for it.",
        "కాయ లోపలి పొర నల్లబడినప్పుడు తీయండి. అఫ్లాటాక్సిన్ రాకుండా తేమ 8–9% కంటే తక్కువ వచ్చే వరకు ఆరబెట్టండి: కొనుగోలుదారులు దీన్ని పరీక్షిస్తారు.",
    ),
    (
        "maize",
        10,
        40,
        "pest",
        "Fall armyworm: check the whorl",
        "కత్తెర పురుగు: సుడి భాగం చూడండి",
        "Look for window-like holes in the leaves and sawdust-like waste in the whorl. Act early.",
        "ఆకులపై కిటికీ లాంటి రంధ్రాలు, సుడిలో రంపపు పొట్టు లాంటి విసర్జన ఉందేమో చూడండి. తొందరగా చర్య తీసుకోండి.",
    ),
    (
        "maize",
        25,
        30,
        "fertilizer",
        "Urea at knee-high stage",
        "మోకాలి ఎత్తు దశలో యూరియా",
        "Give the second urea dose when the crop is knee high, then earth up.",
        "పంట మోకాలి ఎత్తు ఉన్నప్పుడు రెండవ విడత యూరియా వేసి మట్టి ఎగదోయండి.",
    ),
    (
        "maize",
        45,
        55,
        "irrigation",
        "Tasselling: don't let it dry",
        "పూత దశ: నీటి ఎద్దడి రానివ్వకండి",
        "Give the last urea dose. Flowering and silking suffer most from lack of water.",
        "చివరి విడత యూరియా వేయండి. పూత, పీచు దశలో నీటి ఎద్దడి ఉంటే దిగుబడి బాగా తగ్గుతుంది.",
    ),
    (
        "maize",
        95,
        120,
        "harvest",
        "Harvest and dry the cobs",
        "కండెలు కోసి ఆరబెట్టండి",
        "Harvest when the husks are dry and the grains hard. Dry the grain to about 12–14% moisture before selling.",
        "పొట్టు ఎండి, గింజలు గట్టిపడినప్పుడు కోయండి. అమ్మే ముందు తేమ 12–14% వచ్చేలా ఆరబెట్టండి.",
    ),
]


def seed(db: Session) -> None:
    """Add the starting rule book (only what isn't there yet; never overwrites staff edits)."""
    crops = set(db.scalars(select(Crop.code)))
    have = {p.name: p for p in db.scalars(select(AgroProduct))}

    def product(name, kind, status="approved", note=None, ai=None, brands=None, source=SAMPLE):
        if name in have:
            return None
        p = AgroProduct(name=name, kind=kind, status=status, status_note=note, active_ingredient=ai,
                        brands=brands, source=source)  # fmt: skip
        db.add(p)
        have[name] = p
        return p

    for name, kind, ai, brands, uses in PRODUCTS:
        p = product(name, kind, ai=ai, brands=brands)
        if p is not None:
            p.uses = [
                ProductCropUse(crop_code=c, target=t, dose=d, waiting_days=w) for c, t, d, w in uses if c in crops
            ]
    for name, brands in FERTILIZERS:
        product(name, "fertilizer", brands=brands, source="Fertiliser (Control) Order, 1985")
    for name, kind, status, note in RESTRICTED:
        product(name, kind, status=status, note=note, ai=name, source=note)
    if db.scalar(select(CropTip.id).limit(1)) is None:
        for crop, a, b, topic, te_en, te_te, body_en, body_te in TIPS:
            if crop in crops:
                db.add(CropTip(crop_code=crop, from_day=a, to_day=b, topic=topic, title_en=te_en, title_te=te_te,
                               body_en=body_en, body_te=body_te, source=SAMPLE))  # fmt: skip
    db.flush()
