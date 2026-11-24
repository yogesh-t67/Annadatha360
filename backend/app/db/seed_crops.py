"""Initial crop catalog for AP/Telangana. Telugu names verified by a native speaker on 2026-10-16.

Add languages by adding keys (e.g. "hi") — the column is a JSON LocalizedText, no schema change needed.

Migration 0001 inserts this list. Editing it does NOT update existing databases — ship
changes as a new data migration as well.
"""

CROPS: list[dict] = [
    {"code": "paddy", "category": "cereal", "name": {"en": "Paddy", "te": "వరి"}},
    {"code": "maize", "category": "cereal", "name": {"en": "Maize", "te": "మొక్కజొన్న"}},
    {"code": "jowar", "category": "cereal", "name": {"en": "Jowar", "te": "జొన్న"}},
    {"code": "red_gram", "category": "pulse", "name": {"en": "Red Gram (Tur)", "te": "కంది"}},
    {"code": "bengal_gram", "category": "pulse", "name": {"en": "Bengal Gram", "te": "శనగ"}},
    {"code": "black_gram", "category": "pulse", "name": {"en": "Black Gram", "te": "మినుము"}},
    {"code": "green_gram", "category": "pulse", "name": {"en": "Green Gram", "te": "పెసర"}},
    {"code": "groundnut", "category": "oilseed", "name": {"en": "Groundnut", "te": "వేరుశనగ"}},
    {"code": "sunflower", "category": "oilseed", "name": {"en": "Sunflower", "te": "పొద్దుతిరుగుడు"}},
    {"code": "castor", "category": "oilseed", "name": {"en": "Castor", "te": "ఆముదం"}},
    {"code": "oil_palm", "category": "oilseed", "name": {"en": "Oil Palm", "te": "ఆయిల్ పామ్"}},
    {"code": "cotton", "category": "commercial", "name": {"en": "Cotton", "te": "పత్తి"}},
    {"code": "sugarcane", "category": "commercial", "name": {"en": "Sugarcane", "te": "చెరకు"}},
    {"code": "chilli", "category": "spice", "name": {"en": "Chilli", "te": "మిరప"}},
    {"code": "turmeric", "category": "spice", "name": {"en": "Turmeric", "te": "పసుపు"}},
    {"code": "tomato", "category": "vegetable", "name": {"en": "Tomato", "te": "టమాటా"}},
    {"code": "onion", "category": "vegetable", "name": {"en": "Onion", "te": "ఉల్లి"}},
    {"code": "mango", "category": "fruit", "name": {"en": "Mango", "te": "మామిడి"}},
    {"code": "banana", "category": "fruit", "name": {"en": "Banana", "te": "అరటి"}},
    # Added 2026-11-24 for imported farmer lists (migration 0031). Telugu names as written in those lists.
    {"code": "lemon", "category": "fruit", "name": {"en": "Lemon", "te": "నిమ్మ"}},
    {"code": "vegetables", "category": "vegetable", "name": {"en": "Vegetables", "te": "కూరగాయలు"}},
    {"code": "flowers", "category": "commercial", "name": {"en": "Flowers", "te": "పూల పంటలు"}},
    {"code": "papaya", "category": "fruit", "name": {"en": "Papaya", "te": "బొప్పాయి"}},
    {"code": "guava", "category": "fruit", "name": {"en": "Guava", "te": "జామ"}},
    {"code": "cashew", "category": "commercial", "name": {"en": "Cashew", "te": "జీడిమామిడి"}},
    {"code": "cocoa", "category": "commercial", "name": {"en": "Cocoa", "te": "కోకో"}},
    {"code": "arecanut", "category": "commercial", "name": {"en": "Arecanut", "te": "వక్క"}},
    {"code": "sweet_lime", "category": "fruit", "name": {"en": "Sweet Lime (Batavia)", "te": "బత్తాయి"}},
    {"code": "black_pepper", "category": "spice", "name": {"en": "Black Pepper", "te": "మిరియాలు"}},
    {"code": "dragon_fruit", "category": "fruit", "name": {"en": "Dragon Fruit", "te": "డ్రాగన్ ఫ్రూట్"}},
    {"code": "ber", "category": "fruit", "name": {"en": "Ber (Jujube)", "te": "రేగు"}},
    {"code": "green_manure", "category": "other", "name": {"en": "Green Manure Crops", "te": "పచ్చిరొట్ట పంటలు"}},
    {"code": "sesame", "category": "oilseed", "name": {"en": "Sesame", "te": "నువ్వులు"}},
    {"code": "foxtail_millet", "category": "cereal", "name": {"en": "Foxtail Millet", "te": "కొర్రలు"}},
    {"code": "coconut", "category": "commercial", "name": {"en": "Coconut", "te": "కొబ్బరి"}},
]
