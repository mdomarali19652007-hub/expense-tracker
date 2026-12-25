// Serves the Tally download page and Tally.apk to phones on the same network.
// Needs only Node, so this folder can be copied to any PC and started with start-server.bat.
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { toQR } = require('./qr.js');

const port = Number(process.env.PORT || 8080);
const apk = path.join(__dirname, 'Tally.apk');

// Only these files can be fetched. Everything else in the folder stays private.
const files = {
  '/fonts/display.ttf': 'font/ttf',
  '/fonts/body.ttf': 'font/ttf',
  '/fonts/bold.ttf': 'font/ttf',
};

/** This PC's addresses that a phone could reach, best guess first. Read each time, since they change. */
function addresses() {
  const virtual = /vEthernet|WSL|Hyper-V|Default Switch|VirtualBox|VMware|Docker|Loopback|Bluetooth|TAP|Tailscale|ZeroTier/i;
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  return Object.entries(os.networkInterfaces())
    .filter(([name]) => !virtual.test(name))
    .flatMap(([, list]) => list)
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => a.address)
    .sort((a, b) => rank(a) - rank(b));
}

/** The address to put in the QR code: the one this visitor used, if a phone could use it too. */
function pageUrl(host = '') {
  const used = host.replace(/:\d+$/, '');
  const known = addresses();
  const ip = known.includes(used) ? used : known[0];
  return ip ? `http://${ip}:${port}` : null;
}

function qrSvg(text) {
  const cells = toQR(text);
  const size = Math.sqrt(cells.length);
  let d = '';
  cells.forEach((on, i) => {
    if (on) d += `M${i % size} ${Math.floor(i / size)}h1v1h-1z`;
  });
  return `<svg viewBox="-4 -4 ${size + 8} ${size + 8}" role="img" aria-label="QR code that opens this page on a phone" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
}

function page(req) {
  const url = pageUrl(req.headers.host);
  const file = fs.existsSync(apk) ? fs.statSync(apk) : null;
  const values = {
    state: file ? 'ready' : 'missing',
    qr: url ? qrSvg(url) : '',
    network: url ? 'online' : 'offline',
    url: url ? url.replace('http://', '') : '',
    size: file ? `${Math.round(file.size / 1e6)} MB` : '',
    date: file ? file.mtime.toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true }) : '',
  };
  return fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '');
}

/** Sends a file. Supports "Range", which lets a phone resume a download that was cut off. */
function send(req, res, file, headers) {
  const { size } = fs.statSync(file);
  // If the file changed since the download began, start over instead of mixing two builds.
  const changed = req.headers['if-range'] && ![headers.ETag, headers['Last-Modified']].includes(req.headers['if-range']);
  const range = changed ? null : /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0;
  let end = size - 1;
  let status = 200;
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(size - Number(range[2]), 0);
    if (range[1] && range[2]) end = Math.min(Number(range[2]), end);
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  res.writeHead(status, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(file, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

const server = http.createServer((req, res) => {
  // Not new URL(), which throws on odd addresses such as "//".
  const pathname = req.url.split('?')[0];
  const text = (status, body) => res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(body);
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return text(405, 'Not allowed');
    if (pathname === '/') {
      const html = page(req);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : html);
    }
    if (pathname === '/Tally.apk' && fs.existsSync(apk)) {
      if (req.method === 'GET' && !req.headers.range) console.log(`Download started by ${req.socket.remoteAddress.replace('::ffff:', '')}`);
      const { mtime, size } = fs.statSync(apk);
      return send(req, res, apk, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="Tally.apk"',
        'Cache-Control': 'no-cache',
        ETag: `"${mtime.getTime()}-${size}"`,
        'Last-Modified': mtime.toUTCString(),
      });
    }
    if (files[pathname]) {
      return send(req, res, path.join(__dirname, pathname), { 'Content-Type': files[pathname], 'Cache-Control': 'max-age=86400' });
    }
    return text(404, 'Not found');
  } catch (error) {
    console.error(error.message);
    if (res.headersSent) res.destroy();
    else text(500, 'Something went wrong on the PC that shares this page.');
  }
});

server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? `Port ${port} is already in use. The page may be running in another window. If not, pick another port: set PORT=8081`
      : error.message,
  );
  process.exit(1);
});

server.listen(port, '0.0.0.0', () => {
  const list = addresses();
  console.log('\n  Tally download page is running.\n');
  console.log(`  On this PC:   http://localhost:${port}`);
  if (list.length) list.forEach((ip, i) => console.log(`  ${i ? 'or           ' : 'On phones:   '} http://${ip}:${port}`));
  else console.log('  This PC is not on a network yet, so phones cannot reach it.');
  if (!fs.existsSync(apk)) console.log('\n  Tally.apk is missing. Put it in this folder:\n  ' + __dirname);
  console.log('\n  Phones must be on the same Wi-Fi or network. Press Ctrl+C to stop.\n');
});
