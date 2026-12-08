"""
Generates a crisp, fast Website Tour & Technical Explanation MP4 video (docs/TripSphere_Website_Tour.mp4)
with male voiceover (edge-tts en-US-AndrewNeural) touring the live app on http://localhost:3000.
"""
import asyncio
import json
import os
import re
import subprocess
import sys
import tempfile
import wave
import edge_tts
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_VIDEO = os.path.join(ROOT, "docs", "TripSphere_Website_Tour.mp4")
VOICE = "en-US-AndrewNeural"  # Natural clear male voice

SCENES = [
    {
        "id": "01_overview",
        "title": "01. Welcome to TripSphere — Travel & Hotel Reservation Platform",
        "badge": "Project Overview & Core Goals",
        "narration": (
            "Welcome to TripSphere, a complete travel search, hotel inventory, and reservation platform. "
            "In simple terms, TripSphere helps travelers search cities around the world, compare hotel room options, "
            "hold rooms safely without double bookings, pay in a testing sandbox, and manage their trip itineraries. "
            "At the same time, it gives hotel property managers, booking support agents, and platform administrators "
            "powerful tools to control room availability, handle refunds, and monitor system health."
        ),
    },
    {
        "id": "02_tech_stack",
        "title": "02. Full Technology Stack & Modular Architecture",
        "badge": "Next.js 16 • React 19 • Express • FastAPI • PostgreSQL • Redis • Docker",
        "narration": (
            "Let us look at the technology stack under the hood. "
            "The user interface runs on React, Next.js App Router, TypeScript, and Tailwind CSS, using TanStack Query for smooth data loading and Zod for strict form validation. "
            "Behind the browser, Node.js and Express power the REST APIs, while a separate Python 3 and FastAPI service handles exact currency math and search ranking. "
            "Data lives in PostgreSQL with row locking and check constraints, paired with Redis for caching and background hold cleanup, all containerized with Docker and automated with GitHub Actions."
        ),
    },
    {
        "id": "03_search_ranking",
        "title": "03. Destination Search, Filters & FastAPI Ranking",
        "badge": "Use Case 1: Traveler Discovery & Weighted Ranking",
        "narration": (
            "Here on the live home page, travelers can search destinations like Tokyo, Paris, New York, Bali, Zurich, or Lisbon. "
            "They pick check-in and check-out dates, set guest and room counts, and filter by minimum star rating or amenities like spa and high-speed WiFi. "
            "Our ranking engine scores stays transparently using forty-five percent guest rating, thirty percent available room depth, and twenty-five percent price value, "
            "while destination analytics summarize average scores for each city."
        ),
    },
    {
        "id": "04_property_pricing",
        "title": "04. Property Details, Interactive Map & Decimal Pricing Engine",
        "badge": "Python FastAPI Decimal Cents • Zero Rounding Errors",
        "narration": (
            "Clicking into Shinjuku Skyline Hotel opens the full property page with a coordinate map pin, room photos, and live date-by-date inventory counts. "
            "Notice how each room displays both a Flexible Breakfast plan with free cancellation and a non-refundable Advance Saver plan. "
            "Our Python pricing engine computes every night using exact integer cents and Decimal math, applying seasonal rates, weekend multipliers, extra guest fees, "
            "long-stay discounts for four or more nights, and local hospitality taxes with zero floating-point rounding drift."
        ),
    },
    {
        "id": "05_hold_checkout",
        "title": "05. Atomic Inventory Hold & Sandbox Payment Checkout",
        "badge": "Double-Booking Prevention • 15-Minute TTL Hold",
        "narration": (
            "When a traveler clicks Hold and Checkout, TripSphere opens a database transaction and locks the exact room units for fifteen minutes. "
            "Two travelers can never reserve the same last room on overlapping dates, because the second request receives a clean conflict notice. "
            "On the checkout screen, the traveler fills in guest details and chooses a sandbox payment test outcome. "
            "Approving payment confirms the booking and generates a reference code, whereas a card decline immediately frees the held rooms back to the public."
        ),
    },
    {
        "id": "06_itinerary_refunds",
        "title": "06. Digital Itinerary, Policy Cancellation & Notifications",
        "badge": "Itinerary Timeline • Automated Refunds • Email Receipts",
        "narration": (
            "Inside My Trips and Itinerary, travelers review all confirmed reservations, check-in and check-out schedules in the hotel local timezone, and read email notifications. "
            "If plans change, the cancellation engine checks the rate plan rules against the hours remaining before check-in. "
            "Eligible bookings receive an instant full or partial refund calculation, release the reserved room nights back into inventory, and update the itinerary automatically."
        ),
    },
    {
        "id": "07_property_portal",
        "title": "07. Property Manager Portal & Channel Inventory Sync",
        "badge": "Use Case 2: Role-Based Staff Controls & Reconciliation",
        "narration": (
            "Switching roles to Property Manager unlocks the Property Portal, enforced strictly on the server with signed JWT tokens and role checks. "
            "Hotel staff can publish new properties with thirty days of date inventory, block specific rooms for maintenance on chosen dates, "
            "and run one-click channel reconciliation to repair any stale inventory drift between external systems and confirmed reservations."
        ),
    },
    {
        "id": "08_incident_deploy",
        "title": "08. Incident Simulation Lab, Testing & Netlify Cloud Deployment",
        "badge": "Use Cases 3 & 4: Support • Admin • CI/CD • Netlify HTTPS",
        "narration": (
            "Finally, Support Agents and Platform Administrators access live observability metrics, audit logs, HMAC-verified webhook histories, and the Incident Simulation Lab. "
            "With one click, reviewers can trigger and verify live proofs for double-booking race conditions, expired hold cleanup, declined payment rollbacks, duplicate webhook replays, and stale inventory fixes. "
            "Everything is backed by automated Vitest, Supertest, and pytest suites, pushed to GitHub, and deployed live over HTTPS on Netlify. Thank you for touring TripSphere!"
        ),
    },
]


async def synth_all_audio(work_dir: str):
    async def synth_one(scene):
        mp3_path = os.path.join(work_dir, f"{scene['id']}.mp3")
        comm = edge_tts.Communicate(scene["narration"], VOICE, rate="+4%")
        await comm.save(mp3_path)
        return mp3_path

    return await asyncio.gather(*(synth_one(s) for s in SCENES))


def get_audio_duration(ffmpeg_exe: str, audio_path: str) -> float:
    proc = subprocess.run(
        [ffmpeg_exe, "-i", audio_path],
        capture_output=True,
        text=True,
    )
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", proc.stderr)
    if not m:
        return 12.0
    h, mn, sec = int(m.group(1)), int(m.group(2)), float(m.group(3))
    return h * 3600 + mn * 60 + sec


def add_caption_overlay(img_path: str, out_path: str, title: str, badge: str, step_label: str):
    im = Image.open(img_path).convert("RGBA")
    w, h = im.size
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # Bottom banner
    bar_h = 104
    draw.rectangle([(0, h - bar_h), (w, h)], fill=(15, 23, 42, 228))
    draw.rectangle([(0, h - bar_h), (w, h - bar_h + 3)], fill=(234, 88, 12, 255))

    try:
        font_title = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 24)
        font_badge = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 16)
        font_small = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 14)
    except Exception:
        font_title = ImageFont.load_default()
        font_badge = ImageFont.load_default()
        font_small = ImageFont.load_default()

    draw.text((28, h - bar_h + 16), title, font=font_title, fill=(255, 255, 255, 255))
    draw.text((28, h - bar_h + 54), badge, font=font_badge, fill=(125, 211, 252, 255))
    draw.text((w - 230, h - bar_h + 56), step_label, font=font_small, fill=(203, 213, 225, 255))

    combined = Image.alpha_composite(im, overlay).convert("RGB")
    combined.save(out_path, format="JPEG", quality=92)


def capture_live_screens(work_dir: str, base_url: str = "http://localhost:3000"):
    shots = {}
    chrome_path = "C:/Program Files/Google/Chrome/Application/chrome.exe"
    with sync_playwright() as p:
        launch_args = {"headless": True}
        if os.path.exists(chrome_path):
            launch_args["executable_path"] = chrome_path
        browser = p.chromium.launch(**launch_args)
        page = browser.new_page(viewport={"width": 1280, "height": 720})

        def snap(scene_id: str, idx: int):
            raw = os.path.join(work_dir, f"raw_{scene_id}_{idx}.png")
            page.screenshot(path=raw)
            shots.setdefault(scene_id, []).append(raw)

        # Scene 1: Home Overview
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_timeout(700)
        snap("01_overview", 1)
        page.evaluate("window.scrollTo(0, 340)")
        page.wait_for_timeout(400)
        snap("01_overview", 2)

        # Scene 2: API Docs & Architecture
        page.goto(f"{base_url}/api-docs", wait_until="networkidle")
        page.wait_for_timeout(500)
        snap("02_tech_stack", 1)
        page.evaluate("window.scrollTo(0, 420)")
        page.wait_for_timeout(400)
        snap("02_tech_stack", 2)

        # Scene 3: Search & Filter on Home
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_timeout(500)
        page.get_by_role("button", name="Tokyo", exact=True).click()
        page.wait_for_timeout(500)
        snap("03_search_ranking", 1)
        page.get_by_role("button", name="All", exact=True).click()
        page.wait_for_timeout(500)
        snap("03_search_ranking", 2)

        # Scene 4: Property Details & Pricing
        page.goto(f"{base_url}/properties/shinjuku-skyline-hotel", wait_until="networkidle")
        page.wait_for_timeout(700)
        snap("04_property_pricing", 1)
        page.evaluate("window.scrollTo(0, 520)")
        page.wait_for_timeout(400)
        snap("04_property_pricing", 2)

        # Scene 5: Hold & Checkout Flow
        page.get_by_role("button", name="Hold & Checkout").first.click()
        page.wait_for_url("**/checkout/**", timeout=15000)
        page.wait_for_timeout(700)
        snap("05_hold_checkout", 1)
        page.get_by_role("button", name=re.compile(r"Pay \$")).click()
        page.wait_for_timeout(900)
        snap("05_hold_checkout", 2)

        # Scene 6: Itinerary & Notifications
        page.goto(f"{base_url}/itinerary", wait_until="networkidle")
        page.wait_for_timeout(700)
        snap("06_itinerary_refunds", 1)
        page.evaluate("window.scrollTo(0, 350)")
        page.wait_for_timeout(400)
        snap("06_itinerary_refunds", 2)

        # Scene 7: Property Manager Portal
        page.get_by_role("button", name="Property").first.click()
        page.wait_for_timeout(600)
        page.goto(f"{base_url}/portal", wait_until="networkidle")
        page.wait_for_timeout(700)
        snap("07_property_portal", 1)
        page.evaluate("window.scrollTo(0, 280)")
        page.wait_for_timeout(400)
        snap("07_property_portal", 2)

        # Scene 8: Admin & Incident Simulation Lab
        page.get_by_role("button", name="Platform").first.click()
        page.wait_for_timeout(600)
        page.goto(f"{base_url}/support", wait_until="networkidle")
        page.wait_for_timeout(700)
        page.get_by_role("button", name="Run Simulation").first.click()
        page.wait_for_timeout(900)
        snap("08_incident_deploy", 1)
        page.evaluate("window.scrollTo(0, 460)")
        page.wait_for_timeout(400)
        snap("08_incident_deploy", 2)

        browser.close()
    return shots


def build_video():
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    with tempfile.TemporaryDirectory() as work_dir:
        print("1/4 Synthesizing male voiceover narration via edge-tts...")
        audio_paths = asyncio.run(synth_all_audio(work_dir))

        print("2/4 Capturing live TripSphere browser tour frames...")
        base_url = os.environ.get("TOUR_BASE_URL", "http://localhost:3000")
        shots = capture_live_screens(work_dir, base_url=base_url)

        print("3/4 Rendering caption overlays and compiling synced scene clips...")
        segment_paths = []
        for idx, (scene, mp3_path) in enumerate(zip(SCENES, audio_paths), start=1):
            dur = get_audio_duration(ffmpeg_exe, mp3_path) + 0.35
            raw_imgs = shots[scene["id"]]
            per_img = dur / len(raw_imgs)
            concat_txt = os.path.join(work_dir, f"concat_{scene['id']}.txt")

            processed_imgs = []
            for j, raw_p in enumerate(raw_imgs):
                styled_p = os.path.join(work_dir, f"styled_{scene['id']}_{j}.jpg")
                add_caption_overlay(
                    raw_p,
                    styled_p,
                    scene["title"],
                    scene["badge"],
                    f"TripSphere Tour • {idx}/8",
                )
                processed_imgs.append(styled_p)

            with open(concat_txt, "w", encoding="utf-8") as cf:
                for sp in processed_imgs:
                    cf.write(f"file '{sp.replace(chr(92), '/')}'\n")
                    cf.write(f"duration {per_img:.3f}\n")
                cf.write(f"file '{processed_imgs[-1].replace(chr(92), '/')}'\n")

            seg_mp4 = os.path.join(work_dir, f"seg_{scene['id']}.mp4")
            subprocess.run(
                [
                    ffmpeg_exe,
                    "-y",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    concat_txt,
                    "-i",
                    mp3_path,
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "24",
                    "-r",
                    "24",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    "-shortest",
                    seg_mp4,
                ],
                check=True,
                capture_output=True,
            )
            segment_paths.append(seg_mp4)

        print("4/4 Merging all 8 tour scenes into docs/TripSphere_Website_Tour.mp4...")
        master_list = os.path.join(work_dir, "master_segments.txt")
        with open(master_list, "w", encoding="utf-8") as mf:
            for sp in segment_paths:
                mf.write(f"file '{sp.replace(chr(92), '/')}'\n")

        subprocess.run(
            [
                ffmpeg_exe,
                "-y",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                master_list,
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                OUT_VIDEO,
            ],
            check=True,
            capture_output=True,
        )

    final_dur = get_audio_duration(ffmpeg_exe, OUT_VIDEO)
    size_mb = os.path.getsize(OUT_VIDEO) / (1024 * 1024)
    print(f"SUCCESS: Generated {OUT_VIDEO} ({final_dur:.1f}s, {size_mb:.2f} MB)")


if __name__ == "__main__":
    build_video()
