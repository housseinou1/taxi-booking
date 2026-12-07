import asyncio, sys
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    async with websockets.connect(ws_url) as ws:
        v = await cdp_drive._eval(ws, """(() => {
            const t = localStorage.getItem('access');
            return Capacitor.Plugins.CapacitorHttp.get({url:'http://localhost:8000/auth/me/',headers:{Authorization:'Bearer '+t},connectTimeout:10000,readTimeout:10000})
                .then(r=>'OK status='+r.status+' body='+JSON.stringify(r.data).slice(0,80))
                .catch(e=>'ERR '+(e&&e.message||JSON.stringify(e)));
        })()""", True)
        print('auth/me:', v)
asyncio.run(go())
