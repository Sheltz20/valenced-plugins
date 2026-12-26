"""Builds every plugin, adds new versions to pool/ and rewrites index.json.

Raise "version" in a plugin's manifest.json first: a version already in pool/ is never replaced.
Needs Python 3, Node and `npm install typescript@6`.
"""
import hashlib, json, os, subprocess, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = 'https://raw.githubusercontent.com/Sheltz20/valenced-plugins/main/pool/'
os.chdir(ROOT)


def numbers(version):
    return [int(n) for n in version.split('-')[0].split('.')]


folders = []
for name in sorted(os.listdir('plugins')):
    subprocess.run(['node', 'tools/build.cjs', name], check=True)
    folders.append('dist/' + name)
subprocess.run([sys.executable, 'tools/patch-translate-plus.py'], check=True)
folders.append('translate-plus/build')

for folder in folders:
    manifest = json.load(open(folder + '/manifest.json', encoding='utf8'))
    path = f"pool/{manifest['id']}@{manifest['version']}.zip"
    if os.path.exists(path):
        continue
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        for file in sorted(os.listdir(folder)):
            z.write(f'{folder}/{file}', file)
    print('Added', path)

plugins = {}
newest = {}
for file in sorted(os.listdir('pool')):
    data = open('pool/' + file, 'rb').read()
    manifest = json.loads(zipfile.ZipFile('pool/' + file).read('manifest.json'))
    id, version = manifest['id'], manifest['version']
    assert file == f'{id}@{version}.zip', file
    entry = plugins.setdefault(id, {'versions': {}})
    entry['versions'][version] = {
        'url': BASE + file,
        'sha256': hashlib.sha256(data).hexdigest(),
        'size': len(data),
        'dependencies': manifest['dependencies'],
    }
    if id not in newest or numbers(version) > numbers(newest[id]):
        newest[id] = version
        info = {k: manifest[k] for k in ('name', 'description', 'author', 'icon') if k in manifest}
        plugins[id] = {**info, 'channels': {'latest': version}, 'versions': entry['versions']}

index = {
    'format': 1,
    'name': "Ben's plugins",
    'description': 'Spawn bookings, quick replies and ticket tools for Discord.',
    'plugins': plugins,
}
json.dump(index, open('index.json', 'w', encoding='utf8'), indent=2, ensure_ascii=False)
print('index.json:', ', '.join(f'{id} {v}' for id, v in newest.items()))
