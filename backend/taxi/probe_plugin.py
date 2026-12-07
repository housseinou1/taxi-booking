import asyncio, sys
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    async with websockets.connect(ws_url) as ws:
        v = await cdp_drive._eval(ws, "Object.keys(Capacitor.Plugins||{}).join(', ')", True)
        print('plugins:', v)
        v = await cdp_drive._eval(ws, """Capacitor.Plugins.SecureStoragePlugin
            ? Capacitor.Plugins.SecureStoragePlugin.get({key:'jwt_access'})
                .then(r=>'GET OK '+(r&&r.value||'').slice(0,30))
                .catch(e=>'GET ERR '+(e&&e.message||e))
            : 'SecureStoragePlugin NOT in Plugins'""", True)
        print('storage get:', v)
asyncio.run(go())
