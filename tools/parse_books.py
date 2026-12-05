"""Turn the two workbooks' contents pages into a page map:
book -> grades -> sections -> items (title, first page, last page, kind)."""
import json, re, sys

DASH = "[–—\\-�·:]"

def lines(t):
    return [l.strip() for l in (t or "").split("\n") if l.strip()]

def header(t):
    ls = lines(t)
    return ls[0].upper() if ls else ""

def grade_starts(pages, prefix):
    """First page whose header names each grade."""
    starts = {}
    for i, t in enumerate(pages):
        m = re.search(prefix + r" GRADE (\d)\b", header(t))
        if m and m.group(1) not in starts:
            starts[m.group(1)] = i + 1
    return starts

def finish_items(items, g_start, g_end):
    items.sort(key=lambda x: x["start"])
    for k, it in enumerate(items):
        nxt = items[k + 1]["start"] if k + 1 < len(items) else g_end + 1
        it["end"] = max(it["start"], nxt - 1)
    return items

def build(pages, gstarts, parse_grade):
    grades = []
    keys = sorted(gstarts, key=lambda g: gstarts[g])
    for gi, g in enumerate(keys):
        g_start = gstarts[g]
        g_end = (gstarts[keys[gi + 1]] - 1) if gi + 1 < len(keys) else len(pages)
        sections = parse_grade(pages, g, g_start, g_end)
        flat = [it for s in sections for it in s["items"]]
        finish_items(flat, g_start, g_end)
        grades.append({"grade": g, "start": g_start, "end": g_end, "sections": sections})
    return grades

# ---------------- Math ----------------
def parse_math_grade(pages, g, g_start, g_end):
    toc = [l for i in range(g_start - 1, g_end) if re.search(r"GRADE %s / CONTENTS" % g, header(pages[i])) for l in lines(pages[i])[2:]]
    sections, cur, start_finish = [], None, []
    mode = None
    for l in toc:
        mu = re.match(r"^Unit (\d+)\s*" + DASH + r"\s*(.+)$", l)
        if mu:
            cur = {"title": "Unit %s: %s" % (mu.group(1), mu.group(2).strip()), "kind": "unit", "items": []}
            sections.append(cur); mode = "unit"; continue
        if l.startswith("Start and finish"):
            mode = "sf"; continue
        mi = re.match(r"^(.*\S)\s+(\d{1,4})$", l)
        if not mi:
            continue
        title, page = mi.group(1).strip(), int(mi.group(2))
        if not (g_start <= page <= g_end):
            continue
        if mode == "unit" and cur is not None:
            m2 = re.match(r"^L(\d+)\s+(.+)$", title)
            kind = "lesson" if m2 else ("test" if "test" in title.lower() else "opener")
            cur["items"].append({"title": ("Lesson %s: %s" % (int(m2.group(1)), m2.group(2))) if m2 else title, "start": page, "kind": kind})
        elif mode == "sf":
            start_finish.append((title, page))
    return wrap_start_finish(sections, start_finish)

def wrap_start_finish(sections, sf):
    first_unit = min((it["start"] for s in sections for it in s["items"]), default=10**9)
    ref_words = ("solution", "answer key", "glossary", "standards", "mastery tracker", "anthology")
    start = {"title": "Getting started", "kind": "start", "items": []}
    finish = {"title": "End of year", "kind": "finish", "items": []}
    ref = {"title": "Reference pages (for the parent)", "kind": "reference", "items": []}
    for title, page in sf:
        low = title.lower()
        if any(w in low for w in ref_words):
            kind = "reading" if "anthology" in low else "reference"
            (finish if kind == "reading" else ref)["items"].append({"title": title, "start": page, "kind": kind})
        elif page < first_unit:
            start["items"].append({"title": title, "start": page, "kind": "lesson" if "check" in low else "intro"})
        else:
            finish["items"].append({"title": title, "start": page, "kind": "test"})
    out = [s for s in [start] if s["items"]] + sections + [s for s in [finish, ref] if s["items"]]
    return out

# ---------------- English ----------------
def parse_english_grade(pages, g, g_start, g_end):
    # grade contents page: the non-unit parts and every unit's opener page
    sf, unit_pages = [], []
    for i in range(g_start - 1, min(g_start + 4, g_end)):
        t = pages[i]
        if "Grade %s contents" % g not in t:
            continue
        for l in lines(t)[2:]:
            mi = re.match(r"^(.*\S)\s+(\d{1,4})$", l)
            if mi and g_start <= int(mi.group(2)) <= g_end:
                sf.append((mi.group(1).strip(), int(mi.group(2))))
        break
    sections, rest = [], []
    for title, page in sf:
        h = header(pages[page - 1])
        if re.search(r"GRADE %s / UNIT (\d+)" % g, h):
            num = re.search(r"UNIT (\d+)", h).group(1)
            sec = {"title": "Unit %s: %s" % (num, title), "kind": "unit", "items": [{"title": "Unit opener", "start": page, "kind": "opener"}]}
            for l in lines(pages[page - 1])[2:]:
                ml = re.match(r"^(\d+\.\d+)\s+(.+?)\s+(\d{1,4})$", l)
                if ml:
                    sec["items"].append({"title": "Lesson %s: %s" % (ml.group(1), ml.group(2)), "start": int(ml.group(3)), "kind": "lesson"})
                mc = re.match(r"^Take this unit.s check\s+(\d{1,4})$", l)
                if mc:
                    sec["items"].append({"title": "Unit check", "start": int(mc.group(1)), "kind": "test"})
            sections.append(sec)
        else:
            rest.append((title, page))
    return wrap_start_finish(sections, rest)

def main():
    eng = json.load(open(sys.argv[1], encoding="utf-8"))
    mat = json.load(open(sys.argv[2], encoding="utf-8"))
    books = [
        {"id": "english", "title": "English Mastery, Grades 3–6", "file": "English_Mastery_Grades_3-6.pdf", "pages": len(eng),
         "grades": build(eng, grade_starts(eng, "ENGLISH MASTERY"), parse_english_grade)},
        {"id": "math", "title": "Mathematics Mastery, Grades 3–6", "file": "Mathematics_Mastery_Grades_3-6_Complete.pdf", "pages": len(mat),
         "grades": build(mat, grade_starts(mat, "MATHEMATICS MASTERY"), parse_math_grade)},
    ]
    json.dump(books, open(sys.argv[3], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for b in books:
        print(b["id"], b["pages"], "pages")
        for g in b["grades"]:
            items = [it for s in g["sections"] for it in s["items"]]
            lessons = [it for it in items if it["kind"] == "lesson"]
            print("  grade", g["grade"], "pages %d-%d" % (g["start"], g["end"]), "| sections", len(g["sections"]), "| items", len(items), "| lessons", len(lessons),
                  "| first", items[0]["start"] if items else None, "| bad ranges", sum(1 for it in items if it["end"] < it["start"]))

main()
