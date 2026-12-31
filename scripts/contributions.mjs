// Draws the contribution graph for the profile README, in light and dark versions.
// Run daily by .github/workflows/contributions.yml. With no GITHUB_TOKEN set it reads the
// public contributions page instead, so it can also be run locally: node scripts/contributions.mjs
import fs from 'node:fs';

const USER = process.env.GH_USER || 'ShawkyXr';
const OUT = process.env.OUT_DIR || 'dist';
const FONT = `Inter, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif`;
const THEMES = {
  light: { bg: '#ffffff', border: '#d4dbe4', text: '#0f172a', muted: '#475569', ramp: ['#eef1f5', '#bfdbfe', '#60a5fa', '#2563eb', '#1e3a8a'] },
  dark:  { bg: '#07080a', border: '#22262e', text: '#f4f5f7', muted: '#949ba6', ramp: ['#161a20', '#1e3a8a', '#1d4ed8', '#3b82f6', '#93c5fd'] },
};

async function fromApi(token) {
  const query = 'query($u:String!){user(login:$u){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}';
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST', headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { u: USER } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API: ${JSON.stringify(json.errors || json)}`);
  const cal = json.data.user.contributionsCollection.contributionCalendar;
  return cal.weeks.map(w => w.contributionDays.map(d => ({ date: d.date, count: d.contributionCount })));
}

async function fromPage() {
  const html = await (await fetch(`https://github.com/users/${USER}/contributions`)).text();
  const tips = Object.fromEntries([...html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]*)</g)].map(m => [m[1], m[2]]));
  const days = [...html.matchAll(/data-date="([\d-]+)"[^>]*id="([^"]+)"/g)]
    .map(m => ({ date: m[1], count: +((tips[m[2]] || '').match(/^(\d+) contribution/)?.[1] || 0) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (days.length < 300) throw new Error(`Only found ${days.length} days on the contributions page`);
  const weeks = [];
  for (const d of days) { if (!weeks.length || new Date(d.date).getUTCDay() === 0) weeks.push([]); weeks.at(-1).push(d); }
  return weeks;
}

function draw(weeks, c) {
  const W = 1200, H = 372, gridX = 104, top = 176, step = Math.min(20, Math.floor((W - 36 - gridX) / weeks.length)), cell = step - 4;
  const counts = weeks.flat().map(d => d.count), total = counts.reduce((a, b) => a + b, 0);
  const nz = counts.filter(Boolean).sort((a, b) => a - b), q = p => nz[Math.floor(p * (nz.length - 1))] ?? 1;
  const level = n => (n === 0 ? 0 : n <= q(0.25) ? 1 : n <= q(0.5) ? 2 : n <= q(0.75) ? 3 : 4);
  const t = (s, x, y, size, fill, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${s}</text>`;
  let b = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="${c.bg}" stroke="${c.border}" stroke-width="2"/>`;
  b += t('GitHub contributions', 48, 66, 32, c.text, 'font-weight="600"');
  b += t(`${total.toLocaleString('en-US')} contributions in the last year`, 48, 104, 26, c.muted);
  ['Mon', 'Wed', 'Fri'].forEach((d, i) => { b += t(d, gridX - 16, top + (2 * i + 1) * step + cell - 2, 20, c.muted, 'text-anchor="end"'); });
  let lastMonth = '', lastX = -99;
  weeks.forEach((w, i) => {
    const x = gridX + i * step, m = w[0].date.slice(0, 7);
    if (m !== lastMonth && x - lastX >= 3 * step && i < weeks.length - 1) {
      b += t(new Date(w[0].date + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), x, top - 14, 20, c.muted);
      lastX = x;
    }
    lastMonth = m;
    for (const d of w) b += `<rect x="${x}" y="${top + new Date(d.date).getUTCDay() * step}" width="${cell}" height="${cell}" rx="3" fill="${c.ramp[level(d.count)]}"><title>${d.count} on ${d.date}</title></rect>`;
  });
  let lx = W - 48 - 5 * step - 56;
  b += t('Less', lx - 12, H - 34, 20, c.muted, 'text-anchor="end"');
  c.ramp.forEach((col, i) => { b += `<rect x="${lx + i * step}" y="${H - 34 - cell + 2}" width="${cell}" height="${cell}" rx="3" fill="${col}"/>`; });
  b += t('More', lx + 5 * step + 8, H - 34, 20, c.muted);
  const label = `GitHub contribution graph: ${total} contributions in the last year`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" role="img" aria-label="${label}"><title>${label}</title>${b}</svg>\n`;
}

const weeks = process.env.GITHUB_TOKEN ? await fromApi(process.env.GITHUB_TOKEN) : await fromPage();
fs.mkdirSync(OUT, { recursive: true });
for (const [mode, theme] of Object.entries(THEMES)) fs.writeFileSync(`${OUT}/contributions-${mode}.svg`, draw(weeks, theme));
console.log(`Wrote ${OUT}/contributions-{light,dark}.svg from ${weeks.length} weeks`);
