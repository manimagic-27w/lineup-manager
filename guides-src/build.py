"""Rebuilds the four PDF guides from the HTML sources in this folder.

    pip install weasyprint
    python3 guides-src/build.py

Coach guides go to public/guides (open to anyone with the link); admin guides go to
content/guides, which the app only serves to club admins (see src/app/api/guides/[name]/route.ts).
"""
from pathlib import Path
import weasyprint

here = Path(__file__).resolve().parent
root = here.parent
targets = {
    "coach-guide": root / "public" / "guides",
    "coach-quick-start": root / "public" / "guides",
    "admin-guide": root / "content" / "guides",
    "admin-quick-start": root / "content" / "guides",
}
for name, out_dir in targets.items():
    out_dir.mkdir(parents=True, exist_ok=True)
    weasyprint.HTML(str(here / f"{name}.html")).write_pdf(str(out_dir / f"{name}.pdf"))
    print("built", out_dir / f"{name}.pdf")
