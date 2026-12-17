import re
from pathlib import Path

ROOT = Path(r"C:\gravity\today-leaked\src")
MAP = {
    "Users": "people", "MessageCircle": "chat-fill", "MessageSquare": "chat-square-text",
    "BarChart3": "bar-chart-line", "Download": "download", "Search": "search",
    "ArrowUpDown": "arrow-down-up", "SlidersHorizontal": "sliders", "RotateCcw": "arrow-counterclockwise",
    "ExternalLink": "box-arrow-up-right", "ShieldCheck": "shield-check", "Send": "send",
    "Heart": "heart", "Trash2": "trash3", "X": "x-lg", "ChevronDown": "chevron-down",
    "ChevronUp": "chevron-up", "Gavel": "hammer", "Newspaper": "newspaper", "Phone": "telephone",
    "ShieldAlert": "shield-exclamation", "Share": "box-arrow-up", "Smartphone": "phone", "Monitor": "display",
}
FILES = ["App.tsx", "components/IncidentCard.tsx", "components/BoardModal.tsx", "components/InstallPrompt.tsx"]
tag_re = re.compile(r"<(" + "|".join(sorted(MAP, key=len, reverse=True)) + r") size=\{(\d+)\}([^>]*?)\s*/>")
import_re = re.compile(r"import \{[^}]*\} from 'lucide-react';\n", re.S)

for rel in FILES:
    p = ROOT / rel
    s = p.read_text(encoding="utf-8")
    depth = "./components/Icon" if rel == "App.tsx" else "./Icon"

    def repl(m):
        name, size, rest = m.group(1), m.group(2), m.group(3)
        icon = MAP[name]
        rest = re.sub(r'\s*fill="currentColor"', "", rest)
        if name == "Heart":
            rest = re.sub(r"\s*fill=\{[^}]*\}\}?", "", rest)
            return f"<Icon name={{isLiked ? 'heart-fill' : 'heart'}} size={{{size}}}{rest} />"
        cm = re.search(r'\s*color="([^"]+)"', rest)
        if cm:
            rest = rest.replace(cm.group(0), "") + f" style={{{{ color: '{cm.group(1)}' }}}}"
        return f'<Icon name="{icon}" size={{{size}}}{rest} />'

    s2, n = tag_re.subn(repl, s)
    s2, k = import_re.subn(f"import {{ Icon }} from '{depth}';\n", s2)
    leftover = re.findall(r"<(" + "|".join(MAP) + r")\b[^>]*/>", s2)
    p.write_text(s2, encoding="utf-8")
    print(rel, "replaced", n, "imports", k, "leftover", leftover)
