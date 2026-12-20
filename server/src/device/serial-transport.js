'use strict';
const { SerialPort } = require('serialport');

const BAUD = 115200;

module.exports = {
  list: () => SerialPort.list(),
  open: (path) =>
    new Promise((resolve, reject) => {
      const port = new SerialPort({ path, baudRate: BAUD, autoOpen: false });
      port.open((err) => (err ? reject(err) : resolve(port)));
    }),
};
