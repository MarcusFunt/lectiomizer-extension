"""Measure the isolated segmented control with Playwright and Chromium CDP.

Start the Vite config in this directory first. Install Playwright separately
with `python -m pip install playwright` and `python -m playwright install chromium`.
"""
import argparse
import asyncio
import json
from playwright.async_api import async_playwright


async def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser-path", default=None)
    parser.add_argument("--url", default="http://127.0.0.1:5197/")
    args = parser.parse_args()
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            executable_path=args.browser_path,
            args=["--no-sandbox", "--disable-dev-shm-usage"],
        )
        context = await browser.new_context(viewport={"width": 1000, "height": 700})
        page = await context.new_page()
        await page.goto(args.url, wait_until="networkidle")
        tabs = page.get_by_role("tab")
        await tabs.nth(2).wait_for()
        session = await context.new_cdp_session(page)
        await session.send("Performance.enable")

        async def metrics():
            result = await session.send("Performance.getMetrics")
            return {item["name"]: item["value"] for item in result["metrics"]}

        for index in [1, 2, 0]:
            await tabs.nth(index).click()
            await page.wait_for_timeout(400)
        trials = []
        for _ in range(5):
            before = await metrics()
            for index in [1, 2, 0, 1, 2, 0]:
                await tabs.nth(index).click()
                await page.wait_for_timeout(400)
            after = await metrics()
            trials.append({
                key: round(after[key] - before[key], 6)
                for key in ["LayoutCount", "RecalcStyleCount", "LayoutDuration",
                            "RecalcStyleDuration", "ScriptDuration"]
            })
        print(json.dumps(trials, indent=2))
        await browser.close()


if __name__ == "__main__":
    asyncio.run(run())
