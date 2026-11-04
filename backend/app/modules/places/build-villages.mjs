#!/usr/bin/env node
/**
 * Builds villages.json (every mandal and village of AP and Telangana) from the Local Government Directory.
 *
 * LGD's own downloads sit behind a captcha, so we use the daily mirror of its exports:
 *   https://github.com/ramSeraph/opendata/releases/tag/lgd-parquet-latest
 * Download into one folder: villages.*.parquet, gp_mapping.*.parquet, pri_local_bodies.*.parquet
 *
 *   cd <a scratch folder> && npm i hyparquet hyparquet-compressors
 *   node <repo>/backend/app/modules/places/build-villages.mjs <folder with the parquet files>
 *
 * Output: backend/app/modules/places/villages.json, keyed by the ERP district code ("ap-guntur"), so it lines up
 * with vendor service areas and the app's district list (app/services/districts.py).
 *   { "source": …, "districts": { "ap-guntur": [[mandal_code, name, name_te|null, [[village_code, name, name_te|null], …]], …] } }
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const lgdDir = process.argv[2];
if (!lgdDir) throw new Error("usage: node build-villages.mjs <folder with the LGD parquet files>");

// hyparquet comes from the folder you run this in, so the repo doesn't need it.
const req = createRequire(join(process.cwd(), "/"));
const { asyncBufferFromFile, parquetReadObjects } = await import(pathToFileURL(req.resolve("hyparquet")));
const { compressors } = await import(pathToFileURL(req.resolve("hyparquet-compressors")));

const STATES = { 28: "AP", 36: "TG" };

async function read(prefix) {
  const name = readdirSync(lgdDir).find((f) => f.startsWith(prefix) && f.endsWith(".parquet"));
  if (!name) throw new Error(`${prefix}*.parquet not found in ${lgdDir}`);
  const rows = await parquetReadObjects({ file: await asyncBufferFromFile(join(lgdDir, name)), compressors });
  return { rows: rows.filter((r) => STATES[r.state_code]), date: name.split(".")[1] };
}

// ---- Districts: LGD name → the app's district code ----
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const appDistricts = [
  ...readFileSync(join(here, "../../services/districts.py"), "utf8").matchAll(/\("([^"]+)", "(AP|TG)"/g),
].map(([, name, state]) => ({ name, state, code: `${state.toLowerCase()}-${slug(name)}` }));
// LGD spells a few differently from the app.
const ALIASES = { jangoan: "Jangaon", jagitial: "Jagtial", jayashankarbhupalapally: "Jayashankar Bhupalpally" };
function districtCode(lgdName, state) {
  const want = squash(ALIASES[squash(lgdName)] ?? lgdName);
  const d = appDistricts.find((x) => x.state === state && squash(x.name) === want);
  if (!d) throw new Error(`No app district for LGD "${lgdName}" (${state}): add it to ALIASES`);
  return d.code;
}

// ---- Telugu names ----
const telugu = (s) => (s && /[ఀ-౿]/.test(s) ? s.trim() : null);
// Most AP villages have no Telugu name in LGD, but their gram panchayat does. A panchayat is usually named after its
// main village, so use the panchayat's Telugu name only where the English names are the same.
const gpTe = new Map((await read("pri_local_bodies")).rows.map((g) => [g.local_body_code, telugu(g.local_body_name_local)]));
const villageGp = new Map();
for (const m of (await read("gp_mapping")).rows) {
  if (squash(m.village_name) === squash(m.local_body_name)) villageGp.set(m.village_code, m.local_body_code);
}

// ---- Build ----
const { rows: villages, date } = await read("villages");
const districts = {};
const mandals = new Map(); // subdistrict_code → [code, name, te, villages]
let skipped = 0;
let fromGp = 0;
for (const v of villages) {
  if (/^un-?inhabit/i.test(v.village_status ?? "")) {
    skipped++;
    continue; // nobody lives there
  }
  let mandal = mandals.get(v.subdistrict_code);
  if (!mandal) {
    mandal = [Number(v.subdistrict_code), v.subdistrict_name.trim(), null, []];
    mandals.set(v.subdistrict_code, mandal);
    (districts[districtCode(v.district_name, STATES[v.state_code])] ??= []).push(mandal);
  }
  let te = telugu(v.village_name_local);
  if (!te && villageGp.has(v.village_code)) {
    te = gpTe.get(villageGp.get(v.village_code)) ?? null;
    if (te) fromGp++;
  }
  mandal[3].push([Number(v.village_code), v.village_name.trim(), te]);
}

const byName = (a, b) => a[1].localeCompare(b[1], "en");
for (const list of Object.values(districts)) {
  list.sort(byName);
  for (const mandal of list) {
    mandal[3].sort(byName);
    // LGD has no Telugu mandal names; a mandal is named after its headquarters village, so borrow that one's.
    mandal[2] = mandal[3].find((v) => squash(v[1]) === squash(mandal[1]) && v[2])?.[2] ?? null;
  }
}

const out = { source: `Local Government Directory (lgdirectory.gov.in), ${date}`, districts };
writeFileSync(join(here, "villages.json"), JSON.stringify(out));

const all = Object.values(districts).flat();
const vs = all.flatMap((m) => m[3]);
console.log(
  `${Object.keys(districts).length} districts, ${all.length} mandals (${all.filter((m) => m[2]).length} in Telugu), ` +
    `${vs.length} villages (${vs.filter((v) => v[2]).length} in Telugu, ${fromGp} of them from panchayats); ` +
    `${skipped} uninhabited skipped`,
);
const missing = appDistricts.filter((d) => !districts[d.code]).map((d) => d.code);
if (missing.length) console.log(`Not in LGD yet (farmers there type their village): ${missing.join(", ")}`);
