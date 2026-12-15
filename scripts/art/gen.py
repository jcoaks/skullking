"""Generates Skull King art with the Gemini API, one request at a time.

Usage: python3 scripts/art/gen.py MODEL FILE [FILE ...] [--ref PATH] [--force]
  MODEL e.g. gemini-3.1-flash-image
  FILE  asset path from jobs.json (e.g. cartas/skullking.webp); existing ones are skipped
  --ref an already approved image sent as style reference
  --force generate again even if the raw image exists

The key comes from the GEMINI_API_KEY environment variable or, if unset, from the
GEMINI_API_KEY line of GEMINI_ENV_FILE (default: ../.env.local, next to the repo).
It only ever travels in the request header: never in the URL, a log or the manifest.
Every request (ok or not) is appended to assets-src/art/manifest.json.
Raw images go to assets-src/art/raw/ (not in git); run post.py to make the web versions.
"""

import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
RAW = os.path.join(REPO, 'assets-src/art/raw')
MANIFEST = os.path.join(REPO, 'assets-src/art/manifest.json')
ENV = os.environ.get('GEMINI_ENV_FILE', os.path.join(os.path.dirname(REPO), '.env.local'))


def key() -> str:
    if os.environ.get('GEMINI_API_KEY'):
        return os.environ['GEMINI_API_KEY']
    for line in open(ENV):
        if line.startswith('GEMINI_API_KEY='):
            return line.split('=', 1)[1].strip()
    raise SystemExit('GEMINI_API_KEY not found')


def raw_path(file: str, ext: str = 'png') -> str:
    return os.path.join(RAW, os.path.splitext(file)[0] + '.' + ext)


def existing_raw(file: str):
    for ext in ('png', 'jpg', 'webp'):
        p = raw_path(file, ext)
        if os.path.exists(p):
            return p
    return None


def log(entry: dict) -> None:
    data = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else []
    data.append(entry)
    os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)
    with open(MANIFEST, 'w') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')


def request(model: str, job: dict, ref: str | None, api_key: str):
    parts = []
    if ref:
        mime = 'image/png' if ref.endswith('.png') else 'image/jpeg'
        parts.append({'inline_data': {'mime_type': mime, 'data': base64.b64encode(open(ref, 'rb').read()).decode()}})
        parts.append({'text': 'Use the attached image only as a style reference (line work, palette, print texture). Draw a completely new subject.\n\n' + job['prompt']})
    else:
        parts.append({'text': job['prompt']})
    body = {
        'contents': [{'parts': parts}],
        'generationConfig': {'responseModalities': ['IMAGE'], 'imageConfig': {'aspectRatio': job['aspect']}},
    }
    req = urllib.request.Request(
        f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
        data=json.dumps(body).encode(),
        headers={'content-type': 'application/json', 'x-goog-api-key': api_key},
    )
    return json.load(urllib.request.urlopen(req, timeout=180))


def main() -> None:
    args = sys.argv[1:]
    force = '--force' in args
    args = [a for a in args if a != '--force']
    ref = None
    if '--ref' in args:
        i = args.index('--ref')
        ref = args[i + 1]
        del args[i : i + 2]
    model, files = args[0], args[1:]
    jobs = {j['file']: j for j in json.load(open(os.path.join(HERE, 'jobs.json')))}
    api_key = key()

    for file in files:
        job = jobs[file]
        if existing_raw(file) and not force:
            print('skip', file)
            continue
        entry = {
            'file': file, 'name': job['name'], 'use': job['use'], 'model': model, 'aspect': job['aspect'],
            'prompt': job['prompt'], 'ref': os.path.relpath(ref, REPO) if ref else None,
            'at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        }
        started = time.time()
        for attempt in range(4):
            try:
                data = request(model, job, ref, api_key)
                break
            except urllib.error.HTTPError as e:
                text = e.read().decode(errors='replace')[:300]
                if e.code in (429, 500, 503) and attempt < 3:
                    time.sleep(10 * (attempt + 1))
                    continue
                entry.update(status=f'http_{e.code}', error=text, seconds=round(time.time() - started, 1))
                log(entry)
                print('FAIL', file, e.code)
                data = None
                break
        if data is None:
            continue
        usage = data.get('usageMetadata', {})
        image = None
        for cand in data.get('candidates', []):
            for part in cand.get('content', {}).get('parts', []):
                inline = part.get('inlineData') or part.get('inline_data')
                if inline:
                    image = inline
        if not image:
            reason = [c.get('finishReason') for c in data.get('candidates', [])]
            entry.update(status='no_image', error=str(reason), seconds=round(time.time() - started, 1), usage=usage)
            log(entry)
            print('NOIMG', file, reason)
            continue
        ext = 'jpg' if 'jpeg' in image['mimeType'] else 'png'
        out = raw_path(file, ext)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, 'wb').write(base64.b64decode(image['data']))
        entry.update(status='ok', raw=os.path.relpath(out, REPO), seconds=round(time.time() - started, 1), usage=usage)
        log(entry)
        print('ok', file, entry['seconds'], 's')


if __name__ == '__main__':
    main()
