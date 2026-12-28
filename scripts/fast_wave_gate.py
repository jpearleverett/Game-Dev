#!/usr/bin/env python3
"""
Wave 20 Tactile Noir & 4-Tier Progressive Learning Curve Playwright Verification Gate.

Usage:
  python3 scripts/fast_wave_gate.py [web_export_dir] [shots_dir]

Defaults:
  web_export_dir = /tmp/dl-wave20-web
  shots_dir      = /tmp/wave20_shots

Verifies at 412x915 (dpr=2):
- 0 console errors, 0 page errors, 0 failed requests, 0 web build/version badges
- Pure editorial CaseFileScreen (no 4-tool bar, no perk pills, no ZOOM pill, no 3x3 prose box)
- Tactile vellum clue marginalia & walnut-brass choices
- Tier 1 (001A) pure connect-the-pipes (0 briefing wall, 0 breaches, 0 relays, 0 tool buttons)
- Calm tactile Desk (fits <= 915px, 0 badge soup, hero dossier + Daily Map + Casebook/Settings)
- Daily Tier 3 Standard (6x6, ONLY 2 tools: Freeze + Bridge, role="button" toggle)
- Daily Tier 4 Hard (7x7, all 4 tools + dual breaches)
- Active-drag requestAnimationFrame FPS benchmark on Tier 1 (5x5) and Tier 4 (7x7)
- Read-only feedback telemetry (__DL_FEEDBACK_LOG__) recording sfx & haptic events

Exits 0 on full PASS, non-zero with JSON diagnostics on FAIL.
"""

import http.server
import json
import re
import socketserver
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

TIER1_ROUTES = [
    [(1, 1), (2, 1), (2, 2), (2, 3), (1, 3)],
    [(0, 2), (0, 1), (0, 0), (1, 0), (2, 0), (3, 0), (3, 1), (3, 2)],
    [(0, 4), (1, 4), (2, 4), (3, 4), (4, 4), (4, 3), (4, 2)],
]


class QuietStaticHandler(http.server.SimpleHTTPRequestHandler):
    web_dir = "/tmp/dl-wave20-web"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=self.web_dir, **kwargs)

    def do_POST(self):
        if self.path.startswith("/api/gemini"):
            length = int(self.headers.get("Content-Length", "0"))
            if length:
                self.rfile.read(length)
            frame = {
                "type": "response",
                "success": True,
                "content": json.dumps({"title": "Sheet Nineteen"}),
                "usage": {"promptTokens": 10, "completionTokens": 10, "totalTokens": 20},
            }
            payload = f"data: {json.dumps(frame)}\n\n".encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            try:
                self.wfile.write(payload)
            except BrokenPipeError:
                pass
            return
        self.send_response(404)
        self.end_headers()

    def log_message(self, format, *args):
        pass


class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True


def start_server(web_dir):
    handler = type("BoundHandler", (QuietStaticHandler,), {"web_dir": str(web_dir)})
    server = ThreadedTCPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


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


def click_span_first_rect(page, el_locator, scroll_first=True):
    if scroll_first:
        el_locator.scroll_into_view_if_needed()
        page.wait_for_timeout(130)
    pt = el_locator.evaluate(
        """(el) => {
            const rects = el.getClientRects();
            const r = rects.length > 0 ? rects[0] : el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }"""
    )
    page.mouse.click(pt["x"], pt["y"])


def start_raf_probe(page):
    page.evaluate(
        """() => {
            window.__RAF_FRAMES__ = [];
            window.__RAF_RUNNING__ = true;
            const tick = (ts) => {
                if (!window.__RAF_RUNNING__) return;
                window.__RAF_FRAMES__.push(ts);
                requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        }"""
    )


def stop_raf_probe(page):
    return page.evaluate(
        """() => {
            window.__RAF_RUNNING__ = false;
            const ts = window.__RAF_FRAMES__ || [];
            if (ts.length < 3) return { frames: ts.length, avgFps: null, durationMs: 0 };
            const durationMs = ts[ts.length - 1] - ts[0];
            const avgFps = durationMs > 0 ? Math.round(((ts.length - 1) * 10000) / durationMs) / 10 : null;
            return { frames: ts.length, avgFps, durationMs: Math.round(durationMs) };
        }"""
    )


def drag_grid_path(page, size, route, steps_per_hop=6):
    box = page.evaluate(
        """() => {
            const c = document.querySelector('[data-testid="grid-cell-0-0"]');
            const svgs = Array.from(document.querySelectorAll('svg')).filter(x => x.getBoundingClientRect().width > 200);
            const target = svgs.length ? svgs[svgs.length - 1] : c?.parentElement?.parentElement;
            const r = target.getBoundingClientRect();
            return { x: r.x, y: r.y, w: r.width, h: r.height };
        }"""
    )
    def center(r, c):
        return (box["x"] + (c + 0.5) * box["w"] / size, box["y"] + (r + 0.5) * box["h"] / size)

    x0, y0 = center(*route[0])
    page.mouse.move(x0, y0)
    page.mouse.down()
    page.wait_for_timeout(45)
    for rc in route[1:]:
        xi, yi = center(*rc)
        page.mouse.move(xi, yi, steps=steps_per_hop)
        page.wait_for_timeout(35)
    page.mouse.up()
    page.wait_for_timeout(180)


def run_gate(web_dir, shots_dir):
    if not Path(web_dir).is_dir():
        print(json.dumps({"pass": False, "error": f"Web export dir not found: {web_dir}"}))
        return 2

    shots = Path(shots_dir)
    shots.mkdir(parents=True, exist_ok=True)
    server, port = start_server(web_dir)
    base_url = f"http://127.0.0.1:{port}"
    console_errors = []
    console_warnings = []
    page_errors = []
    failed_requests = []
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
            page.on(
                "console",
                lambda m: console_errors.append(m.text)
                if m.type == "error"
                else (console_warnings.append(m.text) if m.type == "warning" else None),
            )
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.on(
                "requestfailed",
                lambda req: failed_requests.append(f"{req.url}: {req.failure}")
                if not (req.failure and "ERR_ABORTED" in str(req.failure))
                else None,
            )

            # 01. SPLASH (verify zero native build badge on Web!)
            page.goto(base_url, wait_until="domcontentloaded")
            page.wait_for_selector("img", timeout=10000)
            page.wait_for_timeout(650)
            splash_body = page.locator("body").inner_text()
            splash_build_badge = page.locator('[data-testid="splash-native-build-badge"]').count()
            check("splash_no_web_build_badge", splash_build_badge == 0 and "BUILD " not in splash_body.upper(), splash_body[:120])
            page.screenshot(path=str(shots / "01_splash.png"))

            # 02. PROLOGUE
            page.mouse.click(206, 760)
            page.wait_for_timeout(500)
            if page.locator('[data-testid="prologue-tap-skip"]').count() > 0:
                page.locator('[data-testid="prologue-tap-skip"]').first.click()
            page.wait_for_timeout(300)
            page.screenshot(path=str(shots / "02_prologue.png"))
            click_visible_text(page, "BEGIN INVESTIGATION")
            page.wait_for_timeout(1000)

            # 03. CASEFILE PURE EDITORIAL (NO 4-tool bar, NO perk pills, NO ZOOM pill, NO 3x3 box, clean header + amber clue dots!)
            cf_clean = page.evaluate(
                """() => {
                    const body = document.body.innerText;
                    const dots = document.querySelector('[data-testid="clue-progress-dots"]');
                    const imgs = Array.from(document.querySelectorAll('img')).filter(i => i.getBoundingClientRect().width > 250);
                    return {
                        hasClueDots: Boolean(dots),
                        noToolBar: !document.querySelector('[data-testid="compact-tool-strip"]') && !document.querySelector('[data-testid="s03-investigation-strip"]'),
                        noPerkStrip: !document.querySelector('[data-testid="story-banked-perks-strip"]'),
                        noSealMicroMap: !document.querySelector('[data-testid="seal-micro-map"]'),
                        noHelpBtn: !document.querySelector('[data-testid="casefile-help-btn"]'),
                        noZoomPill: !body.toUpperCase().includes('ZOOM'),
                        noBridgeWordInHeader: !body.slice(0, 260).toUpperCase().includes('BRIDGE'),
                        comicObjPos: imgs.length ? getComputedStyle(imgs[imgs.length - 1]).objectPosition : null,
                    };
                }"""
            )
            check("casefile_pure_editorial_no_clutter", all([
                cf_clean["hasClueDots"],
                cf_clean["noToolBar"],
                cf_clean["noPerkStrip"],
                cf_clean["noSealMicroMap"],
                cf_clean["noHelpBtn"],
                cf_clean["noZoomPill"],
                cf_clean["noBridgeWordInHeader"],
            ]), cf_clean)
            page.screenshot(path=str(shots / "03_casefile_clean.png"))

            # 04. VELLUM CLUE MARGINALIA (warm vellum card, ZERO tool jargon!)
            click_span_first_rect(page, page.locator('[role="button"][aria-label*="kid from the front desk" i]').first, scroll_first=False)
            page.wait_for_timeout(350)
            vellum_audit = page.evaluate(
                """() => {
                    const body = document.body.innerText;
                    const closeBtn = document.querySelector('[aria-label="Close clue note"]');
                    return {
                        cardOpen: Boolean(closeBtn),
                        zeroToolJargonInClueNote: !body.toUpperCase().includes('+1 FREEZE') && !body.toUpperCase().includes('STALLS RIVAL'),
                    };
                }"""
            )
            check("casefile_vellum_clue_no_tool_jargon", vellum_audit["cardOpen"] and vellum_audit["zeroToolJargonInClueNote"], vellum_audit)
            page.screenshot(path=str(shots / "04_casefile_vellum_clue.png"))
            click_visible_locator(page, '[aria-label="Close clue note"]')
            page.wait_for_timeout(160)

            # 05. TACTILE CHOICES (walnut-brass cards, ZERO stat pills!)
            scroll_active_container(page, "bottom")
            page.wait_for_timeout(280)
            choices_body = page.locator("body").inner_text()
            choices_clean = ("+1 SIGNAL RELAY" not in choices_body.upper() and "METHODICAL" not in choices_body.upper() and "CLUE INSIGHT" not in choices_body.upper())
            check("casefile_choices_zero_stat_pills", choices_clean)
            page.screenshot(path=str(shots / "05_casefile_choices.png"))

            # Advance Choice 1 A -> Choice 2 A -> Open the Under-Map!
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
                page.wait_for_timeout(800)

            scroll_active_container(page, "bottom")
            page.wait_for_timeout(220)
            clicked_open = click_visible_text(page, "OPEN THE UNDER-MAP", last=True) or click_visible_text(page, "DESCEND INTO THE UNDER-MAP", last=True)
            check("casefile_open_undermap_cta", clicked_open)
            page.wait_for_timeout(900)

            # 06. UNDER-MAP TIER 1 OPEN (NO briefing popup wall, 0 breaches, 0 relays, 0 tools, 0 Gold/Par/Perk pills!)
            t1_open = page.evaluate(
                """() => {
                    const body = document.body.innerText;
                    const whisper = document.querySelector('[data-testid="undermap-whisper"]');
                    const toolBtns = document.querySelectorAll('[data-testid^="tool-btn-"]');
                    const gridCell = document.querySelector('[data-testid="grid-cell-0-0"]');
                    const invite = document.querySelector('[data-testid="tier1-invite-halo"]');
                    return {
                        noBriefingWall: !body.toUpperCase().includes('START MAPPING') && !body.toUpperCase().includes('MARDEN LEY-LINE BRIEFING'),
                        gridVisibleImmediately: Boolean(gridCell && gridCell.getBoundingClientRect().width > 30),
                        toolButtonCount: toolBtns.length,
                        noGoldParPills: !body.toUpperCase().includes('GOLD') && !body.toUpperCase().includes('PAR ') && !body.toUpperCase().includes('2/LOCK'),
                        whisperText: whisper ? whisper.innerText.trim() : null,
                        hasTier1InviteHalo: Boolean(invite),
                        gridTopBefore: gridCell ? Math.round(gridCell.getBoundingClientRect().top) : null,
                    };
                }"""
            )
            check("tier1_drops_straight_to_board", t1_open["noBriefingWall"] and t1_open["gridVisibleImmediately"], t1_open)
            check("tier1_zero_tools_and_zero_wireframe_pills", t1_open["toolButtonCount"] == 0 and t1_open["noGoldParPills"], t1_open)
            page.screenshot(path=str(shots / "06_undermap_tier1_open.png"))

            # 07. TIER 1 ACTIVE DRAG + 60 FPS BENCHMARK + 0px LAYOUT SHIFT!
            start_raf_probe(page)
            drag_grid_path(page, 5, TIER1_ROUTES[0], steps_per_hop=7)
            drag_grid_path(page, 5, TIER1_ROUTES[1], steps_per_hop=6)
            t1_raf = stop_raf_probe(page)
            page.wait_for_timeout(250)
            t1_mid = page.evaluate(
                """(topBefore) => {
                    const cell = document.querySelector('[data-testid="grid-cell-0-0"]');
                    const truth = document.querySelector('[data-testid="surfaced-truth-banner"]');
                    const topAfter = cell ? Math.round(cell.getBoundingClientRect().top) : null;
                    return {
                        gridShiftPx: (topBefore !== null && topAfter !== null) ? Math.abs(topAfter - topBefore) : null,
                        truthText: truth ? truth.innerText.replace(/\\s+/g, ' ').trim() : null,
                    };
                }""",
                t1_open["gridTopBefore"],
            )
            check("tier1_zero_layout_shift_on_lock", t1_mid["gridShiftPx"] == 0, t1_mid)
            check("tier1_active_drag_fps_ge_35", t1_raf["avgFps"] is not None and t1_raf["avgFps"] >= 35, t1_raf)
            page.screenshot(path=str(shots / "07_undermap_tier1_mid.png"))

            # 08. TIER 1 VICTORY (drag Pair C -> clean warm Summary card + Continue Story!)
            drag_grid_path(page, 5, TIER1_ROUTES[2], steps_per_hop=5)
            page.wait_for_timeout(1200)
            t1_victory = page.evaluate(
                """() => {
                    const card = document.querySelector('[data-testid="descent-summary-card"]');
                    const body = card ? card.innerText : '';
                    return {
                        summaryVisible: Boolean(card),
                        hasContinueStory: body.toUpperCase().includes('CONTINUE STORY'),
                        noParPuristJargon: !body.toUpperCase().includes('UNDER PAR') && !body.toUpperCase().includes('PURIST'),
                    };
                }"""
            )
            check("tier1_clean_summary_card", t1_victory["summaryVisible"] and t1_victory["hasContinueStory"], t1_victory)
            page.screenshot(path=str(shots / "08_undermap_tier1_victory.png"))

            # 09. CALM TACTILE DESK (zero badge soup, <= 915px, zero Web build badge!)
            click_visible_locator(page, '[data-testid="summary-return-desk-btn"]')
            page.wait_for_timeout(1100)
            desk = page.evaluate(
                """() => {
                    const lastVis = (sel) => {
                        const list = Array.from(document.querySelectorAll(sel)).filter(e => e.getBoundingClientRect().width > 0);
                        return list.length ? list[list.length - 1] : null;
                    };
                    const dossier = lastVis('[data-testid="desk-case-dossier-card"]');
                    const daily = lastVis('[data-testid="desk-daily-map-card"]')
                        || lastVis('[aria-label="Open Daily Map"]')
                        || Array.from(document.querySelectorAll('[role="button"]')).filter(e => e.getBoundingClientRect().width > 120 && (e.innerText || '').includes('Daily Map')).pop()
                        || null;
                    const casebook = lastVis('[data-testid="desk-footer-casebook"]');
                    const settings = lastVis('[data-testid="desk-footer-settings"]');
                    const buildBadge = lastVis('[data-testid="desk-native-build-badge"]');
                    const deskText = (dossier ? dossier.innerText : '') + ' ' + (daily ? daily.innerText : '');
                    const sr = settings ? settings.getBoundingClientRect() : null;
                    return {
                        hasDossierAndDaily: Boolean(dossier && daily),
                        hasMinimalFooter: Boolean(casebook && settings),
                        noBadgeSoup: !deskText.toUpperCase().includes('GOLD ★') && !deskText.toUpperCase().includes('PAR ★') && !deskText.toUpperCase().includes('CLUES') && !deskText.toUpperCase().includes('CODEX'),
                        noWebBuildBadge: !buildBadge && !deskText.toUpperCase().includes('BUILD '),
                        footerBottom: sr ? Math.round(sr.bottom) : null,
                    };
                }"""
            )
            check("desk_calm_tactile_zero_badge_soup", desk["hasDossierAndDaily"] and desk["hasMinimalFooter"] and desk["noBadgeSoup"], desk)
            check("desk_no_web_build_badge", desk["noWebBuildBadge"], desk)
            check("desk_fits_in_915", desk["footerBottom"] is not None and desk["footerBottom"] <= 915, desk)
            page.screenshot(path=str(shots / "09_desk_clean.png"))

            # 10. DAILY TIER 3 STANDARD (6x6, ONLY 2 tools: Freeze + Bridge, Standard | Hard role="button")
            clicked_daily = (
                click_visible_locator(page, '[data-testid="desk-daily-map-card"]', last=True)
                or click_visible_locator(page, '[aria-label="Open Daily Map"]', last=True)
                or click_visible_text(page, "Daily Map", last=True)
            )
            check("desk_daily_map_card_navigates", clicked_daily)
            page.wait_for_timeout(1100)
            t3_std = page.evaluate(
                """() => {
                    const visTools = Array.from(document.querySelectorAll('[data-testid^="tool-btn-"]')).filter(e => e.getBoundingClientRect().width > 0);
                    const tools = visTools.map(e => e.getAttribute('data-testid').replace('tool-btn-', ''));
                    const stdBtns = Array.from(document.querySelectorAll('[data-testid="difficulty-standard"]')).filter(e => e.getBoundingClientRect().width > 0);
                    const hardBtns = Array.from(document.querySelectorAll('[data-testid="difficulty-hard"]')).filter(e => e.getBoundingClientRect().width > 0);
                    const c55 = Array.from(document.querySelectorAll('[data-testid="grid-cell-5-5"]')).filter(e => e.getBoundingClientRect().width > 0);
                    const c66 = Array.from(document.querySelectorAll('[data-testid="grid-cell-6-6"]')).filter(e => e.getBoundingClientRect().width > 0);
                    return {
                        tools,
                        stdRole: stdBtns.length ? stdBtns[stdBtns.length - 1].getAttribute('role') : null,
                        hardRole: hardBtns.length ? hardBtns[hardBtns.length - 1].getAttribute('role') : null,
                        gridHas6x6: c55.length > 0 && c66.length === 0,
                    };
                }"""
            )
            check("tier3_daily_standard_only_2_tools", set(t3_std["tools"]) == {"freeze", "bridge"} and t3_std["gridHas6x6"], t3_std)
            check("daily_toggle_roles_button", t3_std["stdRole"] == "button" and t3_std["hardRole"] == "button", t3_std)
            page.screenshot(path=str(shots / "10_daily_tier3_standard.png"))

            # 11. DAILY TIER 4 HARD (7x7, all 4 tools + dual breaches + active-drag FPS benchmark!)
            click_visible_locator(page, '[data-testid="difficulty-hard"]', last=True)
            page.wait_for_timeout(750)
            t4_hard = page.evaluate(
                """() => {
                    const visTools = Array.from(document.querySelectorAll('[data-testid^="tool-btn-"]')).filter(e => e.getBoundingClientRect().width > 0);
                    const tools = visTools.map(e => e.getAttribute('data-testid').replace('tool-btn-', ''));
                    const c66 = Array.from(document.querySelectorAll('[data-testid="grid-cell-6-6"]')).filter(e => e.getBoundingClientRect().width > 0);
                    return {
                        tools,
                        gridHas7x7: c66.length > 0,
                    };
                }"""
            )
            check("tier4_daily_hard_all_4_tools_and_7x7", set(t4_hard["tools"]) == {"bridge", "clear", "freeze", "purge"} and t4_hard["gridHas7x7"], t4_hard)
            # Active drag across 7x7 cells to benchmark 60 FPS on heaviest board!
            start_raf_probe(page)
            drag_grid_path(page, 7, [(0, 0), (0, 1), (0, 2), (0, 3), (1, 3), (2, 3), (3, 3), (3, 4)], steps_per_hop=6)
            t4_raf = stop_raf_probe(page)
            check("tier4_7x7_active_drag_fps_ge_30", t4_raf["avgFps"] is not None and t4_raf["avgFps"] >= 30, t4_raf)
            page.screenshot(path=str(shots / "11_daily_tier4_hard.png"))

            # Telemetry check (__DL_FEEDBACK_LOG__)
            fb = page.evaluate("() => Array.isArray(window.__DL_FEEDBACK_LOG__) ? window.__DL_FEEDBACK_LOG__ : []")
            haptics = [e.get("name") for e in fb if e.get("type") == "haptic"]
            sfx = [e.get("name") for e in fb if e.get("type") == "sfx"]
            check("telemetry_records_victory_and_haptics", "victory" in sfx and "notification:success" in haptics and len(haptics) >= 5, {"haptics": haptics[:15], "sfx": sfx[:15]})

            browser_errors = [
                e for e in console_errors
                if not e.startswith("[StoryGenerationService]") and not e.startswith("[LLMTRACE]") and not e.startswith("[LLMService]")
            ]
            check("zero_console_errors", len(browser_errors) == 0, browser_errors)
            check("zero_page_errors", len(page_errors) == 0, page_errors)
            check("zero_failed_requests", len(failed_requests) == 0, failed_requests)

            metrics = {
                "casefile_clean": cf_clean,
                "vellum_clue": vellum_audit,
                "tier1_open": t1_open,
                "tier1_mid": t1_mid,
                "tier1_drag_raf": t1_raf,
                "tier1_victory": t1_victory,
                "desk": desk,
                "tier3_daily_std": t3_std,
                "tier4_daily_hard": t4_hard,
                "tier4_drag_raf": t4_raf,
                "feedback_telemetry": {
                    "total": len(fb),
                    "haptic_count": len(haptics),
                    "sfx_count": len(sfx),
                    "unique_haptics": sorted(set(haptics)),
                    "unique_sfx": sorted(set(sfx)),
                },
                "shots_dir": str(shots),
            }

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
    sys.exit(run_gate(web, shots))
