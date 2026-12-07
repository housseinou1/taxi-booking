import asyncio, sys
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    async with websockets.connect(ws_url) as ws:
        v = await cdp_drive._eval(ws, """[...document.querySelectorAll('button,a,[role=button]')].map(b=>b.innerText.trim().slice(0,40)).filter(t=>t).join(' | ')""", True)
        print('buttons:', v)
asyncio.run(go())
