// Rebuilds out/report.html from the last run's saved results. Usage: npm run report
import { readFileSync, writeFileSync } from 'node:fs';
import { renderHtml } from './report.js';

const { results, videos, meta } = JSON.parse(readFileSync('out/results.json', 'utf8'));
if (!meta || Array.isArray(videos)) throw new Error('out/results.json is from an older version. Run `npm run triage` once, then `npm run report`.');
writeFileSync('out/report.html', renderHtml(results, videos, meta));
console.log('Rebuilt out/report.html');
