import asyncio, sys
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    print('page:', url)
    async with websockets.connect(ws_url) as ws:
        for u in ['http://10.0.2.2:8000/health/','http://localhost:8000/health/']:
            v = await cdp_drive._eval(ws, f"fetch('{u}',{{signal:AbortSignal.timeout(8000)}}).then(r=>r.text()).then(t=>'OK '+t.slice(0,60)).catch(e=>'FAIL '+e.message)", True)
            print(u, '->', v)
        v = await cdp_drive._eval(ws, "document.body.innerText.slice(0,300)", True)
        print('body:', str(v)[:300])
asyncio.run(go())
