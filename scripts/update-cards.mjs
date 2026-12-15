import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CARDS = [
  { file: 'assets/card-nosplitnx.svg', repo: 'IamCarron/NoSplitNX', showRelease: true },
  { file: 'assets/card-casafinance.svg', repo: 'IamCarron/CasaFinance', showRelease: true },
  { file: 'assets/card-dvwa.svg', repo: 'IamCarron/DVWA-Script', showRelease: false },
  { file: 'assets/card-hackintosh.svg', repo: 'IamCarron/Lenovo-Ideapad-700-15isk-Hackintosh-Monterey', showRelease: false },
  { file: 'assets/card-printers.svg', repo: 'IamCarron/PrinterManagement', showRelease: false },
];

const BADGE_BLOCK_RE = /<!-- BADGES_START -->[\s\S]*?<!-- BADGES_END -->/;

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatStars(count) {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(count);
}

function buildBadgesBlock(stars, versionTag) {
  const starText = `★ ${formatStars(stars)}`;
  const starWidth = Math.max(46, Math.ceil(22 + starText.length * 7.6));
  const starX = 458 - starWidth;
  const starCenterX = Number((starX + starWidth / 2).toFixed(1));

  const lines = ['<!-- BADGES_START -->'];

  if (versionTag) {
    const cleanVer = escapeXml(versionTag);
    const verWidth = Math.max(48, Math.ceil(14 + versionTag.length * 6.5));
    const verX = starX - 6 - verWidth;
    const verCenterX = Number((verX + verWidth / 2).toFixed(1));
    lines.push(
      `  <rect x="${verX}" y="20" width="${verWidth}" height="22" rx="6" fill="#18181b" stroke="#27272a" stroke-width="1"/>`,
      `  <text x="${verCenterX}" y="34.5" text-anchor="middle" fill="#a1a1aa" font-size="10.5" font-weight="600" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace">${cleanVer}</text>`
    );
  }

  lines.push(
    `  <rect x="${starX}" y="20" width="${starWidth}" height="22" rx="6" fill="#18181b" stroke="#27272a" stroke-width="1"/>`,
    `  <text x="${starCenterX}" y="34.5" text-anchor="middle" fill="#fbbf24" font-size="11" font-weight="600" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">${starText}</text>`,
    '  <!-- BADGES_END -->'
  );

  return lines.join('\n');
}

async function fetchGitHubJson(url) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'IamCarron-Profile-Updater',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 404) {
    return { notFound: true, data: null };
  }
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}: ${await res.text()}`);
  }
  return { notFound: false, data: await res.json() };
}

async function main() {
  let updatedCount = 0;

  for (const card of CARDS) {
    const filePath = path.resolve(ROOT_DIR, card.file);
    const original = await fs.readFile(filePath, 'utf8');

    if (!BADGE_BLOCK_RE.test(original)) {
      throw new Error(`Missing BADGES_START/BADGES_END markers in ${card.file}`);
    }

    const repoResp = await fetchGitHubJson(`https://api.github.com/repos/${card.repo}`);
    if (repoResp.notFound || typeof repoResp.data?.stargazers_count !== 'number') {
      throw new Error(`Unable to read stargazers_count for ${card.repo}`);
    }

    const stars = Math.max(0, Math.floor(repoResp.data.stargazers_count));
    let versionTag = null;

    if (card.showRelease) {
      const relResp = await fetchGitHubJson(`https://api.github.com/repos/${card.repo}/releases/latest`);
      if (!relResp.notFound && typeof relResp.data?.tag_name === 'string' && relResp.data.tag_name.trim()) {
        versionTag = relResp.data.tag_name.trim().slice(0, 16);
      } else {
        // Fallback to first tag if no GitHub Release exists
        const tagResp = await fetchGitHubJson(`https://api.github.com/repos/${card.repo}/tags?per_page=1`);
        if (!tagResp.notFound && Array.isArray(tagResp.data) && typeof tagResp.data[0]?.name === 'string') {
          versionTag = tagResp.data[0].name.trim().slice(0, 16);
        }
      }
    }

    const nextBadges = buildBadgesBlock(stars, versionTag);
    const updated = original.replace(BADGE_BLOCK_RE, nextBadges);

    if (updated !== original) {
      await fs.writeFile(filePath, updated, 'utf8');
      updatedCount++;
      console.log(`Updated ${card.file}: stars=${stars}${versionTag ? `, version=${versionTag}` : ''}`);
    } else {
      console.log(`Unchanged ${card.file}: stars=${stars}${versionTag ? `, version=${versionTag}` : ''}`);
    }
  }

  console.log(`Done. ${updatedCount} file(s) modified.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
