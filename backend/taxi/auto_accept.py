import sys, json, asyncio
sys.path.insert(0, '.')
sys.stdout.reconfigure(errors='replace')
import websockets, cdp_drive

EXPR = """(() => {
  const els=[...document.querySelectorAll('button,a,[role=button]')];
  const b=els.find(x=>x.innerText&&/accepter|accept/i.test(x.innerText));
  if(b){b.click();return 'CLICKED '+b.innerText.trim().slice(0,40)}
  return null;
})()"""

async def go():
    ws_url, url = cdp_drive.page_ws()
    print('attached', url)
    async with websockets.connect(ws_url) as ws:
        for i in range(160):
            v = await cdp_drive._eval(ws, EXPR, True)
            if v:
                print(f'[{i*0.5:.0f}s]', v)
                if 'CLICKED' in v:
                    break
            await asyncio.sleep(0.5)

asyncio.run(go())
