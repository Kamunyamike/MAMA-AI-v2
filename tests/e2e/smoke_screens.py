# E2E smoke test: python tests/e2e/smoke_screens.py home,chw,FLOW  (needs playwright + chrome). Writes /tmp/s_*.png and prints JS errors.
import asyncio, sys
from playwright.async_api import async_playwright
pages = sys.argv[1].split(",")
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": 1360, "height": 900})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
        await pg.goto("file://" + __import__("os").path.abspath("frontend/dist/index.html") + "#home")
        await pg.wait_for_timeout(800)
        for name in pages:
            if name == "FLOW":
                # full simulation flow: scanner -> guided sweep -> upload -> results
                await pg.goto("file://" + __import__("os").path.abspath("frontend/dist/index.html") + "#scanner"); await pg.wait_for_timeout(1200)
                await pg.click("#sweep"); await pg.wait_for_timeout(4500)
                await pg.screenshot(path="/tmp/s_scanner.png", full_page=True)
                await pg.click("#toUpload"); await pg.wait_for_timeout(600)
                await pg.click("#go"); await pg.wait_for_timeout(4500)
                await pg.screenshot(path="/tmp/s_upload.png", full_page=True)
                await pg.goto("file://" + __import__("os").path.abspath("frontend/dist/index.html") + "#results"); await pg.wait_for_timeout(1000)
                await pg.screenshot(path="/tmp/s_results.png", full_page=True)
                continue
            await pg.evaluate(f"location.hash='{name}'"); await pg.wait_for_timeout(1200)
            await pg.screenshot(path=f"/tmp/s_{name}.png", full_page=True)
        print("ERRORS:", errs[:10])
        await b.close()
asyncio.run(main())
