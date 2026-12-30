'use strict';
(() => {
  // One entry per answered step, so Back can return to the exact same screen.
  let steps = [], screen = null, busy = false;
  const ANSWERS = [['yes', 'Yes'], ['no', 'No'], ['unknown', "Don't know"], ['probably', 'Probably'], ['probablynot', 'Probably not']];
  const history = () => steps.filter(s => s.answer).map(s => [s.screen.tag, s.answer]);
  const rejected = () => steps.filter(s => s.rejected).map(s => s.screen.name);

  async function post(url, data) {
    if (busy) return null;
    busy = true;
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const out = await res.json();
      status(out.type === 'error' ? out.text : '');
      return out.type === 'error' ? null : out;
    } catch {
      status("Can't reach the game. Check that it is still running, then try again.");
      return null;
    } finally { busy = false; }
  }

  async function advance(step) {
    if (busy) return;
    if (step) steps.push(step);
    const out = await post('/akinator/next', { history: history(), rejected: rejected() });
    if (out) { screen = out; show(); } else if (step) steps.pop();
  }
  function back() {
    if (busy || !steps.length) return;
    screen = steps.pop().screen;
    show();
  }
  function restart() { steps = []; advance(); }

  function show() {
    const box = $('aki-body');
    box.replaceChildren();
    const answers = el('div', null, 'answers');
    if (screen.type === 'question') {
      box.append(el('p', `Question ${screen.number}`), el('h2', screen.text));
      for (const [answer, label] of ANSWERS) answers.append(button(label, () => advance({ screen, answer }), answerClass(label)));
    } else if (screen.type === 'guess') {
      box.append(el('p', 'I think your character is'), el('h2', screen.name));
      answers.append(button("Yes, that's right", won, 'primary'), button('No', () => advance({ screen, rejected: true })));
    } else return giveUp(box);
    box.append(answers);
    if (steps.length) box.append(button('Back', back));
  }

  function finish(title, ...extra) {
    $('aki-body').replaceChildren(el('h2', title), ...extra, button('Play again', restart, 'primary'));
  }
  function won() {
    if (busy) return;
    confetti();
    finish(`Got it: ${screen.name}!`, el('p', `It took ${history().length} questions.`));
  }

  function giveUp(box) {
    box.append(el('h2', 'You win! Who were you thinking of?'), el('p', "Tell me and I'll remember for next time."));
    const form = el('form'), input = el('input');
    input.maxLength = 40; input.required = true; input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Character name');
    const save = el('button', 'Teach me', 'primary');
    form.append(input, save);
    form.onsubmit = async e => {
      e.preventDefault();
      const out = await post('/akinator/teach', { name: input.value, history: history() });
      if (!out) return;
      if (out.type === 'learned') return finish(`Thanks! I'll remember ${out.name}.`);
      if (!out.differences.length) return finish(`I know ${out.name}, but I picked someone similar.`);
      const list = el('ul');
      out.differences.forEach(d => list.append(el('li', `${d.text} I expected ${d.expected}.`)));
      finish(`I know ${out.name}, but some answers surprised me`, list);
    };
    box.append(form, button('Play again', restart), ' ', button('Back', back));
  }

  $('pick-solo').onclick = () => { $('menu').hidden = true; $('aki').hidden = false; setTheme('aki'); restart(); };
})();
