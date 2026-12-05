import sys, pypdf, json
f, out = sys.argv[1], sys.argv[2]
r = pypdf.PdfReader(f)
pages = []
for i, p in enumerate(r.pages):
    t = p.extract_text() or ""
    pages.append(t)
json.dump(pages, open(out, "w", encoding="utf-8"))
heads = [i+1 for i, t in enumerate(pages) if "CONTENTS" in t.split("\n")[0].upper() or "contents" in t[:200].lower()]
print(len(pages), "pages; pages with 'contents' near the top:", heads)
