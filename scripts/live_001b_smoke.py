#!/usr/bin/env python3
"""
Live Case 001B generation & Field Intercept Playwright smoke test.

Usage:
  python3 scripts/live_001b_smoke.py [web_export_dir]

Reads GEMINI_PROXY_URL and APP_TOKEN from /tmp/.review_proxy_env (or process env)
without ever printing token values. Drives Chromium through Case 001A into live
generated Case 001B, verifies HTTP 200 proxy calls, monotonic timestamps, prose
continuity, scroll budget <= 6500px, and bespoke Scene 2 Field Intercept drag solve.
"""

import collections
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

SHOTS_DIR = Path("/tmp/smoke_001b")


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


def click_visible_locator(page, selector, last=True):
    loc = page.locator(selector)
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


def parse_clock_minutes(text):
    """Extract all H:MM AM/PM timestamps in reading order as minutes since midnight."""
    out = []
    for m in re.finditer(r"\b(1[0-2]|0?[1-9]):([0-5][0-9])\s*(AM|PM)\b", text, re.I):
        h = int(m.group(1))
        mins = int(m.group(2))
        ampm = m.group(3).upper()
        if ampm == "AM":
            h24 = 0 if h == 12 else h
        else:
            h24 = 12 if h == 12 else h + 12
        out.append({"label": m.group(0).upper(), "mins": h24 * 60 + mins})
    return out


def check_monotonic_forward(timestamps):
    """Allow midnight wrap (e.g. 11:55 PM -> 12:08 AM) while rejecting backwards jumps."""
    if len(timestamps) <= 1:
        return True
    prev = timestamps[0]["mins"]
    for item in timestamps[1:]:
        cur = item["mins"]
        if cur < prev:
            # Allow clean midnight rollover (prev >= 22:00 and cur <= 03:00)
            if prev >= 22 * 60 and cur <= 3 * 60:
                cur += 24 * 60
            else:
                return False
        prev = cur
    return True


def solve_field_intercept_by_drag(page):
    """Inspect rendered 3x3 field-intercept-map DOM, compute BFS path via threat1, and drag cleanly."""
    intercept = page.locator('[data-testid="field-intercept-map"]').last
    intercept.scroll_into_view_if_needed()
    page.wait_for_timeout(250)

    info = page.evaluate(
        """() => {
            const root = document.querySelector('[data-testid="field-intercept-map"]');
            if (!root) return null;
            const cells = [];
            for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 3; c++) {
                    const el = root.querySelector(`[data-testid="micro-cell-${r}-${c}"]`);
                    const rect = el ? el.getBoundingClientRect() : null;
                    const txt = el ? (el.innerText || '').trim().toUpperCase() : '';
                    cells.push({
                        r, c,
                        cx: rect ? rect.left + rect.width / 2 : null,
                        cy: rect ? rect.top + rect.height / 2 : null,
                        txt,
                    });
                }
            }
            return { fullText: root.innerText, cells };
        }"""
    )
    if not info:
        return {"found": False}

    # Inspect visual overlay text per cell by matching cell bounding boxes across root descendants
    cell_meta = page.evaluate(
        """() => {
            const root = document.querySelector('[data-testid="field-intercept-map"]');
            if (!root) return null;
            const boxes = [];
            for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 3; c++) {
                    const el = root.querySelector(`[data-testid="micro-cell-${r}-${c}"]`);
                    const rect = el.getBoundingClientRect();
                    boxes.push({ r, c, rect, cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, texts: [] });
                }
            }
            for (const node of root.querySelectorAll('*')) {
                if (node.children.length > 0) continue;
                const t = (node.innerText || '').trim();
                if (!t) continue;
                const nr = node.getBoundingClientRect();
                const ncx = nr.left + nr.width / 2;
                const ncy = nr.top + nr.height / 2;
                for (const b of boxes) {
                    if (ncx >= b.rect.left - 2 && ncx <= b.rect.right + 2 && ncy >= b.rect.top - 2 && ncy <= b.rect.bottom + 2) {
                        b.texts.push(t);
                    }
                }
            }
            return boxes.map(b => ({ r: b.r, c: b.c, cx: b.cx, cy: b.cy, joined: b.texts.join(' ').toUpperCase() }));
        }"""
    )

    blocked = set()
    anchors = []
    threat1 = None
    coord_map = {}
    for cell in cell_meta:
        rc = (cell["r"], cell["c"])
        coord_map[rc] = (cell["cx"], cell["cy"])
        t = cell["joined"]
        if "SEALED" in t or "DRIFT" in t:
            blocked.add(rc)
        elif re.search(r"\bA\b", t):
            anchors.append(rc)
        if re.search(r"\b1\b", t) and rc not in blocked:
            threat1 = rc

    if len(anchors) != 2:
        return {"found": True, "error": f"Expected 2 anchors, found {anchors}", "cell_meta": cell_meta}

    start, end = anchors[0], anchors[1]

    def bfs(src, dst, avoid):
        q = collections.deque([(src, [src])])
        seen = {src}
        while q:
            cur, path = q.popleft()
            if cur == dst:
                return path
            for dr, dc in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                nr, nc = cur[0] + dr, cur[1] + dc
                nxt = (nr, nc)
                if 0 <= nr < 3 and 0 <= nc < 3 and nxt not in seen and nxt not in avoid:
                    seen.add(nxt)
                    q.append((nxt, path + [nxt]))
        return None

    # Find simple path from start -> end passing through threat1
    best_path = None
    if threat1:
        q = collections.deque([(start, [start])])
        while q:
            cur, path = q.popleft()
            if cur == end:
                if threat1 in path:
                    best_path = path
                    break
                continue
            if len(path) >= 8:
                continue
            for dr, dc in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                nr, nc = cur[0] + dr, cur[1] + dc
                nxt = (nr, nc)
                if 0 <= nr < 3 and 0 <= nc < 3 and nxt not in blocked and nxt not in path:
                    q.append((nxt, path + [nxt]))
    if not best_path:
        best_path = bfs(start, end, blocked)
    if not best_path:
        return {"found": True, "error": "No valid path found", "blocked": list(blocked), "anchors": anchors}

    # Execute real mouse drag across cell centers
    x0, y0 = coord_map[best_path[0]]
    page.mouse.move(x0, y0)
    page.mouse.down()
    page.wait_for_timeout(80)
    for rc in best_path[1:]:
        xi, yi = coord_map[rc]
        page.mouse.move(xi, yi, steps=5)
        page.wait_for_timeout(80)
    page.mouse.up()
    page.wait_for_timeout(450)

    after_txt = page.locator('[data-testid="field-intercept-map"]').last.inner_text()
    solved = "RELAY" in after_txt.upper() and ("INTERCEPTED" in after_txt.upper() or "EARNED" in after_txt.upper() or "LOCKED" in after_txt.upper())
    return {
        "found": True,
        "text_before": info["fullText"],
        "has_recycled_cold_wax_or_silver_ink": ("COLD WAX" in info["fullText"].upper() or "SILVER INK" in info["fullText"].upper()),
        "drag_path": best_path,
        "solved": solved,
        "text_after": after_txt,
    }


def run_smoke(web_dir):
    if not Path(web_dir).is_dir():
        print(json.dumps({"pass": False, "error": f"Web export dir not found: {web_dir}"}))
        return 2

    env = load_proxy_env()
    if not env["GEMINI_PROXY_URL"]:
        print(json.dumps({"pass": False, "error": "GEMINI_PROXY_URL not found in /tmp/.review_proxy_env or env"}))
        return 2

    SHOTS_DIR.mkdir(parents=True, exist_ok=True)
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

            # 1. Drive 001A briskly -> complete 5x5 Under-Map -> enter live-generated Case 001B!
            page.goto(f"http://127.0.0.1:{port}", wait_until="domcontentloaded")
            page.wait_for_selector("img", timeout=10000)
            page.wait_for_timeout(600)
            page.mouse.click(206, 760)
            page.wait_for_timeout(400)
            if page.locator('[data-testid="prologue-tap-skip"]').count() > 0:
                page.locator('[data-testid="prologue-tap-skip"]').first.click()
            page.wait_for_timeout(200)
            click_visible_text(page, "BEGIN INVESTIGATION")
            page.wait_for_timeout(950)

            # Pick Choice 1 A and Choice 2 A in 001A
            for _ in range(2):
                scroll_active_container(page, "bottom")
                page.wait_for_timeout(220)
                page.evaluate(
                    r"""() => {
                        const btns = Array.from(document.querySelectorAll('[role="button"]')).filter(b => b.getBoundingClientRect().width > 120);
                        for (let i = btns.length - 1; i >= 0; i--) {
                            if ((btns[i].getAttribute('aria-label') || '').toLowerCase().startsWith('choice a:')) { btns[i].scrollIntoView({block:'center'}); btns[i].click(); return; }
                        }
                    }"""
                )
                page.wait_for_timeout(800)

            scroll_active_container(page, "bottom")
            page.wait_for_timeout(200)
            click_visible_text(page, "DESCEND INTO THE UNDER-MAP", last=True)
            page.wait_for_timeout(850)
            if "START MAPPING" in page.locator("body").inner_text().upper():
                click_visible_text(page, "Start Mapping")
                page.wait_for_timeout(450)

            def tap5(r, c):
                b = page.evaluate(
                    """() => {
                        const svgs = Array.from(document.querySelectorAll('svg')).filter(x => x.getBoundingClientRect().width > 220);
                        const rect = svgs[svgs.length - 1].getBoundingClientRect();
                        return { x: rect.x, y: rect.y, w: rect.width };
                    }"""
                )
                page.mouse.click(b["x"] + (c + 0.5) * b["w"] / 5, b["y"] + (r + 0.5) * b["w"] / 5)
                page.wait_for_timeout(120)

            # Lock Pair A -> Skip remaining -> Continue Story into live-generated Case 001B
            for (r, c) in [(1, 1), (1, 2), (1, 3), (2, 3)]:
                tap5(r, c)
            page.wait_for_timeout(2800)
            click_visible_text(page, "Skip remaining")
            page.wait_for_timeout(250)
            click_visible_text(page, "Skip Now", exact=True)
            page.wait_for_timeout(1100)
            click_visible_text(page, "Continue Story")

            # Wait up to 90s for live Gemini Case 001B to finish generating & render Choice A!
            loaded_001b = False
            for _ in range(90):
                page.wait_for_timeout(1000)
                body = page.locator("body").inner_text()
                has_choice = page.locator('[role="button"][aria-label^="Choice A:" i]').count() > 0
                if "PART B" in body.upper() and has_choice:
                    loaded_001b = True
                    break
            check("live_001b_generated_and_rendered", loaded_001b, {"api_calls": len(api_log)})
            page.screenshot(path=str(SHOTS_DIR / "01_open.png"))

            # Advance to Scene 2 -> inspect & solve bespoke Field Intercept!
            chosen_1_label = ""
            if loaded_001b:
                scroll_active_container(page, "bottom")
                page.wait_for_timeout(250)
                chosen_1_label = page.evaluate(
                    r"""() => {
                        const btns = Array.from(document.querySelectorAll('[role="button"]')).filter(b => b.getBoundingClientRect().width > 120);
                        for (let i = btns.length - 1; i >= 0; i--) {
                            const lbl = bLabel = (btns[i].getAttribute('aria-label') || '');
                            if (lbl.toLowerCase().startsWith('choice a:')) {
                                btns[i].scrollIntoView({block:'center'});
                                btns[i].click();
                                return btns[i].innerText.replace(/\s+/g, ' ').trim();
                            }
                        }
                        return '';
                    }"""
                )
                page.wait_for_timeout(1200)
                page.screenshot(path=str(SHOTS_DIR / "02_scene2.png"))

                intercept_res = solve_field_intercept_by_drag(page)
                check("field_intercept_rendered", intercept_res.get("found") is True, intercept_res)
                check("field_intercept_no_cold_wax_or_silver_ink", not intercept_res.get("has_recycled_cold_wax_or_silver_ink", True), intercept_res)
                check("field_intercept_solved_by_drag", intercept_res.get("solved") is True, intercept_res)
                perks_after = page.locator('[data-testid="story-banked-perks-strip"]').last.inner_text().replace("\n", " ").strip() if page.locator('[data-testid="story-banked-perks-strip"]').count() > 0 else ""
                check("field_intercept_banks_signal_relay", "RELAY" in perks_after.upper() or "RELAY" in (intercept_res.get("text_after") or "").upper(), {"perks_after": perks_after})
                page.screenshot(path=str(SHOTS_DIR / "03_intercept_solved.png"))

                # Advance to Scene 3 -> inspect full prose continuity, timestamps, and scroll height!
                scroll_active_container(page, "bottom")
                page.wait_for_timeout(250)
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
                page.wait_for_timeout(1200)
                page.screenshot(path=str(SHOTS_DIR / "04_scene3.png"))

                full_001b_metrics = page.evaluate(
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
                prose_txt = full_001b_metrics["proseText"]
                scroll_h = full_001b_metrics["scrollHeight"]
                timestamps = parse_clock_minutes(prose_txt)
                mono_ok = check_monotonic_forward(timestamps)
                walk_contradiction = bool("WALK" in chosen_1_label.upper() and re.search(r"\b(drove|driving|cab|taxi|sedan)\b", prose_txt, re.I))
                double_metal = bool(re.search(r"\bbrass\b[^.!?]{0,60}\bcast in\b[^.!?]{0,25}\biron\b", prose_txt, re.I))

                check("monotonic_timestamps", mono_ok, timestamps)
                check("zero_travel_verb_contradictions", not walk_contradiction, {"choice": chosen_1_label})
                check("zero_double_metal_contradictions", not double_metal)
                check("case_001b_scroll_height_le_6500", scroll_h is not None and scroll_h <= 6500, {"scrollHeight": scroll_h})

                metrics = {
                    "api_calls": api_log,
                    "scrollHeight": scroll_h,
                    "timestamps": [t["label"] for t in timestamps],
                    "monotonic_timestamps": mono_ok,
                    "field_intercept": {
                        "found": intercept_res.get("found"),
                        "solved": intercept_res.get("solved"),
                        "drag_path": intercept_res.get("drag_path"),
                        "has_recycled_cold_wax_or_silver_ink": intercept_res.get("has_recycled_cold_wax_or_silver_ink"),
                    },
                    "perks_after_intercept": perks_after,
                    "screenshots": [str(SHOTS_DIR / f) for f in ["01_open.png", "02_scene2.png", "03_intercept_solved.png", "04_scene3.png"]],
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
    target = sys.argv[1] if len(sys.argv) > 1 else "/tmp/dl-build19-web"
    sys.exit(run_smoke(target))
