import asyncio, sys
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    print('page:', url)
    async with websockets.connect(ws_url) as ws:
        v = await cdp_drive._eval(ws, "fetch('http://localhost:8000/health/').then(r=>r.text()).then(t=>'OK '+t.slice(0,50)).catch(e=>'FAIL '+e.message)", True)
        print('localhost ->', v)
        v = await cdp_drive._eval(ws, "document.body.innerText.slice(0,200)", True)
        print('body:', str(v)[:200])
asyncio.run(go())
