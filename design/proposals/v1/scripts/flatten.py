import re
from pathlib import Path

SRC = Path(r"C:\gravity\today-leaked\src")

# 1) IncidentCard: "·" separators -> bi-dot, tips bullets -> bi-check2
p = SRC / "components" / "IncidentCard.tsx"
s = p.read_text(encoding="utf-8")
s, n1 = re.subn(r'<span className="icard-dot">·</span>', '<Icon name="dot" className="icard-dot" />', s)
s = s.replace(
    "<li key={tip}>{tip}</li>",
    '<li key={tip}>\n                  <Icon name="check2" className="icard-tip-icon" />\n                  <span>{tip}</span>\n                </li>',
)
p.write_text(s, encoding="utf-8")
print("card dots", n1)

# 2) InstallPrompt: numbered step bullets -> bi-N-circle-fill
p = SRC / "components" / "InstallPrompt.tsx"
s = p.read_text(encoding="utf-8")
s, n2 = re.subn(r'<span className="pwa-step-num">(\d)</span>', r'<Icon name="\1-circle-fill" className="pwa-step-num" />', s)
p.write_text(s, encoding="utf-8")
print("step bullets", n2)

# 3) CSS: strip every border / box-shadow declaration (keep radius, collapse, none/0)
p = SRC / "styles.css"
lines = p.read_text(encoding="utf-8-sig").splitlines()
decl = re.compile(r"^\s*(box-shadow|border(-top|-bottom|-left|-right)?(-color|-width|-style)?)\s*:\s*(.+?);?\s*$")
out, removed = [], 0
for ln in lines:
    m = decl.match(ln)
    if m and m.group(4).strip().rstrip(';') not in ("none", "0"):
        removed += 1
        continue
    out.append(ln)
p.write_text("\n".join(out) + "\n", encoding="utf-8")
print("css declarations removed", removed)
