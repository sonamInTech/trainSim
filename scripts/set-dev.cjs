// npm run dev-build    -> everything unlocked, separate save slot
// npm run public-build -> normal game
const fs = require('fs'), path = require('path');
const on = process.argv[2] === 'true', f = path.join(__dirname, '..', 'www', 'js', 'build.js');
fs.writeFileSync(f, `// Build flag: false = normal game (progress saved, unlocks earned). true = dev build (everything unlocked, separate save slot).\nexport const DEV = ${on};\n`);
console.log('DEV =', on);
