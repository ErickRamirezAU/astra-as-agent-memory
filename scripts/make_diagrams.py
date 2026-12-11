"""Generate the light and dark SVG diagrams for the README and docs.

Run from the repo root: python3 scripts/make_diagrams.py
Writes to images/. Colors and fonts match the app's brand tokens.
"""

import os

THEMES = {
    "light": {"text": "#1C1917", "muted": "#78716C", "accent": "#EA580C", "box": "#FFF7ED", "plain": "#FAFAF9"},
    "dark": {"text": "#FAFAF9", "muted": "#A8A29E", "accent": "#FB923C", "box": "#431407", "plain": "#1C1917"},
}
FONT = "DM Sans, Helvetica, Arial, sans-serif"


def svg(width, height, body, t, title):
    return f"""<svg width="{width}" height="{height}" viewBox="0 0 {width} {height}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title">
<title id="title">{title}</title>
<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="{t['accent']}"/></marker></defs>
<g font-family="{FONT}">
{body}
</g>
</svg>
"""


def box(x, y, w, h, title, sub, t, fill="box"):
    s = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{t[fill]}" stroke="{t["accent"]}" stroke-width="1.5"/>\n'
    cy = y + h / 2 + (-6 if sub else 6)
    s += f'<text x="{x + w / 2}" y="{cy}" text-anchor="middle" font-size="17" font-weight="600" fill="{t["text"]}">{title}</text>\n'
    if sub:
        s += f'<text x="{x + w / 2}" y="{cy + 22}" text-anchor="middle" font-size="13" fill="{t["muted"]}">{sub}</text>\n'
    return s


def arrow(d, t):
    return f'<path d="{d}" stroke="{t["accent"]}" stroke-width="1.5" marker-end="url(#arrow)"/>\n'


def badge(x, y, n, t):
    return (f'<circle cx="{x}" cy="{y}" r="11.5" fill="{t["accent"]}"/>\n'
            f'<text x="{x}" y="{y + 4.5}" text-anchor="middle" font-size="13" font-weight="700" fill="{t["plain"]}">{n}</text>\n')


def label(x, y, head, text, t):
    return f'<text x="{x}" y="{y}" font-size="14" fill="{t["text"]}"><tspan font-weight="600">{head}</tspan> {text}</text>\n'


def tutorial_flow(t):
    # Columns: user | program | LLM (top) and collection (bottom).
    b = box(30, 165, 150, 70, "User", "types a message", t, "plain")
    b += box(330, 150, 200, 100, "FastAPI backend", "agent_memory.py", t)
    b += box(780, 30, 220, 80, "LLM", "Groq, openai/gpt-oss-120b", t)
    b += box(780, 290, 220, 80, "Memory collection", "Astra DB, agent_memory", t)
    b += arrow("M180 190H326", t) + arrow("M330 215H184", t)
    b += f'<text x="255" y="182" text-anchor="middle" font-size="13" fill="{t["muted"]}">message</text>\n'
    b += f'<text x="255" y="235" text-anchor="middle" font-size="13" fill="{t["muted"]}">reply</text>\n'
    # 1 Read: program -> collection and back.
    b += arrow("M500 250V330H776", t) + arrow("M780 350H470V254", t)
    b += badge(560, 312, 1, t) + label(578, 317, "Read:", "find related memories", t)
    # 2 Reply: program -> LLM and back.
    b += arrow("M470 150V70H776", t) + arrow("M780 90H500V146", t)
    b += badge(560, 52, 2, t) + label(578, 57, "Reply:", "message + memories", t)
    # 3 Write: LLM extracts facts, program saves them.
    b += arrow("M890 110V286", t)
    b += badge(910, 190, 3, t)
    b += f'<text x="928" y="187" font-size="14" fill="{t["text"]}"><tspan font-weight="600">Write:</tspan></text>\n'
    b += f'<text x="928" y="205" font-size="14" fill="{t["text"]}">save new facts</text>\n'
    return svg(1060, 400, b, t, "For each message, the backend reads related memories, gets a reply from the LLM, and writes new facts to the collection.")


def concepts_loop(t):
    cx, cy = 400, 215
    b = f'<rect x="{cx - 95}" y="{cy - 40}" width="190" height="80" rx="40" fill="{t["plain"]}" stroke="{t["muted"]}" stroke-width="1.5" stroke-dasharray="4 4"/>\n'
    b += f'<text x="{cx}" y="{cy - 4}" text-anchor="middle" font-size="16" font-weight="600" fill="{t["text"]}">Long-term memory</text>\n'
    b += f'<text x="{cx}" y="{cy + 18}" text-anchor="middle" font-size="13" fill="{t["muted"]}">facts in a database</text>\n'
    b += box(290, 20, 220, 80, "Write", "save facts from messages", t)
    b += box(560, 300, 220, 80, "Read", "add related facts to the prompt", t)
    b += box(20, 300, 220, 80, "Maintain", "update and delete facts", t)
    b += arrow("M510 70C620 80 670 200 670 296", t)
    b += arrow("M560 350H244", t)
    b += arrow("M130 296C130 200 180 80 286 70", t)
    return svg(800, 400, b, t, "Agent memory is a loop: write facts from messages, read related facts into the prompt, and maintain the facts by updating or deleting them.")


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(here, "..", "images")
    os.makedirs(out, exist_ok=True)
    jobs = [("agent-memory-flow", tutorial_flow), ("agent-memory-loop", concepts_loop)]
    for name, fn in jobs:
        for theme, t in THEMES.items():
            with open(os.path.join(out, f"{name}-{theme}.svg"), "w") as f:
                f.write(fn(t))
    print("done")


if __name__ == "__main__":
    main()
