#!/usr/bin/env python3
"""
Reusable fast Playwright verification gate for Dead Letters web exports.

Usage:
  python3 scripts/fast_wave_gate.py [web_export_dir]

Exits 0 on full PASS, non-zero with JSON assertion diagnostics on FAIL.
"""

import http.server
import json
import socketserver
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright


class QuietStaticHandler(http.server.SimpleHTTPRequestHandler):
    web_dir = "/tmp/dl-build19-web"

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


def run_gate(web_dir):
    if not Path(web_dir).is_dir():
        print(json.dumps({"pass": False, "error": f"Web export dir not found: {web_dir}"}))
        return 2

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

            # 1. Splash -> Prologue -> Case 001A
            page.goto(base_url, wait_until="domcontentloaded")
            page.wait_for_selector("img", timeout=10000)
            page.wait_for_timeout(600)
            page.mouse.click(206, 760)
            page.wait_for_timeout(400)
            if page.locator('[data-testid="prologue-tap-skip"]').count() > 0:
                page.locator('[data-testid="prologue-tap-skip"]').first.click()
            page.wait_for_timeout(200)
            click_visible_text(page, "BEGIN INVESTIGATION")
            page.wait_for_timeout(1000)

            # 2. CaseFile S03 checks
            s03 = page.evaluate(
                """() => {
                    const strip = document.querySelector('[data-testid="s03-investigation-strip"]');
                    const sr = strip ? strip.getBoundingClientRect() : null;
                    const helpBtn = document.querySelector('[data-testid="casefile-help-btn"]');
                    const span = document.querySelector('[role="button"][aria-label*="kid from the front desk" i]');
                    const micro = document.querySelector('[data-testid="seal-micro-map"]');
                    const mr = micro ? micro.getBoundingClientRect() : null;
                    const imgs = Array.from(document.querySelectorAll('img')).filter(i => i.getBoundingClientRect().width > 250);
                    const imgObjPos = imgs.length ? getComputedStyle(imgs[imgs.length - 1]).objectPosition : null;
                    return {
                        stripCompactH: sr ? Math.round(sr.height) : null,
                        helpBtnVisible: Boolean(helpBtn && helpBtn.getBoundingClientRect().width > 0),
                        helpBtnRole: helpBtn ? helpBtn.getAttribute('role') : null,
                        spanTopBeforePin: span ? Math.round(span.getClientRects()[0].top) : null,
                        microTop: mr ? Math.round(mr.top) : null,
                        comicPanelObjectPosition: imgObjPos,
                    };
                }"""
            )
            check("s03_investigation_strip_compact", s03["stripCompactH"] is not None and s03["stripCompactH"] <= 46, s03)
            check("casefile_help_btn", s03["helpBtnVisible"] and s03["helpBtnRole"] == "button", s03)
            check("seal_micro_map_after_p1", s03["microTop"] is not None and s03["microTop"] < 960, s03)
            check("comic_panel_top_biased_framing", s03["comicPanelObjectPosition"] == "50% 18%", s03)

            click_visible_locator(page, '[data-testid="casefile-help-btn"]')
            page.wait_for_timeout(280)
            help_open = page.locator('[data-testid="casefile-help-modal"]').count() > 0
            check("casefile_help_modal_opens", help_open)
            click_visible_text(page, "Got It", exact=True)
            page.wait_for_timeout(200)

            # Pin Clue #1 -> 0px prose jump, obs-first-pin-effect, 0px overlap top toast
            click_span_first_rect(
                page,
                page.locator('[role="button"][aria-label*="kid from the front desk" i]').first,
                scroll_first=False,
            )
            page.wait_for_timeout(320)
            pin1 = page.evaluate(
                """(beforeTop) => {
                    const span = document.querySelector('[role="button"][aria-label*="kid from the front desk" i]');
                    const afterTop = span ? Math.round(span.getClientRects()[0].top) : null;
                    const eff = document.querySelector('[data-testid="obs-first-pin-effect"]');
                    const desk = Array.from(document.querySelectorAll('[role="button"]')).find(x => (x.innerText || '').trim().toUpperCase().includes('DESK') && x.getBoundingClientRect().top < 100);
                    const cluePill = Array.from(document.querySelectorAll('*')).find(x => (x.innerText || '').trim() === '◆ 1/4' || ((x.innerText || '').includes('1/4') && x.getBoundingClientRect().top < 100 && x.getBoundingClientRect().left > 250 && x.getBoundingClientRect().width < 90));
                    const helpBtn = document.querySelector('[data-testid="casefile-help-btn"]');
                    let toastR = null;
                    for (const el of document.querySelectorAll('*')) {
                        if ((el.innerText || '').includes('Pinned to the Map') && getComputedStyle(el).position === 'absolute') {
                            const r = el.getBoundingClientRect();
                            toastR = { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) };
                            break;
                        }
                    }
                    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
                    const overlap = (a, b) => Boolean(a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
                    return {
                        proseShiftPx: (beforeTop !== null && afterTop !== null) ? Math.abs(afterTop - beforeTop) : null,
                        firstPinEffectText: eff ? eff.innerText.trim() : null,
                        toastR,
                        overlapsDesk: overlap(toastR, box(desk)),
                        overlapsCluePill: overlap(toastR, box(cluePill)),
                        overlapsHelpBtn: overlap(toastR, box(helpBtn)),
                    };
                }""",
                s03["spanTopBeforePin"],
            )
            check("pin1_zero_prose_shift", pin1["proseShiftPx"] == 0, pin1)
            check("pin1_first_effect_subtitle", bool(pin1["firstPinEffectText"] and "Stalls rival ink" in pin1["firstPinEffectText"]), pin1)
            check(
                "casefile_toast_zero_overlap",
                bool(pin1["toastR"]) and not pin1["overlapsDesk"] and not pin1["overlapsCluePill"] and not pin1["overlapsHelpBtn"],
                pin1,
            )
            click_visible_locator(page, '[aria-label="Close clue note"]')
            page.wait_for_timeout(150)

            # Solve SealMicroMap -> scroll > 120px -> compact-tool-strip
            page.locator('[data-testid="seal-micro-map"]').last.scroll_into_view_if_needed()
            page.wait_for_timeout(180)
            for cid in ["micro-cell-0-1", "micro-cell-1-1", "micro-cell-2-1", "micro-cell-2-2"]:
                page.locator(f'[data-testid="{cid}"]').last.click()
                page.wait_for_timeout(110)
            page.wait_for_timeout(280)
            scroll_active_container(page, 260)
            page.wait_for_timeout(260)
            compact = page.evaluate(
                """() => {
                    const c = document.querySelector('[data-testid="compact-tool-strip"]');
                    const r = c ? c.getBoundingClientRect() : null;
                    return { mounted: Boolean(c), h: r ? Math.round(r.height) : null };
                }"""
            )
            check("compact_tool_strip_on_scroll", compact["mounted"] and compact["h"] is not None and compact["h"] <= 40, compact)

            # Scene 2 Choice A -> YOU CHOSE clearance
            scroll_active_container(page, "bottom")
            page.wait_for_timeout(220)
            page.evaluate(
                r"""() => {
                    for (const b of document.querySelectorAll('[role="button"]')) {
                        if ((b.getAttribute('aria-label') || '').toLowerCase().startsWith('choice a:')) { b.scrollIntoView({block:'center'}); b.click(); return; }
                    }
                }"""
            )
            page.wait_for_timeout(900)
            you_chose = page.evaluate(
                """() => {
                    const yc = Array.from(document.querySelectorAll('*')).find(e => e.children.length === 0 && (e.innerText || '').toUpperCase().includes('YOU CHOSE'));
                    const fade = document.querySelector('[data-testid="casefile-top-scroll-fade"]');
                    const stickyBottom = fade ? Math.round(fade.getBoundingClientRect().top) : 112;
                    const yr = yc ? yc.getBoundingClientRect() : null;
                    return { youChoseTop: yr ? Math.round(yr.top) : null, stickyBottom };
                }"""
            )
            check(
                "scene2_you_chose_clears_sticky_header",
                you_chose["youChoseTop"] is not None and you_chose["youChoseTop"] >= you_chose["stickyBottom"] - 2,
                you_chose,
            )

            # Scene 3 Choice A -> Deduction -> CHOOSE YOUR EDGE all 4 tools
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
            page.wait_for_timeout(900)
            scroll_active_container(page, "bottom")
            page.wait_for_timeout(220)
            page.evaluate(
                """() => {
                    const card = document.querySelector('[data-testid="deduce-the-lead-card"]');
                    const btns = card ? Array.from(card.querySelectorAll('[role="button"]')) : [];
                    if (btns[1]) btns[1].click();
                }"""
            )
            page.wait_for_timeout(420)
            edge4 = page.evaluate(
                """() => {
                    const wrap = document.querySelector('[data-testid="deduction-choose-edge"]');
                    if (!wrap) return null;
                    const btns = Array.from(wrap.querySelectorAll('[role="button"]'));
                    return { count: btns.length, allRoleButton: btns.every(b => b.getAttribute('role') === 'button') };
                }"""
            )
            check("choose_edge_all_4_tools", bool(edge4 and edge4["count"] == 4 and edge4["allRoleButton"]), edge4)

            # 3. Under-Map 5x5 checks
            scroll_active_container(page, "bottom")
            page.wait_for_timeout(180)
            click_visible_text(page, "DESCEND INTO THE UNDER-MAP", last=True)
            page.wait_for_timeout(900)
            briefing = page.evaluate(
                """() => {
                    const b = document.body.innerText;
                    return {
                        gold: b.includes('GOLD: 0 claims'),
                        par: b.includes('PAR:'),
                        purist: b.includes('PURIST: 0 tools'),
                        claimDef: b.includes('Crimson reaches a landmark = Claim'),
                    };
                }"""
            )
            check("briefing_3_medal_pills_and_claim_def", all(briefing.values()), briefing)
            if "START MAPPING" in page.locator("body").inner_text().upper():
                click_visible_text(page, "Start Mapping")
                page.wait_for_timeout(480)

            click_visible_locator(page, '[data-testid="undermap-legend-btn"]')
            page.wait_for_timeout(320)
            legend_roles = page.evaluate(
                """() => ({
                    board: document.querySelector('[data-testid="legend-tab-board"]')?.getAttribute('role') || null,
                    tools: document.querySelector('[data-testid="legend-tab-tools"]')?.getAttribute('role') || null,
                })"""
            )
            check("legend_tabs_role_button", legend_roles["board"] == "button" and legend_roles["tools"] == "button", legend_roles)
            click_visible_text(page, "Got It", exact=True)
            page.wait_for_timeout(200)

            def get_bx():
                return page.evaluate(
                    """() => {
                        const svgs = Array.from(document.querySelectorAll('svg')).filter(x => x.getBoundingClientRect().width > 220);
                        const s = svgs[svgs.length - 1];
                        const r = s.getBoundingClientRect();
                        return { x: r.x, y: r.y, w: r.width };
                    }"""
                )

            def tap(r, c):
                b = get_bx()
                page.mouse.click(b["x"] + (c + 0.5) * b["w"] / 5, b["y"] + (r + 0.5) * b["w"] / 5)
                page.wait_for_timeout(120)

            for (r, c) in [(1, 1), (1, 2), (1, 3), (2, 3)]:
                tap(r, c)
            page.wait_for_timeout(280)

            toast_fade = page.evaluate(
                """() => {
                    const links = document.querySelector('[data-testid="undermap-footer-links"]');
                    const op = links ? parseFloat(getComputedStyle(links).opacity) : null;
                    let toastVisible = false;
                    for (const el of document.querySelectorAll('*')) {
                        if ((el.innerText || '').includes('Truth Surfaced') && getComputedStyle(el).position === 'absolute') {
                            toastVisible = true; break;
                        }
                    }
                    return { toastVisible, footerLinksOpacity: op };
                }"""
            )
            check("undermap_toast_fades_footer_links", toast_fade["toastVisible"] and toast_fade["footerLinksOpacity"] == 0, toast_fade)

            # Smart BRIDGE targeting
            click_visible_text(page, "BRIDGE", exact=True)
            page.wait_for_timeout(220)
            bridge_targets = page.evaluate(
                """() => ({
                    crossing: document.querySelectorAll('[data-testid^="bridge-crossing-target-"]').length,
                    openTicks: document.querySelectorAll('[data-testid^="bridge-open-tick-"]').length,
                })"""
            )
            check("smart_bridge_targeting", bridge_targets["crossing"] >= 1 and bridge_targets["openTicks"] <= 14, bridge_targets)
            click_visible_text(page, "BRIDGE", exact=True)
            page.wait_for_timeout(180)

            # Mid-board Resume on Desk
            page.wait_for_timeout(2600)
            click_visible_text(page, "Re-read the scene")
            page.wait_for_timeout(520)
            click_visible_text(page, "DESK")
            page.wait_for_timeout(800)
            resume_btn = page.evaluate(
                """() => {
                    const btns = Array.from(document.querySelectorAll('[data-testid="desk-resume-undermap-btn"]')).filter(b => b.getBoundingClientRect().width > 0);
                    const btn = btns[btns.length - 1];
                    return btn ? { visible: true, role: btn.getAttribute('role'), text: btn.innerText.replace(/\\s+/g, ' ').trim() } : { visible: false };
                }"""
            )
            check("desk_resume_undermap_btn", resume_btn.get("visible") and "1/3 SEALED" in resume_btn.get("text", ""), resume_btn)

            # Resume -> complete 5x5 -> verify ALL THREADS SEALED clears col indices 01..05
            click_visible_locator(page, '[data-testid="desk-resume-undermap-btn"]')
            page.wait_for_timeout(850)
            click_visible_text(page, "BRIDGE", exact=True)
            page.wait_for_timeout(160)
            tap(1, 2)
            page.wait_for_timeout(240)
            for (r, c) in [(0, 2), (1, 2), (2, 2), (3, 2), (3, 3), (4, 3)]:
                tap(r, c)
            page.wait_for_timeout(280)
            click_visible_locator(page, '[data-testid="fast-seal-final-btn"]')
            page.wait_for_timeout(320)
            victory_clear = page.evaluate(
                """() => {
                    const banners = Array.from(document.querySelectorAll('*')).filter(e => e.children.length === 0 && (e.innerText || '').toUpperCase().includes('ALL THREADS SEALED') && e.getBoundingClientRect().width > 0);
                    const cols = Array.from(document.querySelectorAll('*')).filter(e => e.children.length === 0 && (e.innerText || '').trim() === '03' && e.getBoundingClientRect().top > 120);
                    const br = banners.length ? banners[banners.length - 1].getBoundingClientRect() : null;
                    const cr = cols.length ? cols[cols.length - 1].getBoundingClientRect() : null;
                    return { bannerBottom: br ? Math.round(br.bottom) : null, col03Top: cr ? Math.round(cr.top) : null };
                }"""
            )
            check(
                "all_threads_sealed_clears_col_indices",
                victory_clear["bannerBottom"] is not None
                and victory_clear["col03Top"] is not None
                and victory_clear["bannerBottom"] <= victory_clear["col03Top"] + 2,
                victory_clear,
            )
            page.wait_for_timeout(850)
            click_visible_locator(page, '[data-testid="summary-return-desk-btn"]')
            page.wait_for_timeout(800)

            # 4. Daily 6x6/7x7 roles + Desk 6x6 ✓ badge & <= 915px fit
            page.evaluate(
                """() => {
                    const now = new Date();
                    const today = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
                    const sizes = { [today]: { '6x6': true, '7x7': false } };
                    localStorage.setItem('undermap_daily_completed_sizes_v1', JSON.stringify(sizes));
                    window.__DEAD_LETTERS_DAILY_SIZES__ = sizes;
                }"""
            )
            click_visible_text(page, "DAILY MARDEN DRIFT")
            page.wait_for_timeout(850)
            if "START MAPPING" in page.locator("body").inner_text().upper():
                click_visible_text(page, "Start Mapping")
                page.wait_for_timeout(400)
            daily_roles = page.evaluate(
                """() => ({
                    std: document.querySelector('[data-testid="difficulty-standard"]')?.getAttribute('role') || null,
                    hard: document.querySelector('[data-testid="difficulty-hard"]')?.getAttribute('role') || null,
                })"""
            )
            check("daily_size_toggles_role_button", daily_roles["std"] == "button" and daily_roles["hard"] == "button", daily_roles)
            click_visible_text(page, "Back to Desk")
            page.wait_for_timeout(750)

            desk_fit = page.evaluate(
                """() => {
                    const badges = Array.from(document.querySelectorAll('[data-testid="desk-daily-6x6-badge"]')).filter(e => e.getBoundingClientRect().width > 0);
                    const archs = Array.from(document.querySelectorAll('[data-testid="desk-branch-archive-btn"]')).filter(e => e.getBoundingClientRect().width > 0);
                    const ar = archs.length ? archs[archs.length - 1].getBoundingClientRect() : null;
                    return {
                        badge6x6: badges.length ? badges[badges.length - 1].innerText.trim() : null,
                        archiveBottom: ar ? Math.round(ar.bottom) : null,
                    };
                }"""
            )
            check("desk_daily_6x6_badge", desk_fit["badge6x6"] == "6×6 ✓", desk_fit)
            check("desk_fits_in_915", desk_fit["archiveBottom"] is not None and desk_fit["archiveBottom"] <= 915, desk_fit)

            # 5. Feedback telemetry ring buffer check (__DL_FEEDBACK_LOG__)
            feedback_log = page.evaluate("() => Array.isArray(window.__DL_FEEDBACK_LOG__) ? window.__DL_FEEDBACK_LOG__ : []")
            haptic_events = [e for e in feedback_log if e.get("type") == "haptic"]
            sfx_events = [e for e in feedback_log if e.get("type") == "sfx"]
            check("feedback_log_records_haptics", len(haptic_events) >= 3, {"count": len(haptic_events)})
            check("feedback_log_records_sfx", len(sfx_events) >= 2, {"count": len(sfx_events)})

            browser_errors = [
                e for e in console_errors
                if not e.startswith("[StoryGenerationService]") and not e.startswith("[LLMTRACE]") and not e.startswith("[LLMService]")
            ]
            check("zero_console_errors", len(browser_errors) == 0, browser_errors)
            check("zero_page_errors", len(page_errors) == 0, page_errors)
            check("zero_failed_requests", len(failed_requests) == 0, failed_requests)

            metrics = {
                "s03": s03,
                "pin1": pin1,
                "compact_tool_strip": compact,
                "scene2_you_chose": you_chose,
                "choose_edge_4": edge4,
                "briefing": briefing,
                "legend_roles": legend_roles,
                "daily_roles": daily_roles,
                "toast_fade": toast_fade,
                "bridge_targets": bridge_targets,
                "victory_clear": victory_clear,
                "desk_resume": resume_btn,
                "desk_fit": desk_fit,
                "feedback_telemetry": {
                    "total": len(feedback_log),
                    "haptic_count": len(haptic_events),
                    "sfx_count": len(sfx_events),
                    "sample_haptics": [e.get("name") for e in haptic_events[:5]],
                    "sample_sfx": [e.get("name") for e in sfx_events[:5]],
                },
            }

            browser.close()
    finally:
        server.shutdown()
        server.server_close()

    result = {"pass": len(failures) == 0, "failure_count": len(failures), "failures": failures, "metrics": metrics}
    print(json.dumps(result, indent=2))
    return 0 if len(failures) == 0 else 1


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "/tmp/dl-wave18-web"
    sys.exit(run_gate(target))
