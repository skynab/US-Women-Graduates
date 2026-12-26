#!/usr/bin/env python3
"""Build data/graduates.csv and data/more-fields.csv from the NCES Digest of Education Statistics.

    python scripts/build_data.py --fetch   # download the NCES tables, save snapshots, then build
    python scripts/build_data.py           # rebuild from the saved snapshots only

--fetch saves one CSV per NCES table in data/raw/nces/ (every column of the table, exactly as
published) plus data/raw/nces/sources.json (URLs, titles, retrieval date). The build then picks
the total and female counts for bachelor's, master's and doctor's degrees and checks them.

graduates.csv has the eight majors of the main charts, complete for every year, and is compared
with the 2013 project's dataset in data/raw/2013/. more-fields.csv has ten more majors for the
parity heatmap; their tables have gaps and some end earlier, and missing years are left out.

Standard library only; Python 3.9+.
"""

import argparse
import csv
import datetime
import json
import re
import sys
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "data" / "raw" / "nces"
OUT_CSV = ROOT / "data" / "graduates.csv"
OUT_EXTRA = ROOT / "data" / "more-fields.csv"
DATA_2013 = ROOT / "data" / "raw" / "2013" / "graduates-2013.csv"

# Academic years to include, by starting year: 1970 means 1970-71.
# 2020-21 is the latest year that every one of the tables below covers.
FIRST_YEAR = 1970
LAST_YEAR = 2020

# (field name used on the site, Digest table number, Digest edition that has its latest version)
TABLES = [
    ("All Majors", "318.10", "d23"),
    ("Health", "325.60", "d22"),
    ("Education", "325.40", "d23"),
    ("Psychology", "325.80", "d22"),
    ("Mathematics", "325.65", "d22"),
    ("Business", "325.25", "d22"),
    ("Computer Science", "325.35", "d23"),
    ("Engineering", "325.45", "d22"),
]

# More majors, for the parity heatmap only. Several of these tables were last updated in the 2019
# edition and end in 2017-18, and some list only selected years before the 1980s.
EXTRA_TABLES = [
    ("Agriculture", "325.10", "d22"),
    ("Architecture", "325.15", "d19"),
    ("Biology", "325.20", "d22"),
    ("Communication", "325.30", "d19"),
    ("English", "325.50", "d19"),
    ("Foreign languages", "325.55", "d19"),
    ("Physical sciences", "325.70", "d19"),
    ("Public administration", "325.85", "d19"),
    ("Social sciences and history", "325.90", "d19"),
    ("Visual and performing arts", "325.95", "d22"),
]

# (level name used on the site, word that identifies its column group in the NCES header)
LEVELS = [("Bachelor's", "bachelor"), ("Master's", "master"), ("Doctorate", "doctor")]

# A year cell: "1970-71", or "1999-2000" as NCES writes that one. A trailing footnote marker
# ("2022-23 3" = projected) is allowed; percent-change rows ("2011-12 to 2016-17") are not years.
YEAR_RE = re.compile(r"^(\d{4})-(\d{2}|\d{4})(?: ?\d{1,2})?$")


def table_url(table, edition):
    return f"https://nces.ed.gov/programs/digest/{edition}/tables/dt{edition[1:]}_{table}.asp"


def snapshot_path(table):
    return RAW_DIR / f"table_{table}.csv"


# ---------------------------------------------------------------------------- HTML parsing


class TableParser(HTMLParser):
    """Collects every <table> as rows of (text, colspan, rowspan). Footnote markers in <sup> are dropped."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables = []
        self.stack = []  # open tables (nested tables are kept separately)
        self.cell = None
        self.sup_depth = 0
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self._in_title = True
        elif tag == "table":
            self.stack.append([])
        elif tag == "tr" and self.stack:
            self.stack[-1].append([])
        elif tag in ("td", "th") and self.stack and self.stack[-1]:
            self.cell = {
                "text": [],
                "colspan": int(attrs.get("colspan") or 1),
                "rowspan": int(attrs.get("rowspan") or 1),
            }
        elif tag == "sup":
            self.sup_depth += 1
        elif tag == "br" and self.cell is not None:
            self.cell["text"].append(" ")

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        elif tag in ("td", "th") and self.cell is not None:
            text = re.sub(r"\s+", " ", "".join(self.cell["text"])).strip()
            self.stack[-1][-1].append((text, self.cell["colspan"], self.cell["rowspan"]))
            self.cell = None
        elif tag == "table" and self.stack:
            self.tables.append(self.stack.pop())
        elif tag == "sup" and self.sup_depth:
            self.sup_depth -= 1

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        elif self.cell is not None and not self.sup_depth:
            self.cell["text"].append(data)


def parse_nces_table(html):
    """Returns (title, column labels, data rows) for the main table of an NCES Digest page."""
    parser = TableParser()
    parser.feed(html)
    rows = max(parser.tables, key=len)

    # NCES numbers the leaf columns 1, 2, 3, ... in a row right under the header.
    # Some tables give a value column a second, unnumbered column for footnote markers; those
    # number cells span two columns, so the table is as wide as the sum of their colspans.
    numbered = next(
        i for i, row in enumerate(rows)
        if len(row) > 2 and [c[0] for c in row] == [str(n) for n in range(1, len(row) + 1)]
    )
    width = sum(c[1] for c in rows[numbered])

    # Lay the header rows out on a grid so that colspan/rowspan cells cover every column under them.
    grid = {}
    for r, row in enumerate(rows[:numbered]):
        c = 0
        for text, colspan, rowspan in row:
            while (r, c) in grid:
                c += 1
            for dr in range(rowspan):
                for dc in range(colspan):
                    grid[(r + dr, c + dc)] = text
            c += colspan
    labels = []
    for c in range(width):
        parts = []
        for r in range(numbered):
            text = grid.get((r, c), "")
            if text and (not parts or parts[-1] != text):
                parts.append(text)
        label = " > ".join(parts)
        if labels and label == labels[-1].removesuffix(" (footnote marker)"):
            label += " (footnote marker)"  # the unnumbered column beside a value
        labels.append(label)

    data = []
    for row in rows[numbered + 1:]:
        texts = []
        for text, colspan, _ in row:
            texts.extend([text] + [""] * (colspan - 1))
        if texts and YEAR_RE.match(texts[0]) and len(texts) == width:
            data.append(texts)
    return re.sub(r"\s+", " ", parser.title).strip(), labels, data


# ---------------------------------------------------------------------------- fetch


def fetch_all():
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    sources = []
    for field, table, edition in TABLES + EXTRA_TABLES:
        url = table_url(table, edition)
        print(f"fetching {table} ({field}) from {url}")
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Female-Graduates-InfoVis data build)"})
        with urllib.request.urlopen(req, timeout=60) as resp:
            html = resp.read().decode("utf-8", errors="replace")
        title, labels, data = parse_nces_table(html)
        with open(snapshot_path(table), "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(labels)
            w.writerows(data)
        sources.append({
            "field": field,
            "used_in": "graduates.csv" if (field, table, edition) in TABLES else "more-fields.csv",
            "table": table,
            "edition": edition,
            "title": title,
            "url": url,
            "years": f"{data[0][0]} to {data[-1][0]}",
        })
    manifest = {"retrieved": datetime.date.today().isoformat(), "tables": sources}
    with open(RAW_DIR / "sources.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")


# ---------------------------------------------------------------------------- build


def to_number(text):
    text = text.replace(",", "").strip()
    return int(text) if re.fullmatch(r"\d+", text) else None


def pick_columns(labels, word):
    """Index of the total and the female count for one degree level."""
    cols = [(i, l.lower()) for i, l in enumerate(labels) if word in l.lower()]
    total = next(i for i, l in cols if "total" in l and "percent" not in l and "change" not in l)
    female = next(i for i, l in cols if re.search(r"\bfemales?\b", l) and "percent" not in l)
    return total, female


def load_2013():
    """The 2013 project's dataset (NCES Digest 2011 tables), keyed by (year, field, level)."""
    if not DATA_2013.exists():
        return {}
    with open(DATA_2013, newline="", encoding="utf-8") as f:
        return {(int(r["year"]), r["field"], r["level"]): r for r in csv.DictReader(f)}


SOURCE_2013 = "NCES Digest 2011, via the 2013 project data"


def read_snapshot(table, problems):
    """The saved table's column labels, and its rows keyed by starting year."""
    with open(snapshot_path(table), newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        labels = next(reader)
        data = list(reader)
    by_year = {}
    for row in data:
        match = YEAR_RE.match(row[0])
        start = int(match.group(1))
        if start in by_year:
            problems.append(f"{table}: {row[0]} appears twice")
        row[0] = f"{start}-{(start + 1) % 100:02d}"  # "1999-2000" -> "1999-00", footnotes dropped
        by_year[start] = row
    return labels, by_year


def write_csv(path, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        fields = ["year", "academic_year", "field", "level", "total", "women", "source"]
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def build():
    rows, problems, filled = [], [], []
    old = load_2013()
    for field, table, edition in TABLES:
        source = f"NCES Digest 20{edition[1:]} table {table}"
        labels, by_year = read_snapshot(table, problems)
        for level, word in LEVELS:
            total_col, female_col = pick_columns(labels, word)
            for year in range(FIRST_YEAR, LAST_YEAR + 1):
                academic_year = f"{year}-{(year + 1) % 100:02d}"
                row = by_year.get(year)
                if row is None:
                    # Table 318.10 ("selected years") skips 1970-71 through 1978-79. Those years
                    # come from the 2013 project's data, taken from the Digest 2011 edition.
                    prev = old.get((year, field, level))
                    if prev is None:
                        problems.append(f"{table}: no row for {academic_year}")
                        continue
                    filled.append(f"{field} {level} {academic_year}")
                    rows.append({
                        "year": year, "academic_year": academic_year, "field": field, "level": level,
                        "total": int(prev["total"]), "women": int(prev["women"]), "source": SOURCE_2013,
                    })
                    continue
                total, women = to_number(row[total_col]), to_number(row[female_col])
                if total is None or women is None:
                    problems.append(f"{table} {level} {row[0]}: not a number ({row[total_col]!r}, {row[female_col]!r})")
                    continue
                if women > total or women <= 0:
                    problems.append(f"{table} {level} {row[0]}: women={women} total={total}")
                rows.append({
                    "year": year, "academic_year": academic_year, "field": field, "level": level,
                    "total": total, "women": women, "source": source,
                })

    if filled:
        print(f"{len(filled)} values not in the current tables, taken from the 2013 data: "
              f"{filled[0]} ... {filled[-1]}")
    if problems:
        print("\n".join(problems), file=sys.stderr)
        sys.exit("build stopped: fix the problems above")

    rows.sort(key=lambda r: (r["year"], [t[0] for t in TABLES].index(r["field"]),
                             [l[0] for l in LEVELS].index(r["level"])))
    write_csv(OUT_CSV, rows)
    print(f"wrote {OUT_CSV.relative_to(ROOT)}: {len(rows)} rows, {FIRST_YEAR}-{LAST_YEAR}")
    compare_with_2013(rows, old)


def build_extra():
    """The heatmap's extra majors: every year their tables have, gaps left out."""
    rows, problems = [], []
    for field, table, edition in EXTRA_TABLES:
        source = f"NCES Digest 20{edition[1:]} table {table}"
        labels, by_year = read_snapshot(table, problems)
        for level, word in LEVELS:
            total_col, female_col = pick_columns(labels, word)
            got = []
            for year in range(FIRST_YEAR, LAST_YEAR + 1):
                row = by_year.get(year)
                if row is None:
                    continue
                total, women = to_number(row[total_col]), to_number(row[female_col])
                if total is None or women is None or total == 0:
                    continue  # not available, or no degrees that year
                if women > total:
                    problems.append(f"{table} {level} {row[0]}: women={women} total={total}")
                got.append(year)
                rows.append({
                    "year": year, "academic_year": row[0], "field": field, "level": level,
                    "total": total, "women": women, "source": source,
                })
            if level == LEVELS[0][0]:
                missing = [y for y in range(FIRST_YEAR, (got[-1] if got else FIRST_YEAR) + 1) if y not in got]
                print(f"  {field:<28} {table}: {got[0] if got else '-'}-{got[-1] if got else '-'}, "
                      f"{len(got)} years" + (f", missing {missing[0]}-{missing[-1]} ({len(missing)})" if missing else ""))
    if problems:
        print("\n".join(problems), file=sys.stderr)
        sys.exit("build stopped: fix the problems above")
    order = [t[0] for t in EXTRA_TABLES]
    rows.sort(key=lambda r: (r["year"], order.index(r["field"]), [l[0] for l in LEVELS].index(r["level"])))
    write_csv(OUT_EXTRA, rows)
    print(f"wrote {OUT_EXTRA.relative_to(ROOT)}: {len(rows)} rows")


def compare_with_2013(rows, old):
    """How much NCES has revised the years the 2013 project also had."""
    same = changed = 0
    revisions = []
    for r in rows:
        prev = old.get((r["year"], r["field"], r["level"]))
        if prev is None or r["source"] == SOURCE_2013:
            continue
        for col in ("total", "women"):
            a, b = int(prev[col]), r[col]
            if a == b:
                same += 1
            else:
                changed += 1
                revisions.append((abs(b - a) / a, r["year"], r["field"], r["level"], col, a, b))
    if not same + changed:
        return
    revisions.sort(reverse=True)
    print(f"compared with the 2013 data: {same} values identical, {changed} revised")
    for rel, year, field, level, col, a, b in revisions[:15]:
        print(f"  {year} {field:<16} {level:<10} {col:<5} {a:>9,} -> {b:>9,}  ({rel:.1%})")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fetch", action="store_true", help="download the NCES tables before building")
    args = ap.parse_args()
    if args.fetch:
        fetch_all()
    build()
    build_extra()


if __name__ == "__main__":
    main()
