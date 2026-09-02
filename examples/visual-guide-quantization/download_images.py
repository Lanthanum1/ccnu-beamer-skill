import asyncio
import hashlib
import mimetypes
from pathlib import Path

import httpx

BASE = Path('assets')
URLS = [u.strip() for u in Path('image_urls.txt').read_text().splitlines() if u.strip()]
HEADERS = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36'}

async def one(client, index, url):
    try:
        r = await client.get(url)
        if r.status_code != 200:
            return f'{index:02d} FAIL {r.status_code}'
        data = r.content
        ctype = r.headers.get('content-type', '').split(';')[0].strip()
        ext = mimetypes.guess_extension(ctype) or '.png'
        if ext == '.jpe':
            ext = '.jpg'
        digest = hashlib.sha256(data).hexdigest()[:12]
        path = BASE / f'image-{digest}{ext}'
        path.write_bytes(data)
        return f'{index:02d} OK {len(data):8d} {path.name}'
    except Exception as e:
        return f'{index:02d} ERR {type(e).__name__}: {e}'

async def main():
    BASE.mkdir(exist_ok=True)
    async with httpx.AsyncClient(headers=HEADERS, timeout=60, follow_redirects=True, verify=False) as c:
        sem = asyncio.Semaphore(4)
        async def bounded(i,u):
            async with sem:
                return await one(c,i,u)
        results = await asyncio.gather(*[bounded(i+1,u) for i,u in enumerate(URLS)])
    print('\n'.join(results))

asyncio.run(main())
