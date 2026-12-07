import asyncio, sys
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    async with websockets.connect(ws_url) as ws:
        v = await cdp_drive._eval(ws, """(() => {
            const proxy = Capacitor.Plugins.SecureStoragePlugin;
            let settled = false;
            const p = Promise.resolve(proxy).then(() => { settled = 'resolved'; }).catch(() => { settled = 'rejected'; });
            return Promise.race([p.then(()=>'inner-settled: '+settled), new Promise(r=>setTimeout(()=>r('TIMEOUT-await-hangs settled='+settled), 4000))]);
        })()""", True)
        print('thenable test:', v)
asyncio.run(go())
