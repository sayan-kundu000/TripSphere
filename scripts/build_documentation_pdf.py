"""
Validates all 37 topics (each with exactly 7 paragraphs, each paragraph with exactly 17 sentences)
and compiles docs/TripSphere_Documentation_37_Pages.pdf where every topic fits cleanly on 1 exact page.
"""
import glob
import json
import os
import re
import sys
from pypdf import PdfReader
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SECTIONS_DIR = os.path.join(ROOT, "docs", "pdf_sections")
OUTPUT_PDF = os.path.join(ROOT, "docs", "TripSphere_Documentation_37_Pages.pdf")


def split_sentences(text: str):
    # Clean whitespace and split strictly on sentence-ending punctuation
    cleaned = re.sub(r"\s+", " ", text.strip())
    parts = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned) if s.strip()]
    return parts


def validate_topics(topics):
    assert len(topics) == 37, f"Expected 37 topics, got {len(topics)}"
    topics_sorted = sorted(topics, key=lambda t: t["page"])
    for idx, t in enumerate(topics_sorted, start=1):
        assert t["page"] == idx, f"Expected page {idx}, got {t['page']}"
        paras = t["paragraphs"]
        assert len(paras) == 7, f"Page {idx} ({t['title']}) has {len(paras)} paragraphs, expected 7"
        for p_idx, p in enumerate(paras, start=1):
            sents = split_sentences(p)
            assert len(sents) == 17, (
                f"Page {idx} ({t['title']}) Paragraph {p_idx} has {len(sents)} sentences, expected 17.\nText: {p}"
            )
    return topics_sorted


def render_pdf(topics):
    width, height = A4  # 595.27 x 841.89 pt
    margin_x = 34
    usable_w = width - 2 * margin_x
    c = canvas.Canvas(OUTPUT_PDF, pagesize=A4)
    c.setTitle("TripSphere Technical Documentation - 37 Topics")
    c.setAuthor("TripSphere Engineering")

    navy = HexColor("#0F172A")
    ocean = HexColor("#0369A1")
    slate = HexColor("#334155")
    muted = HexColor("#64748B")
    rule = HexColor("#CBD5E1")

    for t in topics:
        page_num = t["page"]
        title = t["title"]
        category = t.get("category", "TripSphere Comprehensive Documentation")

        # Top header band
        c.setFillColor(ocean)
        c.setFont("Helvetica-Bold", 8.5)
        c.drawString(margin_x, height - 30, f"TOPIC {page_num:02d} OF 37  |  {category.upper()}")
        c.setFillColor(muted)
        c.setFont("Helvetica", 8.5)
        c.drawRightString(width - margin_x, height - 30, "TripSphere Travel & Inventory Platform")

        # Title
        c.setFillColor(navy)
        c.setFont("Helvetica-Bold", 14)
        c.drawString(margin_x, height - 49, f"{page_num}. {title}")

        # Divider line
        c.setStrokeColor(rule)
        c.setLineWidth(0.8)
        c.line(margin_x, height - 56, width - margin_x, height - 56)

        # Dynamically fit 7 paragraphs cleanly within [height - 64 .. 34] (743 pt budget)
        budget_h = height - 66 - 34
        chosen_layout = None
        for font_size, leading, gap in [
            (8.2, 9.6, 7.0),
            (7.9, 9.2, 6.5),
            (7.6, 8.8, 6.0),
            (7.3, 8.5, 5.5),
            (7.0, 8.1, 5.0),
            (6.7, 7.8, 4.5),
            (6.4, 7.4, 4.0),
        ]:
            style = ParagraphStyle(
                "body",
                fontName="Helvetica",
                fontSize=font_size,
                leading=leading,
                textColor=slate,
                alignment=4,  # justified medium-looking paragraphs
            )
            flows = [Paragraph(p, style) for p in t["paragraphs"]]
            heights = [f.wrap(usable_w, budget_h)[1] for f in flows]
            total_h = sum(heights) + gap * (len(flows) - 1)
            if total_h <= budget_h:
                chosen_layout = (flows, heights, gap)
                break

        if chosen_layout is None:
            raise RuntimeError(
                f"Topic {page_num} ({title}) exceeded single-page height budget ({total_h:.1f} > {budget_h:.1f})"
            )

        flows, heights, gap = chosen_layout
        cursor_y = height - 65
        for f, h in zip(flows, heights):
            cursor_y -= h
            f.drawOn(c, margin_x, cursor_y)
            cursor_y -= gap

        # Footer
        c.setStrokeColor(rule)
        c.setLineWidth(0.5)
        c.line(margin_x, 26, width - margin_x, 26)
        c.setFillColor(muted)
        c.setFont("Helvetica", 8)
        c.drawString(margin_x, 15, f"TripSphere Comprehensive Research & Architecture Reference")
        c.drawRightString(width - margin_x, 15, f"Page {page_num} of 37")

        c.showPage()

    c.save()


def main():
    files = sorted(glob.glob(os.path.join(SECTIONS_DIR, "*.json")))
    all_topics = []
    for fpath in files:
        with open(fpath, "r", encoding="utf-8") as f:
            data = json.load(f)
            all_topics.extend(data)
    topics = validate_topics(all_topics)
    render_pdf(topics)
    reader = PdfReader(OUTPUT_PDF)
    assert len(reader.pages) == 37, f"PDF has {len(reader.pages)} pages instead of 37!"
    print(f"SUCCESS: Generated {OUTPUT_PDF} with {len(reader.pages)} pages (37 topics x 7 paragraphs x 17 sentences).")


if __name__ == "__main__":
    main()
