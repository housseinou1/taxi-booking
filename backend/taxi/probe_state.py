import asyncio, sys
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    print('page:', url)
    async with websockets.connect(ws_url) as ws:
        v = await cdp_drive._eval(ws, "JSON.stringify({access: !!localStorage.getItem('access'), refresh: !!localStorage.getItem('refresh'), user: (localStorage.getItem('user')||'').slice(0,80), href: location.href})", True)
        print('state:', v)
asyncio.run(go())
