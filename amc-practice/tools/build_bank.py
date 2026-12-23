"""Build a reference index, not a redistribution of AMC question text.

Source question text and PDFs are read in memory to identify topics and page
coordinates. The saved app contains metadata and answer letters only. The PDF
reader obtains the published papers directly from the source in the browser.
Requires PyMuPDF for this maintenance task; the finished app has no Python
package dependency.
"""
from __future__ import annotations

import concurrent.futures
import csv
import datetime
import hashlib
import json
import re
import urllib.request
from collections import Counter
from pathlib import Path

import fitz

ROOT = Path(__file__).resolve().parents[1]
YEARS = [2026, 2025, 2024, 2023, 2022, *range(2020, 2010, -1)]
BASE = "https://live.poshenloh.com"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "AMC8PersonalStudyIndex/1.0"})
    with urllib.request.urlopen(req, timeout=45) as response:
        return response.read()


def topic_for(tags):
    t = "; ".join(tags).lower()
    tag_set = {tag.lower() for tag in tags}
    if re.search(r"probab|counting|combinat|permutation|combination|pigeonhole|inclusion.exclusion|arrangement|stars and bars", t) or tag_set.intersection({"multiplication principle", "bijection", "lattice paths", "catalan number", "pascal’s triangle", "partitions and compositions", "random walk", "tree diagram"}):
        return "Counting & Probability"
    if re.search(r"geometry|triangle|circle|polygon|rectangle|area|perimeter|volume|angle|cube|cuboid|prism|pythagor|similar|tangent|chord|radius|diameter|symmetr|rotat|reflect|trapezoid|quadrilateral|parallelogram|rhombus|polyhed|net |nets|tiling|spatial|coordinate|lattice|side length|distance formula", t) or tag_set.intersection({"arc", "annulus", "sector", "circumference", "cylinder", "diagonal", "midpoint", "paper folding"}):
        return "Geometry"
    if re.search(r"mean|median|\bmode\b|statistic|data|chart|table|graph interpretation|logic|logical|venn|truth|deduction|ordering|ranking|tournament|strategy|game|calendar", t) or tag_set.intersection({"magic square", "graph theory", "invariant", "process simulation", "range"}):
        return "Logic & Data"
    if re.search(r"algebra|equation|linear|quadratic|polynomial|function|system of|inequal|sequence|series|pattern|\brate\b|speed|distance|mixture|age problem|arithmetic progression|geometric progression", t) or tag_set.intersection({"difference of squares", "absolute value", "substitution", "custom operation", "ages", "recursion", "summation", "telescoping"}):
        return "Algebra"
    return "Arithmetic"


def question_regions(pdf_bytes, year):
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    starts = []
    for pi, page in enumerate(doc):
        for block in page.get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                text = "".join(span["text"] for span in line["spans"]).strip()
                # In this source's exam layout question labels start at x=52.5.
                # A strict left edge avoids decimal answer choices and numbers
                # embedded in mathematical expressions.
                match = re.match(r"^(\d{1,2})\.(?:\s|$)", text)
                if match and abs(line["bbox"][0] - 52.5) < 1.5:
                    n = int(match.group(1))
                    if 1 <= n <= 25:
                        starts.append((n, pi, float(line["bbox"][1])))
    if [s[0] for s in starts] != list(range(1, 26)):
        raise ValueError(f"{year}: unexpected question anchors {starts}")
    out = {}
    for i, (n, p0, y0) in enumerate(starts):
        next_start = starts[i + 1] if i + 1 < len(starts) else None
        p1 = next_start[1] if next_start else len(doc) - 1
        parts = []
        for pi in range(p0, p1 + 1):
            page = doc[pi]
            top = max(30, y0 - 8) if pi == p0 else 38
            if next_start and pi == p1:
                bottom = next_start[2] - 13
            else:
                # Include every text/image/vector on this problem's page, but
                # trim empty paper below it. Diagrams are frequently vectors.
                bottoms = [b[3] for b in page.get_text("blocks") if b[1] >= top - 4]
                bottoms += [d["rect"].y1 for d in page.get_drawings() if d["rect"].y0 >= top - 4]
                bottom = min(float(page.rect.height) - 30, max(bottoms + [top + 30]) + 12)
            if bottom <= top + 8:
                continue
            parts.append({
                "page": pi + 1,
                "rect": [42, round(top, 2), 570, round(bottom, 2)],
                "pageWidth": float(page.rect.width),
                "pageHeight": float(page.rect.height),
            })
        if not parts:
            raise ValueError(f"No PDF region for {year} Q{n}")
        out[n] = parts
    return out, len(doc)


def read_year(year):
    source_url = f"{BASE}/past-contests/amc8/{year}"
    raw = fetch(source_url).decode("utf-8")
    match = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', raw)
    if not match:
        raise ValueError(f"Missing source data: {year}")
    original = json.loads(match.group(1))["props"]["pageProps"]["baseQuestions"]
    if len(original) != 25:
        raise ValueError(f"{year}: {len(original)} questions, expected 25")
    pdf_url = f"{BASE}/images/past-contests/pdf/amc8-{year}-exam.pdf"
    pdf_bytes = fetch(pdf_url)
    regions, pages = question_regions(pdf_bytes, year)
    questions = []
    # The source's amc8ProblemNumber field is NOT the printed position and
    # contains repeated values. Its displayed exam order is the array order.
    # The independently parsed PDF anchors establish the positions 1 through 25.
    for n, item in enumerate(original, start=1):
        answer = item["answer"].upper()
        if answer not in "ABCDE" or len(answer) != 1:
            raise ValueError(f"Invalid answer {year} #{n}: {answer}")
        tags = [s.strip() for s in item.get("concepts", "").split(";") if s.strip()]
        questions.append({
            "id": f"amc8-{year}-{n:02}",
            "year": year,
            "number": n,
            "answer": answer,
            "topic": topic_for(tags),
            "tags": tags,
            "band": (n - 1) // 5 + 1,
            "sourceUrl": source_url,
            "solutionUrl": f"{source_url}/{n}",
            "answerKeyUrl": f"{source_url}/answers",
            "pdfUrl": pdf_url,
            "pdfParts": regions[n],
            "copyright": "© Mathematical Association of America",
        })
    return year, questions, {"year": year, "pdfUrl": pdf_url, "pages": pages, "bytes": len(pdf_bytes), "sha256": hashlib.sha256(pdf_bytes).hexdigest(), "answers": f"{source_url}/answers", "solutions": f"{source_url}/solutions"}


def main():
    records = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for year, questions, paper in pool.map(read_year, YEARS):
            records[year] = (questions, paper)
            print(f"Verified {year}: {len(questions)} questions, {paper['pages']} PDF pages", flush=True)
    questions = [q for y in YEARS for q in records[y][0]]
    if len({q["id"] for q in questions}) != 375:
        raise ValueError("Question identifiers must be unique across all 375 items")
    data = {
        "meta": {
            "version": 1,
            "years": YEARS,
            "questionCount": len(questions),
            "retrievedOn": "2026-12-21",
            "source": "LIVE by Po-Shen Loh — MAA-authorized past contest archive",
            "sourceUrl": f"{BASE}/past-contests/amc8",
            "copyright": "Problems © Mathematical Association of America. Viewed from the source PDFs.",
            "coverage": "15 most recent completed contests, 2011–2026; no contest in 2021.",
            "papers": [records[y][1] for y in YEARS],
            "topicMethod": "Study categories assigned from the source's concept tags; not official MAA categories.",
            "difficultyMethod": "Five bands based on original question position (1–5, 6–10, 11–15, 16–20, 21–25); not a calibrated difficulty estimate.",
        },
        "questions": questions,
    }
    (ROOT / "dist" / "data.js").write_text("/* Reference metadata and answer letters; no reproduced question text. */\nwindow.AMC8_BANK = " + json.dumps(data, separators=(",", ":"), ensure_ascii=False) + ";\n", encoding="utf-8")
    with (ROOT / "question_index.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["ID", "Year", "Original question", "Answer", "Study topic", "Position band", "Concepts", "Paper URL", "Solution URL"])
        for q in questions:
            writer.writerow([q["id"], q["year"], q["number"], q["answer"], q["topic"], q["band"], "; ".join(q["tags"]), q["pdfUrl"], q["solutionUrl"]])
    print("Total:", len(questions), "Topic distribution:", dict(Counter(q["topic"] for q in questions)))


if __name__ == "__main__":
    main()
