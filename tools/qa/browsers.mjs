import { loadPlaywright } from './pw.mjs';
const pw = await loadPlaywright();
for (const name of ['chromium', 'firefox', 'webkit']) {
  try { const b = await pw[name].launch(); console.log(name, 'OK', b.version()); await b.close(); }
  catch (e) { console.log(name, 'UNAVAILABLE', String(e.message).split('\n')[0]); }
}
