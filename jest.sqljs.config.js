// `npm run test:sqljs`: the same tests, with every database on sql.js, the engine the web app uses (db/sqljs.ts).
const base = require('./package.json').jest;

module.exports = { ...base, setupFilesAfterEnv: ['<rootDir>/db/__tests__/sqljsSetup.ts'] };
