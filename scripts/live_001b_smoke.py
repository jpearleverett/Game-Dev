#!/usr/bin/env python3
"""
Wave 20 Live Case 001B Generation & Tier 2 Under-Map Smoke Test.

Usage:
  python3 scripts/live_001b_smoke.py [web_export_dir] [shots_dir]

Reads GEMINI_PROXY_URL and APP_TOKEN from /tmp/.review_proxy_env (or env)
without printing token values. Drives Chromium through Case 001A (Tier 1) into
live-generated Case 001B, verifies HTTP 200 proxy calls, monotonic timestamps,
zero travel/metal contradictions, full 3-scene scroll height <= 6500px, and
descends into Case 001B Tier 2 Under-Map confirming 1 slow breach + ONLY 1 tool
(Freeze) and saving /tmp/wave20_shots/12_undermap_tier2_001b.png.
"""

import http.server
import json
import os
import re
import socketserver
import sys
import threading
import urllib.error
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

TIER1_ROUTES = [
    [(1, 1), (2, 1), (2, 2), (2, 3), (1, 3)],
    [(0, 2), (0, 1), (0, 0), (1, 0), (2, 0), (3, 0), (3, 1), (3, 2)],
    [(0, 4), (1, 4), (2, 4), (3, 4), (4, 4), (4, 3), (4, 2)],
]


def load_proxy_env():
    env = {
        "GEMINI_PROXY_URL": os.environ.get("GEMINI_PROXY_URL", ""),
        "APP_TOKEN": os.environ.get("APP_TOKEN", ""),
    }
    env_path = Path("/tmp/.review_proxy_env")
    if env_path.is_file():
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k in env and not env[k]:
                env[k] = v
    return env


def make_proxy_handler(web_dir, proxy_url, app_token, api_log):
    class LiveProxyHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(web_dir), **kwargs)

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "*")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.end_headers()

        def do_POST(self):
            if self.path.startswith("/api/gemini"):
                length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(length) if length else b""
                req_headers = {"Content-Type": self.headers.get("Content-Type", "application/json")}
                if app_token:
                    req_headers["X-App-Token"] = app_token
                req = urllib.request.Request(proxy_url, data=body, headers=req_headers, method="POST")
                try:
                    with urllib.request.urlopen(req, timeout=120) as resp:
                        status = resp.getcode()
                        ctype = resp.headers.get("Content-Type", "application/json")
                        data = resp.read()
                        api_log.append({"path": self.path, "status": status, "bytes": len(data)})
                        self.send_response(status)
                        self.send_header("Content-Type", ctype)
                        self.send_header("Content-Length", str(len(data)))
                        self.end_headers()
                        self.wfile.write(data)
                except urllib.error.HTTPError as e:
                    err_body = e.read()
                    api_log.append({"path": self.path, "status": e.code, "bytes": len(err_body)})
                    self.send_response(e.code)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(err_body)))
                    self.end_headers()
                    self.wfile.write(err_body)
                except Exception as e:
                    api_log.append({"path": self.path, "status": 502, "error": str(e)})
                    msg = json.dumps({"error": "proxy_forward_failed"}).encode("utf-8")
                    self.send_response(502)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(msg)))
                    self.end_headers()
                    self.wfile.write(msg)
                return
            self.send_response(404)
            self.end_headers()

        def log_message(self, format, *args):
            pass

    return LiveProxyHandler


class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True


def click_visible_text(page, text, exact=False, last=False):
    loc = page.get_by_text(text, exact=exact)
    count = loc.count()
    indices = range(count - 1, -1, -1) if last else range(count)
    for i in indices:
        el = loc.nth(i)
        try:
            if el.is_visible():
                el.click()
                return True
        except Exception:
            pass
    return False


def scroll_active_container(page, pos):
    page.evaluate(
        """(pos) => {
            const scrollers = Array.from(document.querySelectorAll('*')).filter(el => {
                const s = getComputedStyle(el);
                const r = el.getBoundingClientRect();
                return r.width > 100 && r.height > 100 &&
                    (s.overflowY === 'auto' || s.overflowY === 'scroll') &&
                    el.scrollHeight > el.clientHeight + 30;
            });
            const target = scrollers[scrollers.length - 1];
            if (target) {
                if (pos === 'bottom') target.scrollTop = target.scrollHeight;
                else if (typeof pos === 'string' && pos.startsWith('+')) target.scrollTop += Number(pos.slice(1));
                else target.scrollTop = pos;
            }
        }""",
        pos,
    )


def drag_grid_path(page, size, route):
    box = page.evaluate(
        """() => {
            const svgs = Array.from(document.querySelectorAll('svg')).filter(x => x.getBoundingClientRect().width > 200);
            const r = svgs[svgs.length - 1].getBoundingClientRect();
            return { x: r.x, y: r.y, w: r.width, h: r.height };
        }"""
    )
    def center(r, c):
        return (box["x"] + (c + 0.5) * box["w"] / size, box["y"] + (r + 0.5) * box["h"] / size)

    x0, y0 = center(*route[0])
    page.mouse.move(x0, y0)
    page.mouse.down()
    page.wait_for_timeout(40)
    for rc in route[1:]:
        xi, yi = center(*rc)
        page.mouse.move(xi, yi, steps=4)
        page.wait_for_timeout(30)
    page.mouse.up()
    page.wait_for_timeout(180)


def parse_clock_minutes(text):
    out = []
    for m in re.finditer(r"\b(1[0-2]|0?[1-9]):([0-5][0-9])\s*(AM|PM)\b", text, re.I):
        h = int(m.group(1))
        mins = int(m.group(2))
        ampm = m.group(3).upper()
        h24 = (0 if h == 12 else h) if ampm == "AM" else (12 if h == 12 else h + 12)
        out.append({"label": m.group(0).upper(), "mins": h24 * 60 + mins})
    return out


def check_monotonic_forward(timestamps):
    if len(timestamps) <= 1:
        return True
    prev = timestamps[0]["mins"]
    for item in timestamps[1:]:
        cur = item["mins"]
        if cur < prev:
            if prev >= 22 * 60 and cur <= 3 * 60:
                cur += 24 * 60
            else:
                return False
        prev = cur
    return True


def run_smoke(web_dir, shots_dir):
    if not Path(web_dir).is_dir():
        print(json.dumps({"pass": False, "error": f"Web export dir not found: {web_dir}"}))
        return 2

    env = load_proxy_env()
    if not env["GEMINI_PROXY_URL"]:
        print(json.dumps({"pass": False, "error": "GEMINI_PROXY_URL not found in /tmp/.review_proxy_env or env"}))
        return 2

    shots = Path(shots_dir)
    shots.mkdir(parents=True, exist_ok=True)
    smoke_dir = Path("/tmp/smoke_001b")
    smoke_dir.mkdir(parents=True, exist_ok=True)

    api_log = []
    handler = make_proxy_handler(web_dir, env["GEMINI_PROXY_URL"], env["APP_TOKEN"], api_log)
    server = ThreadedTCPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()

    console_errors = []
    page_errors = []
    failures = []
    metrics = {}

    def check(name, cond, detail=None):
        if not cond:
            failures.append({"check": name, "detail": detail})

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": 412, "height": 915},
                device_scale_factor=2,
                is_mobile=True,
                has_touch=True,
            )
            page = context.new_page()
            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: page_errors.append(str(e)))

            # 1. Play 001A briskly -> solve Tier 1 5x5 -> Continue Story into live-generated Case 001B!
            page.goto(f"http://127.0.0.1:{port}", wait_until="domcontentloaded")
            page.wait_for_selector("img", timeout=10000)
            page.wait_for_timeout(550)
            page.mouse.click(206, 760)
            page.wait_for_timeout(400)
            if page.locator('[data-testid="prologue-tap-skip"]').count() > 0:
                page.locator('[data-testid="prologue-tap-skip"]').first.click()
            page.wait_for_timeout(200)
            click_visible_text(page, "BEGIN INVESTIGATION")
            page.wait_for_timeout(950)

            for _ in range(2):
                scroll_active_container(page, "bottom")
                page.wait_for_timeout(200)
                page.evaluate(
                    r"""() => {
                        const btns = Array.from(document.querySelectorAll('[role="button"]')).filter(b => b.getBoundingClientRect().width > 120);
                        for (let i = btns.length - 1; i >= 0; i--) {
                            if ((btns[i].getAttribute('aria-label') || '').toLowerCase().startsWith('choice a:')) { btns[i].scrollIntoView({block:'center'}); btns[i].click(); return; }
                        }
                    }"""
                )
                page.wait_for_timeout(750)

            scroll_active_container(page, "bottom")
            page.wait_for_timeout(200)
            click_visible_text(page, "OPEN THE UNDER-MAP", last=True) or click_visible_text(page, "DESCEND INTO THE UNDER-MAP", last=True)
            page.wait_for_timeout(850)

            for rt in TIER1_ROUTES:
                drag_grid_path(page, 5, rt)
            page.wait_for_timeout(1200)
            click_visible_text(page, "Continue Story")

            # Wait up to 90s for live Gemini Case 001B to finish generating!
            loaded_001b = False
            for _ in range(90):
                page.wait_for_timeout(1000)
                has_choice = page.locator('[role="button"][aria-label^="Choice A:" i]').count() > 0
                body = page.locator("body").inner_text()
                if has_choice and "THE LETTER HE NEVER WROTE" not in body.upper():
                    loaded_001b = True
                    break
            check("live_001b_generated_and_rendered", loaded_001b, {"api_calls": len(api_log)})
            page.screenshot(path=str(smoke_dir / "01_open.png"))

            if loaded_001b:
                # Pick Choice 1 A -> Scene 2
                scroll_active_container(page, "bottom")
                page.wait_for_timeout(220)
                chosen_1_label = page.evaluate(
                    r"""() => {
                        const btns = Array.from(document.querySelectorAll('[role="button"]')).filter(b => b.getBoundingClientRect().width > 120);
                        for (let i = btns.length - 1; i >= 0; i--) {
                            if ((btns[i].getAttribute('aria-label') || '').toLowerCase().startsWith('choice a:')) {
                                btns[i].scrollIntoView({block:'center'});
                                btns[i].click();
                                return btns[i].innerText.replace(/\s+/g, ' ').trim();
                            }
                        }
                        return '';
                    }"""
                )
                page.wait_for_timeout(1200)
                page.screenshot(path=str(smoke_dir / "02_scene2.png"))

                # Pick Choice 2 A -> wait up to 60s for Scene 3 + Open the Under-Map CTA!
                scroll_active_container(page, "bottom")
                page.wait_for_timeout(220)
                page.evaluate(
                    r"""() => {
                        const btns = Array.from(document.querySelectorAll('[role="button"]')).filter(b => b.getBoundingClientRect().width > 120);
                        for (let i = btns.length - 1; i >= 0; i--) {
                            if ((btns[i].getAttribute('aria-label') || '').toLowerCase().startsWith('choice a:')) {
                                btns[i].scrollIntoView({block:'center'});
                                btns[i].click();
                                return;
                            }
                        }
                    }"""
                )
                s3_ready = False
                for _ in range(60):
                    page.wait_for_timeout(1000)
                    b_up = page.locator("body").inner_text().upper()
                    if "OPEN THE UNDER-MAP" in b_up or "DESCEND INTO THE UNDER-MAP" in b_up:
                        s3_ready = True
                        break
                check("live_001b_scene3_ready", s3_ready)
                page.screenshot(path=str(smoke_dir / "03_scene3.png"))

                full_001b = page.evaluate(
                    """() => {
                        const scrollers = Array.from(document.querySelectorAll('*')).filter(el => {
                            const s = getComputedStyle(el);
                            const r = el.getBoundingClientRect();
                            return r.width > 100 && r.height > 100 && (s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 30;
                        });
                        const sc = scrollers[scrollers.length - 1];
                        return {
                            scrollHeight: sc ? Math.round(sc.scrollHeight) : null,
                            proseText: sc ? sc.innerText : document.body.innerText,
                        };
                    }"""
                )
                prose_txt = full_001b["proseText"]
                scroll_h = full_001b["scrollHeight"]
                timestamps = parse_clock_minutes(prose_txt)
                mono_ok = check_monotonic_forward(timestamps)
                walk_contradiction = bool("WALK" in chosen_1_label.upper() and re.search(r"\b(drove|driving|cab|taxi|sedan)\b", prose_txt, re.I))
                double_metal = bool(re.search(r"\bbrass\b[^.!?]{0,60}\bcast in\b[^.!?]{0,25}\biron\b", prose_txt, re.I))

                check("monotonic_timestamps", mono_ok, timestamps)
                check("zero_travel_verb_contradictions", not walk_contradiction, {"choice": chosen_1_label})
                check("zero_double_metal_contradictions", not double_metal)
                check("case_001b_scroll_height_le_6500", scroll_h is not None and scroll_h <= 6500, {"scrollHeight": scroll_h})

                # Descend into Case 001B Tier 2 Under-Map -> verify 1 slow breach + ONLY 1 tool ('freeze')!
                scroll_active_container(page, "bottom")
                page.wait_for_timeout(200)
                click_visible_text(page, "OPEN THE UNDER-MAP", last=True) or click_visible_text(page, "DESCEND INTO THE UNDER-MAP", last=True)
                page.wait_for_timeout(1000)

                t2_audit = page.evaluate(
                    """() => {
                        const tools = Array.from(document.querySelectorAll('[data-testid^="tool-btn-"]')).map(e => ({
                            id: e.getAttribute('data-testid').replace('tool-btn-', ''),
                            txt: e.innerText.replace(/\\s+/g, ' ').trim(),
                        }));
                        const whisper = document.querySelector('[data-testid="undermap-whisper"]');
                        const step1 = document.querySelectorAll('[data-testid="telegraph-step-1"]').length;
                        const step2 = document.querySelectorAll('[data-testid="telegraph-step-2"]').length;
                        return {
                            tools,
                            whisper: whisper ? whisper.innerText.trim() : null,
                            step1Count: step1,
                            step2Count: step2,
                            noBriefingWall: !document.body.innerText.toUpperCase().includes('START MAPPING'),
                        };
                    }"""
                )
                check("tier2_only_freeze_tool", [t["id"] for t in t2_audit["tools"]] == ["freeze"], t2_audit)
                check("tier2_slow_1_tile_spread_and_no_briefing", t2_audit["noBriefingWall"] and t2_audit["step2Count"] == 0, t2_audit)
                page.screenshot(path=str(shots / "12_undermap_tier2_001b.png"))
                page.screenshot(path=str(smoke_dir / "04_tier2_undermap.png"))

                metrics = {
                    "api_calls": api_log,
                    "scrollHeight": scroll_h,
                    "timestamps": [t["label"] for t in timestamps],
                    "monotonic_timestamps": mono_ok,
                    "tier2_undermap": t2_audit,
                    "tier2_screenshot": str(shots / "12_undermap_tier2_001b.png"),
                }

            all_200 = len(api_log) > 0 and all(c.get("status") == 200 for c in api_log)
            check("all_gemini_proxy_calls_200", all_200, api_log)
            browser_errors = [
                e for e in console_errors
                if not e.startswith("[StoryGenerationService]") and not e.startswith("[LLMTRACE]") and not e.startswith("[LLMService]")
            ]
            check("zero_console_errors", len(browser_errors) == 0, browser_errors)
            check("zero_page_errors", len(page_errors) == 0, page_errors)

            browser.close()
    finally:
        server.shutdown()
        server.server_close()

    result = {"pass": len(failures) == 0, "failure_count": len(failures), "failures": failures, "metrics": metrics}
    print(json.dumps(result, indent=2))
    return 0 if len(failures) == 0 else 1


if __name__ == "__main__":
    web = sys.argv[1] if len(sys.argv) > 1 else "/tmp/dl-wave20-web"
    shots = sys.argv[2] if len(sys.argv) > 2 else "/tmp/wave20_shots"
    sys.exit(run_smoke(web, shots))
