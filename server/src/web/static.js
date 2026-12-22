'use strict';
// 화면에 필요한 파일만 보낸다. 허용한 이름이 아니면 404. 서버 코드와 data의 설정, PIN은 여기로 나가지 않는다.
const fs = require('node:fs');
const path = require('node:path');

const TYPES = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/manifest+json; charset=utf-8',
  png: 'image/png',
  webp: 'image/webp',
  jpg: 'image/jpeg',
};
// 화면 주소: 어느 것으로 들어와도 index.html 을 보낸다
const PAGE = /^\/(|(blue|red)(\/(cards|deck|loading|draft|battle|status|result))?|admin(\/(menu|blue|red|cards|arena))?|devices|tv)$/;
const FILE = /^\/((style\.css|app\.js|net\.js|art\.js|ui\.js|manifest\.json)|(vendor|screens)\/[a-z0-9][a-z0-9.-]*\.js|[A-Za-z0-9-]+\.png)$/;
const PHOTO = /^\/photos\/([a-z0-9]+\.(webp|png|jpg))$/;

function createHandler({ publicDir, photoDir }) {
  return (req, res) => {
    const url = (req.url ?? '/').split('?')[0].replace(/(.)\/+$/, '$1');
    let file = null;
    if (PAGE.test(url)) file = path.join(publicDir, 'index.html');
    else if (FILE.test(url)) file = path.join(publicDir, url.slice(1));
    else if (PHOTO.test(url)) file = path.join(photoDir, PHOTO.exec(url)[1]);
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) return end(res, file ? 405 : 404);
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return end(res, 404);
      const tag = `"${st.size}-${Math.round(st.mtimeMs)}"`;
      const head = { 'Content-Type': TYPES[path.extname(file).slice(1)], 'Cache-Control': 'no-cache', ETag: tag, 'X-Content-Type-Options': 'nosniff' };
      if (req.headers['if-none-match'] === tag) return res.writeHead(304, head).end();
      res.writeHead(200, { ...head, 'Content-Length': st.size });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    });
  };
}

function end(res, code) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' }).end(code === 404 ? '없는 주소입니다' : '쓸 수 없는 요청입니다');
}

module.exports = { createHandler };
