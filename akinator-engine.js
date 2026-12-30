'use strict';
// Guesses a character from yes/no answers, using the facts in characters.txt.
// The browser sends the whole answer history each time, so nothing is stored here per player.
const fs = require('fs');
const path = require('path');

const FILE = process.env.CHARACTERS_FILE || path.join(__dirname, 'characters.txt');
const MAX_QUESTIONS = 25;
const MAX_GUESSES = 3;
const CONFIDENT = 0.85;

// How likely each answer is when the fact is true. Mistakes are forgiven, not fatal.
const LIKELY = { yes: 1, probably: 0.75, unknown: 0.5, probablynot: 0.25, no: 0.06 };
const OPPOSITE = { yes: 'no', probably: 'probablynot', unknown: 'unknown', probablynot: 'probably', no: 'yes' };
const key = s => s.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function load() {
  const questions = new Map(), characters = [], names = new Set();
  let section = '';
  for (const raw of fs.readFileSync(FILE, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[')) { section = line.toLowerCase(); continue; }
    const at = line.indexOf('=');
    if (at < 1) continue;
    const left = line.slice(0, at).trim(), right = line.slice(at + 1).trim();
    if (section === '[questions]' && right) questions.set(left.toLowerCase(), right);
    if (section === '[characters]' && key(left) && !names.has(key(left))) {
      names.add(key(left));
      const facts = new Map();
      for (const t of right.toLowerCase().split(/[\s,]+/).filter(Boolean)) {
        if (t.startsWith('?')) facts.set(t.slice(1), null); else facts.set(t, true);
      }
      characters.push({ name: left, facts });
    }
  }
  return { questions, characters };
}

// true, false, or null when the file says "not sure"
const fact = (c, tag) => (c.facts.has(tag) ? c.facts.get(tag) : false);

function cleanHistory(history, questions) {
  if (!Array.isArray(history)) return [];
  const seen = new Set();
  return history.slice(0, 100).filter(h => {
    if (!Array.isArray(h) || !questions.has(h[0]) || !Object.hasOwn(LIKELY, h[1]) || seen.has(h[0])) return false;
    seen.add(h[0]);
    return true;
  });
}

const entropy = p => (p <= 0 || p >= 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p));

// Weighs every character against the answers so far, most likely first.
function rank(characters, history) {
  const pool = characters.map(c => {
    let weight = 1;
    for (const [tag, answer] of history) {
      const f = fact(c, tag);
      weight *= f === null ? 0.5 : LIKELY[f ? answer : OPPOSITE[answer]];
    }
    return { c, weight };
  });
  const total = pool.reduce((sum, x) => sum + x.weight, 0);
  for (const x of pool) x.weight /= total || 1;
  return pool.sort((a, b) => b.weight - a.weight);
}

// Unasked questions, the ones that split the remaining candidates most evenly first.
function usefulQuestions(questions, pool, asked) {
  const options = [];
  for (const tag of questions.keys()) {
    if (asked.has(tag)) continue;
    let yes = 0, unsure = 0;
    for (const { c, weight } of pool) {
      const f = fact(c, tag);
      if (f === null) { yes += weight / 2; unsure += weight; } else if (f) yes += weight;
    }
    options.push({ tag, gain: entropy(yes) - unsure });
  }
  return options.sort((a, b) => b.gain - a.gain);
}

function next(body) {
  const { questions, characters } = load();
  const history = cleanHistory(body.history, questions);
  const rejected = new Set((Array.isArray(body.rejected) ? body.rejected : []).map(n => key(String(n))));
  if (rejected.size >= MAX_GUESSES) return { type: 'giveup' };

  const pool = rank(characters.filter(c => !rejected.has(key(c.name))), history);
  if (!pool.length) return { type: 'giveup' };
  const guess = { type: 'guess', name: pool[0].c.name };
  if (pool[0].weight >= CONFIDENT || history.length >= MAX_QUESTIONS) return guess;

  const options = usefulQuestions(questions, pool, new Set(history.map(h => h[0])));
  if (!options.length || options[0].gain < 0.03) return guess;
  // Vary between near-equal questions so games don't all feel the same.
  const good = options.filter(o => o.gain >= options[0].gain - 0.04);
  const { tag } = good[Math.floor(Math.random() * good.length)];
  return { type: 'question', tag, text: questions.get(tag), number: history.length + 1 };
}

// Questions to offer players in the party game. `asked` may include unanswered ones.
function suggest(history, asked, count) {
  const { questions, characters } = load();
  const pool = rank(characters, cleanHistory(history, questions));
  return usefulQuestions(questions, pool, new Set(asked)).slice(0, count)
    .map(({ tag }) => ({ tag, text: questions.get(tag) }));
}

function teach(body) {
  const { questions, characters } = load();
  const history = cleanHistory(body.history, questions);
  const name = String(body.name ?? '').replace(/[\p{C}=]/gu, ' ').replace(/\s+/g, ' ').replace(/^[\s#[]+/, '').trim().slice(0, 40);
  if (!key(name) || !history.length) return { type: 'error', text: 'Please enter a name.' };

  const known = characters.find(c => key(c.name) === key(name));
  if (known) {
    const differences = history.filter(([tag, answer]) => {
      const f = fact(known, tag);
      return f !== null && answer !== 'unknown' && f !== (answer === 'yes' || answer === 'probably');
    }).map(([tag]) => ({ text: questions.get(tag), expected: fact(known, tag) ? 'yes' : 'no' }));
    return { type: 'known', name: known.name, differences };
  }

  const answers = new Map(history);
  const facts = [];
  for (const tag of questions.keys()) {
    const a = answers.get(tag);
    if (a === 'yes' || a === 'probably') facts.push(tag);
    else if (!a || a === 'unknown') facts.push('?' + tag);
  }
  const text = fs.readFileSync(FILE, 'utf8');
  fs.appendFileSync(FILE, `${text.endsWith('\n') ? '' : '\r\n'}${name} = ${facts.join(' ')}\r\n`);
  return { type: 'learned', name };
}

module.exports = { next, suggest, teach, load, fact };
