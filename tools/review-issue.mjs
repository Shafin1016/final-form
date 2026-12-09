#!/usr/bin/env node
// The weekly pool review as a GitHub issue (run by the nightly job; needs the gh CLI and GH_TOKEN with issues: write).
//   node tools/review-issue.mjs --apply   closed review issues -> pools: ticked answers dropped, the rest marked reviewed
//   node tools/review-issue.mjs --mark    after publishing: label those issues applied, so they are not applied again
//   node tools/review-issue.mjs --open    a new review issue when none is open and the last is a week old
// Only an issue labelled pool-review, closed as completed by the repository owner, is applied (until it is
// labelled applied, after the night's changes are published). Closing it as "not planned" discards it. Reviewed answers move into the lists on the same night
// (tools/answer-sheet.mjs --promote).
import { execFileSync } from 'node:child_process';
import { apply, checklist } from './pool-review.mjs';

const LABEL = 'pool-review', DONE = 'applied', WEEK = 7 * 864e5;
const repo = process.env.GITHUB_REPOSITORY, owner = process.env.GITHUB_REPOSITORY_OWNER || (repo || '').split('/')[0];
const gh = (...a) => execFileSync('gh', [...a, ...(repo ? ['--repo', repo] : [])], { encoding: 'utf8' });
const ghApi = p => JSON.parse(execFileSync('gh', ['api', p], { encoding: 'utf8' }));
const list = state => { try { return JSON.parse(gh('issue', 'list', '--label', LABEL, '--state', state, '--limit', '30', '--json', 'number,title,body,labels,createdAt')); } catch { return []; } };   // no label yet: no issues

// applying is repeatable (dropped stay dropped, reviewed stay reviewed); --mark labels them once the night has published
export function applyClosed(mark = false) {
  const out = [];
  for (const i of list('closed')) {
    if (i.labels.some(l => l.name === DONE)) continue;
    const full = repo ? ghApi(`repos/${repo}/issues/${i.number}`) : null;
    if (!full || full.state_reason !== 'completed' || full.closed_by?.login !== owner) { out.push(`#${i.number}: skipped (not closed as completed by ${owner})`); if (mark) gh('issue', 'edit', String(i.number), '--add-label', DONE); continue; }
    if (mark) { gh('issue', 'edit', String(i.number), '--add-label', DONE); out.push(`#${i.number}: marked applied`); }
    else out.push(`#${i.number}: ` + apply(i.body).join('; '));
  }
  return out;
}

export function openWeekly(now = Date.now()) {
  if (list('open').length) return 'a review issue is already open';
  const last = list('all').map(i => Date.parse(i.createdAt)).sort((a, b) => b - a)[0];
  if (last && now - last < WEEK) return 'last review issue is under a week old';
  const body = checklist(300, 25); if (!body) return 'nothing to review';
  try { gh('label', 'create', LABEL, '--color', '5319e7', '--description', 'weekly answer-pool review'); } catch {}
  try { gh('label', 'create', DONE, '--color', 'cccccc', '--description', 'review applied by the nightly job'); } catch {}
  return gh('issue', 'create', '--title', `Answer review, week of ${new Date(now).toISOString().slice(0, 10)}`, '--label', LABEL, '--body', body).trim();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--apply')) console.log(applyClosed().join('\n') || 'no closed review issues to apply');
  else if (process.argv.includes('--mark')) console.log(applyClosed(true).join('\n') || 'nothing to mark');
  else if (process.argv.includes('--open')) console.log(openWeekly());
  else { console.error('usage: --apply | --mark | --open'); process.exit(2); }
}
