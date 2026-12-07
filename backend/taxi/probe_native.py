import asyncio, sys
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    async with websockets.connect(ws_url) as ws:
        v = await cdp_drive._eval(ws, """window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.CapacitorHttp
            ? Capacitor.Plugins.CapacitorHttp.get({url:'http://localhost:8000/health/',connectTimeout:8000,readTimeout:8000})
                .then(r=>'OK status='+r.status+' '+JSON.stringify(r.data).slice(0,60))
                .catch(e=>'ERR '+(e&&e.message||e))
            : 'NO CapacitorHttp plugin'""", True)
        print('native http:', v)
asyncio.run(go())
