"""End-to-end Playwright playtest for Aurora Sheet: Hammer & Frost."""
import os
import sys
import time
import socket
import subprocess
from pathlib import Path

sys.path.insert(0, "~/.local/lib/python3.12/site-packages")
from playwright.sync_api import sync_playwright

ENTRY_DIR = Path(__file__).resolve().parent.parent
PORT = 8766


def wait_for_port(port: int, timeout: float = 8.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                return
        except OSError:
            time.sleep(0.1)
    raise RuntimeError(f"Static server did not start on port {port}")


def run_playtest() -> None:
    server = subprocess.Popen(
        ["node", str(ENTRY_DIR / "serve.ts"), "--port", str(PORT)],
        cwd=str(ENTRY_DIR),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    console_errors = []
    page_errors = []
    external_requests = []

    try:
        wait_for_port(PORT)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 720})
            page = context.new_page()

            page.on("console", lambda msg: (print("CONSOLE:", msg.type, msg.text), console_errors.append(msg.text)) if msg.type == "error" else None)
            page.on("pageerror", lambda err: (print("PAGEERROR:", err), page_errors.append(str(err))))

            def on_request(req):
                url = req.url
                if not (url.startswith(f"http://127.0.0.1:{PORT}") or url.startswith(f"http://localhost:{PORT}") or url.startswith("data:")):
                    external_requests.append(url)

            page.on("request", on_request)

            page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
            page.wait_for_timeout(350)

            st0 = page.evaluate("window.__curlingDebug.getState()")
            assert st0["phase"] == "title", f"Expected title phase, got {st0['phase']}"

            # Select 2-end match on title screen via actual canvas click, then click Play Match!
            ends_btn = next(b for b in st0["buttons"] if b["id"] == "opt_ends_2")
            page.mouse.click(ends_btn["cx"], ends_btn["cy"])
            page.wait_for_timeout(120)

            start_btn = next(b for b in st0["buttons"] if b["id"] == "btn_start_match")
            page.mouse.click(start_btn["cx"], start_btn["cy"])
            page.wait_for_timeout(250)

            st1 = page.evaluate("window.__curlingDebug.getState()")
            assert st1["phase"] == "aiming", f"Expected aiming phase after start, got {st1['phase']}"
            assert st1["match"]["totalEnds"] == 2, f"Expected 2-end match, got {st1['match']['totalEnds']}"
            assert st1["match"]["currentTurn"] == "player", "Player should shoot first in End 1"

            # Test Help overlay (H) and close (H)
            page.keyboard.press("KeyH")
            page.wait_for_timeout(120)
            page.keyboard.press("KeyH")
            page.wait_for_timeout(120)

            # Aim with mouse, adjust curl with keyboard (KeyE), charge & deliver via mouse hold/release!
            page.mouse.move(920, 340)
            page.keyboard.down("KeyE")
            page.wait_for_timeout(180)
            page.keyboard.up("KeyE")

            page.mouse.down(button="left")
            page.wait_for_timeout(560)  # Charges smoothly into Draw/Tee range!
            st_charge = page.evaluate("window.__curlingDebug.getState()")
            assert st_charge["phase"] == "charging", f"Expected charging phase, got {st_charge['phase']}"
            page.mouse.up(button="left")

            page.wait_for_timeout(180)
            st_slide = page.evaluate("window.__curlingDebug.getState()")
            print("AFTER RELEASE:", st_slide["phase"], st_slide["stones"], st_slide["controls"])
            assert st_slide["phase"] == "sliding", f"Expected sliding phase after release, got {st_slide['phase']}"

            # Sweep with Space while stone slides down the ice!
            page.wait_for_timeout(450)
            page.keyboard.down("Space")
            page.wait_for_timeout(350)
            st_sweep = page.evaluate("window.__curlingDebug.getState()")
            print("DURING SWEEP:", st_sweep["phase"], st_sweep["isSweeping"], st_sweep["stones"])
            assert st_sweep["isSweeping"] is True or st_sweep["phase"] != "sliding", f"Expected sweeping active while Space held, got {st_sweep}"
            page.keyboard.up("Space")

            # Wait for player stone to settle and AI to take its turn (fast-forward with KeyF)
            deadline = time.time() + 14.0
            saw_ai_turn = False
            back_to_player = False
            while time.time() < deadline:
                cur = page.evaluate("window.__curlingDebug.getState()")
                if cur["match"]["currentTurn"] == "ai":
                    saw_ai_turn = True
                    page.keyboard.press("KeyF")
                elif saw_ai_turn and cur["phase"] == "aiming" and cur["match"]["currentTurn"] == "player":
                    back_to_player = True
                    break
                page.wait_for_timeout(180)

            assert saw_ai_turn, "AI should take a turn after player's stone settles"
            assert back_to_player, "Control should return to player after AI finishes its shot"

            st_after_pair = page.evaluate("window.__curlingDebug.getState()")
            assert st_after_pair["match"]["stonesRemaining"]["player"] == 7, "Player should have 7 stones remaining"
            assert st_after_pair["match"]["stonesRemaining"]["ai"] == 7, "AI should have 7 stones remaining"

            # Test Pause overlay (P) and resume (P)
            page.keyboard.press("KeyP")
            page.wait_for_timeout(120)
            page.keyboard.press("KeyP")
            page.wait_for_timeout(120)

            # Force End 1 scoring ceremony with player winning 2 points!
            page.evaluate("""() => {
                window.__curlingDebug.setStones([
                    { team: 'player', x: 1312, y: -4, angle: 0.4 },
                    { team: 'player', x: 1345, y: 18, angle: 1.1 },
                    { team: 'ai', x: 1255, y: 54, angle: 2.0 }
                ]);
                window.__curlingDebug.completeEndNow();
            }""")
            page.wait_for_timeout(200)

            st_end1 = page.evaluate("window.__curlingDebug.getState()")
            assert st_end1["phase"] == "end_scoring", f"Expected end_scoring, got {st_end1['phase']}"
            assert st_end1["match"]["scores"]["player"] == 2, f"Expected player score 2, got {st_end1['match']['scores']}"
            assert st_end1["match"]["hammer"] == "ai", "Hammer should stay/pass to non-scoring team (AI)"

            # Click Next End button on scoring card!
            next_btn = next(b for b in st_end1["buttons"] if b["id"] == "btn_next_end")
            page.mouse.click(next_btn["cx"], next_btn["cy"])
            page.wait_for_timeout(200)

            st_end2 = page.evaluate("window.__curlingDebug.getState()")
            assert st_end2["match"]["currentEnd"] == 2, f"Expected End 2, got {st_end2['match']['currentEnd']}"
            assert st_end2["phase"] == "aiming", f"Expected aiming at start of End 2, got {st_end2['phase']}"

            # Complete End 2 with player winning 3-1 -> Final Match Over screen!
            page.evaluate("""() => {
                window.__curlingDebug.setStones([
                    { team: 'ai', x: 1318, y: 6, angle: 1.4 }
                ]);
                window.__curlingDebug.completeEndNow();
            }""")
            page.wait_for_timeout(200)

            st_final = page.evaluate("window.__curlingDebug.getState()")
            assert st_final["phase"] == "match_over", f"Expected match_over, got {st_final['phase']}"
            assert st_final["match"]["winner"] == "player", f"Expected player winner (2-1), got {st_final['match']}"

            # Click Play Again and verify clean reset!
            restart_btn = next(b for b in st_final["buttons"] if b["id"] == "btn_restart_match")
            page.mouse.click(restart_btn["cx"], restart_btn["cy"])
            page.wait_for_timeout(200)

            st_restarted = page.evaluate("window.__curlingDebug.getState()")
            assert st_restarted["phase"] == "aiming", f"Expected aiming after restart, got {st_restarted['phase']}"
            assert st_restarted["match"]["scores"]["player"] == 0 and st_restarted["match"]["scores"]["ai"] == 0

            browser.close()

        assert len(console_errors) == 0, f"Console errors detected: {console_errors}"
        assert len(page_errors) == 0, f"Page errors detected: {page_errors}"
        assert len(external_requests) == 0, f"External network requests detected: {external_requests}"
        print("PLAYTEST PASSED: title -> match -> aim/curl/deliver -> sweep -> AI turn -> scoring -> end 2 -> final -> restart (0 console errors, 0 external requests)")
    finally:
        server.terminate()
        try:
            server.wait(timeout=3)
        except subprocess.TimeoutExpired:
            server.kill()


if __name__ == "__main__":
    run_playtest()
