// Rebuilds out/report.html from the last run's saved results. Usage: npm run report
import { readFileSync, writeFileSync } from 'node:fs';
import { renderHtml } from './report.js';

const { results, videos } = JSON.parse(readFileSync('out/results.json', 'utf8'));
writeFileSync('out/report.html', renderHtml(results, new Set(videos)));
console.log('Rebuilt out/report.html');
