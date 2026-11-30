"""Fill the Telugu names LGD doesn't have (about a third of villages, half the mandals) in villages.json.

LGD gives many places only in English, so a Telugu farmer saw a list mixing Telugu and English. The spelling is
learned from the places that do have both names (Kothapalle ↔ కొత్తపల్లె): whole words first, then a word split
into known parts (Kotha + palle), then phonetic rules. Names LGD has are never changed.

    python backend/app/modules/places/fill_telugu.py          # fill villages.json in place
    python backend/app/modules/places/fill_telugu.py --check  # accuracy on names LGD has (leave-one-out)

Run it again after build-villages.mjs.
"""

import json
import re
import sys
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).parent / "villages.json"
TELUGU = re.compile("[ఀ-౿]")
VIRAMA, ANUSVARA = "్", "ం"

# Common place-name endings (also learned from data; these cover words seen only once).
SUFFIXES = {
    "palle": "పల్లె",
    "palli": "పల్లి",
    "pally": "పల్లి",
    "peta": "పేట",
    "pet": "పేట",
    "puram": "పురం",
    "padu": "పాడు",
    "palem": "పాలెం",
    "gudem": "గూడెం",
    "guda": "గూడ",
    "konda": "కొండ",
    "varam": "వరం",
    "cheruvu": "చెరువు",
    "kota": "కోట",
    "wada": "వాడ",
    "vada": "వాడ",
    "nagar": "నగర్",
    "puri": "పురి",
    "lanka": "లంక",
    "dinne": "దిన్నె",
    "valasa": "వలస",
    "kunta": "కుంట",
    "thanda": "తండా",
    "tanda": "తండా",
    "gutta": "గుట్ట",
    "gudi": "గుడి",
    "kallu": "కల్లు",
    "pur": "పూర్",
    "abad": "ాబాద్",
    "bad": "బాద్",
    "gaon": "గావ్",
    "ghat": "ఘాట్",
    "vaka": "వాక",
    "veedu": "వీడు",
    "metta": "మెట్ట",
    "pudi": "పూడి",
    "parru": "పర్రు",
    "rru": "ర్రు",
}

VOWELS = [  # latin, independent letter, sign after a consonant
    ("aa", "ఆ", "ా"),
    ("ai", "ఐ", "ై"),
    ("au", "ఔ", "ౌ"),
    ("ou", "ఔ", "ౌ"),
    ("ee", "ఈ", "ీ"),
    ("ii", "ఈ", "ీ"),
    ("oo", "ఊ", "ూ"),
    ("uu", "ఊ", "ూ"),
    ("a", "అ", ""),
    ("i", "ఇ", "ి"),
    ("u", "ఉ", "ు"),
    ("e", "ఎ", "ె"),
    ("o", "ఒ", "ొ"),
    ("y", "ఇ", "ి"),
]
CONSONANTS = [
    ("ksh", "క్ష"),
    ("chh", "ఛ"),
    ("kh", "ఖ"),
    ("gh", "ఘ"),
    ("ch", "చ"),
    ("jh", "ఝ"),
    ("th", "త"),
    ("dh", "ధ"),
    ("ph", "ఫ"),
    ("bh", "భ"),
    ("sh", "ష"),
    ("x", "క్స"),
    ("q", "క"),
    ("k", "క"),
    ("g", "గ"),
    ("c", "క"),
    ("j", "జ"),
    ("t", "ట"),
    ("d", "డ"),
    ("n", "న"),
    ("p", "ప"),
    ("b", "బ"),
    ("m", "మ"),
    ("y", "య"),
    ("r", "ర"),
    ("l", "ల"),
    ("v", "వ"),
    ("w", "వ"),
    ("s", "స"),
    ("h", "హ"),
    ("f", "ఫ"),
    ("z", "జ"),
]


def phonetic(w: str) -> str:
    """Letter-by-letter spelling: the last resort."""
    out, i, after_consonant = "", 0, False
    while i < len(w):
        # y between vowels / at the start is a consonant; after a consonant at the end it's a vowel (Pally)
        c = next((c for c in CONSONANTS if w.startswith(c[0], i)), None)
        if c and not (c[0] == "y" and after_consonant):
            latin, tel = c
            nxt = w[i + 1 : i + 2]
            if (
                latin in ("n", "m")
                and nxt
                and nxt != latin
                and nxt not in "aeiouy"
                and after_consonant is False
                and out
            ):
                out += ANUSVARA
                i += 1
                continue
            if after_consonant:
                out += VIRAMA
            # Telugu place names: "tt" is త్త (Kottur, Hattigutta) and a word-initial "t" is usually త (Tippa)
            if latin == "t" and (i == 0 or w[i - 1 : i] == "t" or w[i + 1 : i + 2] == "t"):
                tel = "త"
            out += tel
            after_consonant = True
            i += len(latin)
            continue
        v = next((v for v in VOWELS if w.startswith(v[0], i)), None)
        if v:
            out += v[2] if after_consonant else v[1]
            after_consonant = False
            i += len(v[0])
            continue
        i += 1
    return out + (VIRAMA if after_consonant else "")


def words(name: str) -> list[str]:
    return re.sub(r"\(.*?\)", " ", name).replace("-", " ").replace(".", " ").lower().split()


def learn(pairs: list[tuple[str, str]]) -> dict[str, str]:
    """English word → most common Telugu spelling, from names with the same number of words in both scripts."""
    seen: dict[str, Counter] = defaultdict(Counter)
    for en, te in pairs:
        ew, tw = words(en), re.sub(r"\(.*?\)", " ", te).replace("-", " ").replace(".", " ").split()
        if len(ew) == len(tw):
            for e, t in zip(ew, tw, strict=True):
                if e.isalpha() and TELUGU.search(t):
                    seen[e][t] += 1
    return {e: c.most_common(1)[0][0] for e, c in seen.items()}


class Speller:
    def __init__(self, dictionary: dict[str, str]):
        self.dict = dictionary
        self.parts = {**{k: v for k, v in dictionary.items() if len(k) >= 4}, **SUFFIXES}
        self.word = lru_cache(maxsize=None)(self._word)

    def _word(self, w: str) -> str:
        if w in self.dict:
            return self.dict[w]
        # Split into known parts, preferring few long parts; unknown stretches are spelled phonetically.
        n = len(w)
        best: list[tuple[int, str] | None] = [None] * (n + 1)  # (cost, telugu) for w[:i]
        best[0] = (0, "")
        for i in range(n):
            if best[i] is None:
                continue
            cost, tel = best[i]
            for j in range(i + 1, n + 1):
                piece = w[i:j]
                if piece in self.parts and (len(piece) >= 3):
                    cand = (cost + 1, tel + self.parts[piece])
                elif j - i <= 12:
                    cand = (cost + 3 + (j - i), tel + phonetic(piece))  # unknown letters cost more
                else:
                    continue
                if best[j] is None or cand[0] < best[j][0]:
                    best[j] = cand
        return best[n][1]

    def name(self, en: str) -> str:
        return " ".join(self.word(w) for w in words(en) if w.isalpha()) or en


def all_places(data):
    for rows in data["districts"].values():
        for m in rows:
            yield m
            yield from m[3]


def check(data) -> None:
    pairs = [(p[1], p[2]) for p in all_places(data) if p[2]]
    # Leave-one-out by halves: learn from one half, test on the other.
    a, b = pairs[::2], pairs[1::2]
    sp = Speller(learn(a))
    ok = sum(sp.name(en) == re.sub(r"\s*\(.*?\)", "", te).strip() for en, te in b)
    print(f"exact match on names it hasn't seen: {ok}/{len(b)} = {ok / len(b):.0%}")
    for en, te in b[:15]:
        print(f"  {en:28} LGD {te:20} ours {sp.name(en)}")


def main() -> None:
    data = json.loads(DATA.read_text(encoding="utf-8"))
    if "--check" in sys.argv:
        check(data)
        return
    sp = Speller(learn([(p[1], p[2]) for p in all_places(data) if p[2]]))
    filled = 0
    for rows in data["districts"].values():
        for m in rows:
            if not m[2]:
                m[2] = sp.name(m[1])
                filled += 1
            for v in m[3]:
                if not v[2]:
                    v[2] = sp.name(v[1])
                    filled += 1
    data["telugu_filled"] = "names missing in LGD spelled by fill_telugu.py"
    DATA.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"filled {filled} Telugu names")


if __name__ == "__main__":
    main()
