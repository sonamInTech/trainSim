// npm run dev-build    -> everything unlocked, separate save slot
// npm run public-build -> normal game
const fs = require('fs'), path = require('path');
const on = process.argv[2] === 'true', f = path.join(__dirname, '..', 'www', 'js', 'build.js');
fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/export const DEV = \w+;/, `export const DEV = ${on};`)); // the rest of the file stays
console.log('DEV =', on);
