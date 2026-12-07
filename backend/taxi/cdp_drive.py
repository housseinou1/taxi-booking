"""CDP driver for the driver WebView — fire-and-forget evals + polling."""
import asyncio
import base64
import json
import urllib.request

import websockets

import sys
sys.stdout.reconfigure(errors="replace")

DEBUG = "http://localhost:9222"


def targets():
    with urllib.request.urlopen(DEBUG + "/json", timeout=10) as r:
        return json.loads(r.read())


def page_ws(substr=""):
    for t in targets():
        if t.get("type") == "page" and (not substr or substr in t.get("url", "")):
            return t["webSocketDebuggerUrl"], t["url"]
    return None, None


async def _eval(ws, expr, await_promise=False, _id=[0]):
    _id[0] += 1
    mid = _id[0]
    await ws.send(json.dumps({
        "id": mid,
        "method": "Runtime.evaluate",
        "params": {"expression": expr, "awaitPromise": await_promise,
                   "returnByValue": True},
    }))
    if not await_promise:
        return None
    try:
        async with asyncio.timeout(15):
            async for raw in ws:
                msg = json.loads(raw)
                if msg.get("id") == mid:
                    return msg.get("result", {}).get("result", {}).get("value")
    except (asyncio.TimeoutError, TimeoutError):
        return None


async def main():
    ws_url, url = page_ws()
    if not ws_url:
        print("no page target"); return
    print("attached:", url)
    async with websockets.connect(ws_url, max_size=8 << 20) as ws:
        mode = sys.argv[1] if len(sys.argv) > 1 else "probe"

        if mode == "probe":
            print("url:", await _eval(ws, "location.href", True))
            print("body:", str(await _eval(
                ws, "document.body.innerText.slice(0,400)", True))[:400])
            return

        if mode == "login":
            expr = """(() => {
                const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(
                    HTMLInputElement.prototype,'value').set;s.call(el,v);
                    el.dispatchEvent(new Event('input',{bubbles:true}));};
                const ins=[...document.querySelectorAll('input')];
                const em=ins.find(i=>/email/i.test(i.type+i.name+i.id+i.placeholder));
                const pw=ins.find(i=>i.type==='password');
                if(em)set(em,'driver001@pilot.yala.test');
                if(pw)set(pw,'TestDriver2026!');
                return {em:!!em,pw:!!pw};
            })()"""
            print("fill:", await _eval(ws, expr, True))
            await asyncio.sleep(0.5)
            print("click:", await _eval(ws, """(() => {
                const b=[...document.querySelectorAll('button')].find(
                    x=>/connexion|se connecter|sign in|log in/i.test(x.innerText));
                if(b){b.click();return 'clicked '+b.innerText.trim().slice(0,30)}
                return 'no button';
            })()""", True))
            return

        if mode == "click":
            text = sys.argv[2]
            print(await _eval(ws, """(() => {
                const t=%s.toLowerCase();
                const els=[...document.querySelectorAll('button,a,[role=button]')];
                const b=els.find(x=>x.innerText&&x.innerText.toLowerCase().includes(t));
                if(b){b.click();return 'clicked: '+b.innerText.trim().slice(0,50)}
                return 'not found: '+t;
            })()""" % json.dumps(text), True))
            return

        if mode == "pin":
            pin = sys.argv[2]
            expr = """(() => {
                const set=(el,v)=>{const s=Object.getOwnPropertyDescriptor(
                    HTMLInputElement.prototype,'value').set;s.call(el,v);
                    el.dispatchEvent(new Event('input',{bubbles:true}));
                    el.dispatchEvent(new Event('change',{bubbles:true}));};
                const ins=[...document.querySelectorAll('input')].filter(
                    i=>/text|number|tel|password/i.test(i.type));
                const pin=%s;
                if(ins.length===1){set(ins[0],pin);return 'single input filled';}
                ins.forEach((el,i)=>{if(i<pin.length)set(el,pin[i]);});
                return 'filled '+ins.length+' inputs';
            })()""" % json.dumps(pin)
            print(await _eval(ws, expr, True))
            return

        if mode == "wait-text":
            text, timeout = sys.argv[2], float(sys.argv[3] if len(sys.argv) > 3 else 60)
            deadline = asyncio.get_event_loop().time() + timeout
            while asyncio.get_event_loop().time() < deadline:
                v = await _eval(ws, """(() => {
                    const t=%s.toLowerCase();
                    const b=document.body.innerText.toLowerCase();
                    return b.includes(t) ? document.body.innerText.slice(0,600) : null;
                })()""" % json.dumps(text), True)
                if v:
                    print("FOUND:", v[:300]); return
                await asyncio.sleep(2)
            print("TIMEOUT waiting for", text)
            return

        print("unknown mode")


if __name__ == "__main__":
    import sys
    asyncio.run(main())
