import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (root, path) => readFileSync(resolve(root, path), 'utf8');
const readJson = (root, path) => JSON.parse(read(root, path).replace(/^\uFEFF/, ''));
const mustExist = (root, path) => assert.ok(existsSync(resolve(root, path)), 'Missing ' + root + '/' + path);
const requiredNetwork = new Set([
  'https://www.lectio.dk/*', 'https://lectio.dk/*',
  'https://www.googleapis.com/*', 'https://oauth2.googleapis.com/*',
]);
const isHost = (s) => /:\/\/|<all_urls>/.test(s);
const allowedBroad = (s) => /^(?:\*|https?|file):\/\/\*(?:\/|$)|^<all_urls>$/.test(s);
const isLoopback = (s) => /^http:\/\/(?:localhost|127\.0\.0\.1)\/\*$/.test(s);
const geckoId = 'lectiomizer-personal@marcusfunt.local';

for (const [root, mv] of [['.output/chrome-mv3', 3], ['.output/firefox-mv2', 2]]) {
  const m = readJson(root, 'manifest.json');
  assert.equal(m.manifest_version, mv);
  assert.equal(m.name, 'Lectiomizer Personal');
  assert.equal(m.incognito, mv === 3 ? 'split' : 'not_allowed');
  const required = [...(m.host_permissions ?? []), ...(m.permissions ?? []).filter(isHost)];
  const optional = [...(m.optional_host_permissions ?? []), ...(m.optional_permissions ?? []).filter(isHost)];
  assert.deepEqual(new Set(required), requiredNetwork, root + ': mandatory host policy changed');
  assert(![...required, ...optional].some(allowedBroad), root + ': broad network permission exposed');
  assert(optional.every(s => s.startsWith('https://') || isLoopback(s)), root + ': non-HTTPS permission outside loopback');
  assert(!m.update_url, root + ': inherited update channel');
  assert(!m.externally_connectable, root + ': unexpected external extension messages');
  const resources = (m.web_accessible_resources ?? []).flatMap(r => typeof r === 'string' ? [r] : r.resources);
  assert.deepEqual(resources, ['app.html'], root + ': more than the intended entry point exposed to websites');
  if (mv === 2) {
    assert.equal(m.browser_specific_settings?.gecko?.id, geckoId);
    assert(!m.browser_specific_settings?.gecko?.update_url, 'Inherited Firefox update channel');
  }
  mustExist(root, 'guest.html');
  assert.match(read(root, 'LECTIOMIZER-LICENSE.txt'), /MODIFIED, UNOFFICIAL FORK/);
  console.log(root + ': personal identity, guest boundary, host policy, update isolation and notice verified');
}

mustExist('dist-mobile', 'index.html');
assert.match(read('dist-mobile', 'LECTIOMIZER-LICENSE.txt'), /Sustainable Use License/);

const manifest = read('android/app/src/main', 'AndroidManifest.xml');
assert.match(manifest, /android:allowBackup="false"/);
assert.match(manifest, /android:usesCleartextTraffic="false"/);
assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
assert.match(manifest, /android:fullBackupContent="@xml\/backup_rules"/);
assert.match(read('android/app', 'build.gradle'), /applicationId "dk\.lectiomizer\.personal"/);
console.log('Mobile: packaged license, Android identity, backup and cleartext defaults verified (not a device test)');
