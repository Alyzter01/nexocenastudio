import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:https';
import type {AddressInfo} from 'node:net';
import type {TLSSocket} from 'node:tls';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));

// A fresh, test-only certificate is generated with OpenSSL; no private key or
// CA is committed. The client runs separately so its trusted CA cannot leak
// into other tests. The loopback endpoint never contacts Runway or the network.
test('pinned HTTPS preserves DNS pin, SNI and certificate verification', {timeout: 60_000}, async () => {
 const dir = await mkdtemp(join(tmpdir(), 'nexocena-pinned-https-'));
 const keyPath = join(dir, 'test-only.key');
 const certPath = join(dir, 'test-only.pem');
 let server: ReturnType<typeof createServer> | undefined;
 try {
  await exec('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
   '-keyout', keyPath, '-out', certPath, '-subj', '/CN=pinned-only.invalid',
   '-addext', 'subjectAltName=DNS:pinned-only.invalid',
   '-addext', 'basicConstraints=critical,CA:TRUE',
   '-addext', 'keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign',
   '-addext', 'extendedKeyUsage=serverAuth'], {timeout: 10_000});

  const seen: Array<{host: string | undefined; sni: string | false | null; path: string | undefined}> = [];
  server = createServer({key: await readFile(keyPath), cert: await readFile(certPath)}, (req, res) => {
   seen.push({host: req.headers.host, sni: (req.socket as TLSSocket).servername, path: req.url});
   if (req.url === '/redirect') {
    res.writeHead(302, {location: 'https://outside.invalid/video.mp4'});
    res.end();
   } else {
    res.writeHead(200, {'content-type': 'video/mp4'});
    res.end('0000ftypisom');
   }
  });
  await new Promise<void>((resolve, reject) => {
   server!.once('error', reject);
   server!.listen(0, '127.0.0.1', resolve);
  });
  const port = (server.address() as AddressInfo).port;

  // Intercept ordinary DNS lookups in the child; this is not a network sandbox.
  // TLS remains enabled and checks the actual URL hostname.
  const client = `
   import assert from 'node:assert/strict';
   import dns from 'node:dns';
   import {syncBuiltinESMExports} from 'node:module';
   dns.lookup = () => { throw new Error('Unexpected DNS lookup'); };
   syncBuiltinESMExports();
   const {pinnedDownload} = await import('./apps/api/src/pinned-download.ts');
   const [mode, port] = process.argv.slice(1);
   const host = mode === 'wrong-host' ? 'wrong.invalid' : 'pinned-only.invalid';
   const path = mode === 'redirect' ? '/redirect' : '/video.mp4';
   const get = () => pinnedDownload(new URL('https://' + host + ':' + port + path),
    {address:'127.0.0.1',family:4}, AbortSignal.timeout(5000));
   if (mode === 'wrong-host') {
    await assert.rejects(get(), error => error.code === 'ERR_TLS_CERT_ALTNAME_INVALID');
   } else if (mode === 'untrusted') {
    await assert.rejects(get(), error => error.code === 'DEPTH_ZERO_SELF_SIGNED_CERT');
   } else {
    const response = await get();
    assert.equal(response.ok, mode !== 'redirect');
    if (mode !== 'redirect') {
     const chunks = [];
     for await (const chunk of response.body) chunks.push(Buffer.from(chunk));
     assert.equal(Buffer.concat(chunks).toString(), '0000ftypisom');
    }
   }
  `;
  for (const mode of ['success', 'wrong-host', 'untrusted', 'redirect']) {
   const env: NodeJS.ProcessEnv = {...process.env, NODE_TLS_REJECT_UNAUTHORIZED: '1'};
   if (mode === 'untrusted') delete env.NODE_EXTRA_CA_CERTS;
   else env.NODE_EXTRA_CA_CERTS = certPath;
   await exec(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', client, mode, String(port)], {env, cwd: root, timeout: 10_000});
  }
  assert.deepEqual(seen, [
   {host: `pinned-only.invalid:${port}`, sni: 'pinned-only.invalid', path: '/video.mp4'},
   {host: `pinned-only.invalid:${port}`, sni: 'pinned-only.invalid', path: '/redirect'},
  ]);
 } finally {
  try {
   if (server?.listening) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  } finally {
   await rm(dir, {recursive: true, force: true});
  }
 }
});
