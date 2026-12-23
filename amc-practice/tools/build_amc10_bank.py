"""Build the complete AMC 10 #1–18 reference bank without redistributing problem text.

The shipped bank contains source references, factual answer letters, study tags,
and PDF regions. The browser loads the publisher's PDF directly. Source text and
solutions are inspected only while maintaining the index. Use --cache-dir with
an OUTSIDE-REPOSITORY directory to reuse previously downloaded source inputs.

Requires PyMuPDF. Regenerates dist/amc10-data.js (or amc10-data.js in the
published folder) and amc10_question_index.csv. It never rewrites AMC 8.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import csv
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

import fitz

from build_bank import BASE, ROOT, fetch, question_regions, topic_for

EXAMS = [str(year) + variant for year in range(2025, 2014, -1) for variant in "AB"]
RETRIEVED_ON = "2026-12-22"
QUESTION_NUMBERS = range(1, 19)

# Include every printed question #1–18. Topic familiarity is addressed by the
# learner's target range, not by silently omitting questions from the bank.

# Source tags sometimes mention an advanced method even when a short elementary
# solution is available. These retained items were explicitly checked by method.
ELEMENTARY_METHODS = {
    "2025A-13": "Area scaling and matching shaded to unshaded rings; no infinite-series formula needed.",
    "2025A-15": "Pythagorean theorem, similar triangles, and two linear equations.",
    "2025A-16": "Enumerate 27 placements and take a weighted average.",
    "2025B-18": "Group consecutive square-root values and use repeating last-digit patterns.",
    "2024B-10": "Similar triangles and subtracting areas; no shoelace formula needed.",
    "2024B-11": "Similar right triangles and subtracting areas; no vectors needed.",
    "2022B-17": "Short repeating remainder patterns for powers of 2 and 3.",
    "2020A-10": "Add seven square-face areas and subtract the touching faces.",
    "2020A-12": "Midpoint similarity and equal-height triangle areas.",
    "2020A-13": "Reflection symmetry and four equally likely first jumps.",
    "2020A-18": "Count odd and even products; no determinant knowledge needed.",
    "2019B-10": "Triangle area and distances to a line; no ellipse theory needed.",
    "2018B-08": "Count toothpick rows and test an integer product; no quadratic formula needed.",
    "2018B-13": "A four-step repeating remainder pattern.",
    "2017B-11": "A percentage table and a ratio; no Bayes theorem formula needed.",
    "2015B-18": "Complementary probability and the average count of heads.",
}


def validate_regions(pdf_bytes, regions, exam):
    """Check every #1–18 crop contains all choices and no neighboring label."""
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    for number in QUESTION_NUMBERS:
        text = "\n".join(doc[part["page"] - 1].get_text(clip=fitz.Rect(part["rect"])) for part in regions[number])
        for letter in "ABCDE":
            if not re.search(r"(?:^|\n)" + letter + r"(?:\n|$)", text):
                raise ValueError(f"{exam} #{number}: missing choice {letter} in crop")
        for part in regions[number]:
            rect = fitz.Rect(part["rect"])
            page = doc[part["page"] - 1]
            if rect.is_empty or not page.rect.contains(rect):
                raise ValueError(f"{exam} #{number}: invalid PDF region")
            for block in page.get_text("dict", clip=rect)["blocks"]:
                for line in block.get("lines", []):
                    label = "".join(span["text"] for span in line["spans"]).strip()
                    match = re.match(r"^(\d{1,2})\.(?:\s|$)", label)
                    if match and abs(line["bbox"][0] - 52.5) < 1.5 and int(match.group(1)) != number:
                        raise ValueError(f"{exam} #{number}: neighboring question in crop")


def read_exam(exam, cache=None):
    source_url = f"{BASE}/past-contests/amc10/{exam}"
    pdf_url = f"{BASE}/images/past-contests/pdf/amc10-{exam}-exam.pdf"
    if cache and (cache / f"{exam}.json").exists() and (cache / f"{exam}.pdf").exists():
        cached = json.loads((cache / f"{exam}.json").read_text())
        if cached["exam"] != exam or cached["sourceUrl"] != source_url or cached["pdfUrl"] != pdf_url:
            raise ValueError(f"{exam}: cache identity mismatch")
        original = cached["questions"]
        pdf_bytes = (cache / f"{exam}.pdf").read_bytes()
    else:
        html = fetch(source_url).decode("utf-8")
        match = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', html)
        if not match:
            raise ValueError(f"{exam}: source metadata unavailable")
        props = json.loads(match.group(1))["props"]["pageProps"]
        original = props["baseQuestions"]
        pdf_bytes = fetch(pdf_url)
    if len(original) != 25:
        raise ValueError(f"{exam}: expected 25 ordered source questions")
    regions, pages = question_regions(pdf_bytes, exam)
    validate_regions(pdf_bytes, regions, exam)
    # The order in the publisher's array is the printed question order. The
    # separate amc8ProblemNumber field is not an exam position or overlap proof.
    answers = "".join(q["answer"].upper() for q in original)
    if not re.fullmatch(r"[A-E]{25}", answers):
        raise ValueError(f"{exam}: invalid answer key")
    audit_path = ROOT / "amc10-answer-audit.json"
    if audit_path.exists():
        audit = json.loads(audit_path.read_text())
        record = next((r for r in audit.get("checks", []) if r["exam"] == exam and r.get("verified")), None)
        if record and answers != record["answers"]:
            raise ValueError(f"{exam}: answer key differs from independently checked snapshot")
    year, variant = int(exam[:4]), exam[-1]
    label = f"{year}" + (" Spring" if year == 2021 else "") + f" AMC 10{variant}"
    paper_id = f"amc10-{exam}"
    questions = []
    for number in QUESTION_NUMBERS:
        short_id = f"{exam}-{number:02}"
        item = original[number - 1]
        tags = [s.strip() for s in item.get("concepts", "").split(";") if s.strip()]
        tier = "foundation" if number <= 7 else "bridge" if number < 10 else "core" if number <= 15 else "stretch"
        band = 1 if number <= 3 else 2 if number <= 7 else 3 if number <= 9 else 4 if number <= 15 else 5
        question = {
            "id": f"amc10-{short_id}", "contest": "AMC10", "exam": exam,
            "paperId": paper_id, "year": year, "variant": variant, "paperLabel": label,
            "number": number, "answer": answers[number - 1], "topic": topic_for(tags),
            "tags": tags, "band": band, "practiceTier": tier,
            "sourceUrl": source_url, "solutionUrl": f"{source_url}/problem/{number}",
            "answerKeyUrl": f"{source_url}/answers", "pdfUrl": pdf_url,
            "pdfParts": regions[number], "copyright": "© Mathematical Association of America",
        }
        if short_id in ELEMENTARY_METHODS:
            question["selectionNote"] = ELEMENTARY_METHODS[short_id]
        questions.append(question)
    paper = {
        "id": paper_id, "paperId": paper_id, "contest": "AMC10", "exam": exam,
        "year": year, "variant": variant, "label": label,
        "pdfUrl": pdf_url, "pages": pages, "bytes": len(pdf_bytes),
        "sha256": hashlib.sha256(pdf_bytes).hexdigest(),
        "answers": f"{source_url}/answers", "solutions": f"{source_url}/solutions",
    }
    return exam, questions, paper


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", type=Path)
    args = parser.parse_args()
    if args.cache_dir and args.cache_dir.resolve().is_relative_to(ROOT.resolve()):
        raise ValueError("Keep downloaded question text and PDFs outside the repository")
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        records = {exam: (questions, paper) for exam, questions, paper in pool.map(lambda exam: read_exam(exam, args.cache_dir), EXAMS)}
    questions = [q for exam in EXAMS for q in records[exam][0]]
    if len({q["id"] for q in questions}) != len(questions):
        raise ValueError("Duplicate question IDs")
    if len(questions) != len(EXAMS) * len(QUESTION_NUMBERS):
        raise ValueError("Incomplete #1–18 bank")
    for exam in EXAMS:
        if [q["number"] for q in records[exam][0]] != list(QUESTION_NUMBERS):
            raise ValueError(f"{exam}: incomplete printed question range")
    data = {
        "meta": {
            "version": 2, "contest": "AMC10", "exams": EXAMS,
            "years": list(range(2025, 2014, -1)), "questionCount": len(questions),
            "retrievedOn": RETRIEVED_ON,
            "source": "LIVE by Po-Shen Loh — MAA-authorized past contest archive",
            "sourceUrl": f"{BASE}/past-contests/amc10",
            "copyright": "Problems © Mathematical Association of America. Viewed from source PDFs.",
            "coverage": "Every question #1–18 from 22 AMC 10A/B papers in 2015–2025; the 2021 papers are the spring contests.",
            "questionRange": [1, 18],
            "selectionMethod": "All printed questions #1–18 are included, without topic or prerequisite exclusions. Learners choose a target range or use a placement-based recommendation.",
            "difficultyMethod": "Foundation #1–7, bridge #8–9, core #10–15, stretch #16–18. Target AMC 8 ranges are approximate practice-selection guides, not calibrated difficulty equivalents or official MAA ratings.",
            "topicMethod": "Five study categories assigned from the source's concept tags; not official MAA categories.",
            "practiceCounts": dict(Counter(q["practiceTier"] for q in questions)),
            "papers": [records[exam][1] for exam in EXAMS],
        },
        "questions": questions,
    }
    runtime_root = ROOT / "dist" if (ROOT / "dist").is_dir() else ROOT
    (runtime_root / "amc10-data.js").write_text("/* AMC 10 #1–18 references and answer letters; no reproduced problem text. */\nwindow.AMC10_BANK = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    with (ROOT / "amc10_question_index.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["ID", "Paper", "Original question", "Answer", "Practice tier", "Study topic", "Concepts", "PDF URL", "Solution URL"])
        for q in questions:
            writer.writerow([q["id"], q["paperLabel"], q["number"], q["answer"], q["practiceTier"], q["topic"], "; ".join(q["tags"]), q["pdfUrl"], q["solutionUrl"]])
    print(json.dumps({"questions": len(questions), "papers": len(records), "tiers": data["meta"]["practiceCounts"], "topics": dict(Counter(q["topic"] for q in questions))}, indent=2))


if __name__ == "__main__":
    main()
