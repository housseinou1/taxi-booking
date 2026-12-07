import asyncio, sys
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    async with websockets.connect(ws_url) as ws:
        v = await cdp_drive._eval(ws, "document.body.innerText", True)
        print(v)
asyncio.run(go())
