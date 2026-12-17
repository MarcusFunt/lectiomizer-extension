"""Measure trusted click to an assignment tab in the synthetic app preview.

Start `npm run dev:app` first. Playwright and Chromium are optional test tools.
"""
import argparse
import asyncio
import json
from playwright.async_api import async_playwright


async def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser-path", default=None)
    parser.add_argument("--url", default="http://127.0.0.1:5199/#/")
    args = parser.parse_args()
    settings = {
        "school": {"id": "123", "name": "Demo Gymnasium"},
        "theme": "light", "accent": "blue", "sidebarCollapsed": False,
        "subjectColors": {}, "messageSignature": True, "tour": "done",
    }
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            executable_path=args.browser_path,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle", "--use-angle=swiftshader"],
        )
        results = []
        for warm in [False, True]:
            for _ in range(6):
                context = await browser.new_context(
                    viewport={"width": 1440, "height": 900}, timezone_id="Europe/Copenhagen"
                )
                await context.add_init_script(
                    "localStorage.setItem('lx:settings'," + json.dumps(json.dumps(settings)) + ")"
                )
                page = await context.new_page()
                await page.clock.set_fixed_time("2026-10-06T08:35:00Z")
                await page.goto(args.url, wait_until="networkidle")
                link = page.get_by_role("navigation", name="Hovedmenu").get_by_role("link", name="Opgaver", exact=True)
                if warm:
                    await link.hover()
                    await page.wait_for_timeout(350)
                await page.evaluate("""() => {
                  window.__motionBench = {};
                  document.addEventListener('click', event => {
                    if (!event.target.closest('a[href*="assignments"]')) return;
                    window.__motionBench.start = performance.now();
                    const observer = new MutationObserver(() => {
                      if (document.querySelector('main [role=tab]')) {
                        window.__motionBench.ready = performance.now();
                        observer.disconnect();
                      }
                    });
                    observer.observe(document.body, { childList: true, subtree: true });
                  }, { capture: true, once: true });
                }""")
                await link.click()
                await page.wait_for_function("window.__motionBench.ready !== undefined")
                elapsed = await page.evaluate("window.__motionBench.ready - window.__motionBench.start")
                results.append({"warm": warm, "ms": round(elapsed, 1)})
                await context.close()
        await browser.close()
        print(json.dumps(results, indent=2))


if __name__ == "__main__":
    asyncio.run(run())
