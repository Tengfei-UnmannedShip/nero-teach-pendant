"""仅以标准库将本地资源内嵌到离线单文件中。 python build.py"""
from base64 import b64encode
from pathlib import Path
import re
root = Path(__file__).resolve().parent
src = root / 'src'
html = (src/'index.html').read_text(encoding='utf-8')
image = b64encode((root/'assets/nero.png').read_bytes()).decode('ascii')
html = html.replace('../assets/nero.png', 'data:image/png;base64,'+image)
def inline(m):
    name = m.group(1)
    body = (src/name).read_text(encoding='utf-8')
    tag = "style" if name.endswith('css') else 'script'
    if '</'+tag in body.lower():
        raise ValueError(name)
    return f'<{tag}>\n{body}\n</{tag}>'
html = re.sub(r'<(?:script src|link rel="stylesheet" href)="([a-z]+\.(?:js|css))">(?:</script>)?', inline, html)
out = root/'NERO_V1.0.html'
out.write_text(html,encoding='utf-8')
print(out, out.stat().st_size)
