import re, json, urllib.request, datetime
from urllib.parse import quote

ROOT = 'C:/Users/sbsbusan/Desktop/istek/'
BASE = 'https://gyubinpark1029-afk.github.io/istek/'

cfg = open(ROOT + 'js/supabase-config.js', encoding='utf-8').read()
url = re.search(r"https://[a-z0-9]+\.supabase\.co", cfg).group(0)
key = re.search(r"['\"](eyJ[^'\"]+|sb_publishable_[^'\"]+)['\"]", cfg).group(1)
req = urllib.request.Request(url + '/rest/v1/products?select=id,brand&is_active=eq.true&order=sort_order',
                             headers={'apikey': key, 'Authorization': 'Bearer ' + key})
rows = json.load(urllib.request.urlopen(req))
today = datetime.date.today().isoformat()

urls = [('', '1.0'), ('products.html', '0.9'), ('downloads.html', '0.7'), ('about.html', '0.6'),
        ('inquiry.html', '0.6'), ('terms.html', '0.2'), ('privacy.html', '0.2')]
for b in sorted({r['brand'] for r in rows}):
    urls.append(('products.html?brand=' + quote(b), '0.8'))
for r in rows:
    urls.append(('product.html?id=' + quote(r['id']), '0.7'))

out = ['<?xml version="1.0" encoding="UTF-8"?>',
       '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for path, pr in urls:
    loc = (BASE + path).replace('&', '&amp;')
    out.append('  <url><loc>%s</loc><lastmod>%s</lastmod><priority>%s</priority></url>' % (loc, today, pr))
out.append('</urlset>')
open(ROOT + 'sitemap.xml', 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
print(len(rows), 'products,', len(urls), 'urls')
