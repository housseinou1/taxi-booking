import asyncio, sys, json
sys.path.insert(0, r'C:\Users\Housseinou\Projects\Django\taxi-booking\backend\taxi')
import websockets, cdp_drive
async def go():
    ws_url, url = cdp_drive.page_ws()
    print('page:', url)
    async with websockets.connect(ws_url, max_size=8<<20) as ws:
        mid = [0]
        async def send(method, params=None):
            mid[0]+=1
            await ws.send(json.dumps({"id":mid[0],"method":method,"params":params or {}}))
            return mid[0]
        await send("Network.enable")
        await send("Runtime.evaluate", {"expression":"location.reload()","returnByValue":True})
        try:
            async with asyncio.timeout(40):
                async for raw in ws:
                    m = json.loads(raw)
                    meth = m.get("method","")
                    if meth=="Network.requestWillBeSent":
                        r=m["params"]["request"]; print("REQ", r["method"], r["url"][:90])
                    elif meth=="Network.responseReceived":
                        r=m["params"]["response"]; print("RES", r["status"], r["url"][:90])
                    elif meth=="Network.loadingFailed":
                        p=m["params"]; print("FAIL", p.get("errorText",""), p.get("requestId"))
        except (asyncio.TimeoutError, TimeoutError):
            pass
asyncio.run(go())
