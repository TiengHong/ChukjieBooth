//콤퓨터 로컬 서-버
//베리베리에서하기 sudo PORT=80 node server.js -> http://192.168.50.1
const http = require('http'), fs = require('fs'), path = require('path');
const port = process.env.PORT || 3000;
http.createServer((req, res) => {
  // 이미지: 이 폴더의 png만
  const img = /^\/([\w-]+\.png)$/.exec(req.url.split('?')[0]);
  if (img) return fs.readFile(path.join(__dirname, img[1]), (err, png) => {
    res.writeHead(err ? 404 : 200, err ? {} : { 'Content-Type': 'image/png' });
    res.end(png);
  });
  fs.readFile(path.join(__dirname, 'index.html'), (err, html) => {
    res.writeHead(err ? 500 : 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(err ? 'Cannot read index.html' : html);
  });
}).listen(port, () => console.log('http://localhost:' + port));
