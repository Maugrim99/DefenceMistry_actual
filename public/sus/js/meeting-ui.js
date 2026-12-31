// Meeting screens: splash, discussion and voting tablet, vote reveal and ejection. The engine decides
// what happens; this file only shows it and sends this player's votes and messages.
const MeetingUI = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  let phase = '', callerId = null, cards = {}, myVote = false, timer = 0, lastSec = -1, built = false, footage = [], helmet = null;

  function start(ev) {
    phase = 'splash';
    callerId = ev.caller;
    footage = ev.footage || [];
    helmet = ev.helmet || null;
    myVote = false;
    built = false;
    timer = 0;
    const caller = Client.players[ev.caller];
    const victim = ev.body ? Client.players[ev.body.id] : null;
    Sound.playClip(ev.type === 'emergency' ? 'emergency' : 'bodyReport', ev.type === 'emergency' ? 'emergencyAlarm' : 'reportAlarm');
    const sp = $('meeting-splash');
    sp.className = 'screen splash ' + (ev.type === 'report' ? 'report' : 'emergency');
    sp.innerHTML = `<div class="splash-inner">
      <div class="splash-title">${ev.type === 'report' ? 'BODY REPORTED' : 'EMERGENCY MEETING'}</div>
      <div class="splash-art"></div>
      <div class="splash-sub">${ev.type === 'report' ? `${esc(caller.name)} found ${esc(victim.name)}` : `${esc(caller.name)} pressed the button`}</div></div>`;
    const art = sp.querySelector('.splash-art');
    art.appendChild(avatarImg(caller.color, { cos: caller.cos }, 'splash-caller'));
    if (victim) art.appendChild(avatarImg(victim.color, { dead: true, cos: victim.cos }, 'splash-victim'));
    sp.classList.remove('hidden');
    $('hud').classList.add('hidden');
  }

  function canVote() { return phase === 'vote' && Client.me.alive && !myVote; }

  function castVote(target) {
    if (!canVote()) return;
    myVote = true;
    $('meeting').classList.add('me-voted');
    Client.vote(target);
  }

  function buildUI() {
    built = true;
    $('meeting-splash').classList.add('hidden');
    const m = $('meeting');
    m.classList.remove('hidden', 'results', 'voting', 'me-voted');
    const grid = $('m-grid');
    grid.innerHTML = '';
    cards = {};
    const me = Client.me;
    const order = Client.players.slice().sort((a, b) => (b.alive - a.alive) || a.id - b.id);
    for (const p of order) {
      const c = document.createElement('div');
      c.className = 'vcard' + (p.alive ? '' : ' dead') + (p === me ? ' me' : '');
      c.appendChild(avatarImg(p.color, { dead: !p.alive, cos: p.cos }));
      c.insertAdjacentHTML('beforeend', `<div class="vinfo"><div class="vname">${esc(p.name)}</div>
        <div class="vbadges">${p.id === callerId ? '<span class="badge call">📢</span>' : ''}<span class="badge voted">VOTED</span></div>
        <div class="vvoters"></div></div>
        <div class="vconfirm"><button class="vyes" title="Confirm vote">✔</button><button class="vno" title="Cancel">✖</button></div>`);
      c.addEventListener('click', (e) => {
        if (e.target.closest('.vconfirm')) return;
        if (!canVote() || !p.alive) return;
        grid.querySelectorAll('.vcard.confirming').forEach((x) => x !== c && x.classList.remove('confirming'));
        $('m-skip').classList.remove('confirming');
        c.classList.toggle('confirming');
        Sound.play('click');
      });
      c.querySelector('.vyes').addEventListener('click', () => { c.classList.remove('confirming'); castVote(p.id); });
      c.querySelector('.vno').addEventListener('click', () => c.classList.remove('confirming'));
      grid.appendChild(c);
      cards[p.id] = c;
    }
    $('m-chat').innerHTML = '';
    $('m-skipvoters').innerHTML = '';
    const skip = $('m-skip');
    skip.classList.remove('confirming');
    skip.onclick = () => {
      if (!canVote()) return;
      if (skip.classList.contains('confirming')) { skip.classList.remove('confirming'); castVote('skip'); }
      else { grid.querySelectorAll('.vcard.confirming').forEach((x) => x.classList.remove('confirming')); skip.classList.add('confirming'); Sound.play('click'); }
    };
    const form = $('m-form'), input = $('m-input');
    const canChat = me.alive;
    input.disabled = !canChat;
    input.placeholder = canChat ? 'Type a message… (name someone to accuse them)' : 'Ghosts can\'t talk to the living';
    input.value = '';
    form.onsubmit = (e) => { e.preventDefault(); send(input.value); input.value = ''; };
    const quick = $('m-quick');
    quick.innerHTML = '';
    if (canChat) {
      ['Where?', 'Who?', 'I was doing tasks.', 'Skip, no info.', 'I\'m safe!'].forEach((q) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = q;
        b.onclick = () => send(q);
        quick.appendChild(b);
      });
    }
    m.classList.toggle('ghost-view', !me.alive);
    // Camera footage of a kill opens straight away; the button replays it.
    const fb = $('m-footage');
    // The victim's own helmet camera comes first, then the rooms'.
    const clips = [...(helmet ? [helmet] : []), ...footage];
    fb.classList.toggle('hidden', !clips.length);
    fb.textContent = `📼 Footage${clips.length > 1 ? ` (${clips.length})` : ''}`;
    fb.onclick = () => { Footage.open(clips); Sound.play('click'); };
    if (clips.length) Footage.open(clips);
  }

  function send(text) {
    text = (text || '').trim();
    if (!text || !Client.me.alive || (phase !== 'discuss' && phase !== 'vote')) return;
    Client.chat(text.slice(0, 80));
  }

  function onPhase(ev) {
    if (!built) buildUI();
    phase = ev.phase;
    timer = ev.timer;
    $('meeting').classList.toggle('voting', phase === 'vote');
    updateHeader();
  }

  function onChat(ev) {
    if (!built) return;
    const p = Client.players[ev.id];
    const log = $('m-chat');
    const row = document.createElement('div');
    row.className = 'msg' + (p === Client.me ? ' mine' : '');
    row.appendChild(avatarImg(p.color, { cos: p.cos }, 'msg-av'));
    const b = document.createElement('div');
    b.className = 'msg-body';
    b.innerHTML = `<b style="color:${nameColor(p.color)}">${esc(p.name)}</b><p>${esc(ev.text)}</p>`;
    row.appendChild(b);
    log.appendChild(row);
    log.scrollTop = log.scrollHeight;
    Sound.play('chat');
  }

  // A line from the game itself, not a player: only this player sees it.
  function system(text, kind = '') {
    if (!built) return;
    const log = $('m-chat');
    const row = document.createElement('div');
    row.className = 'msg system ' + kind;
    row.innerHTML = `<div class="msg-body"><p>${esc(text)}</p></div>`;
    log.appendChild(row);
    log.scrollTop = log.scrollHeight;
  }

  function onVoted(ev) {
    if (cards[ev.id]) cards[ev.id].classList.add('has-voted');
    Sound.play('vote');
    if (ev.id === Client.myId) { myVote = true; $('meeting').classList.add('me-voted'); }
  }

  function onReveal(ev) {
    if (!built) buildUI();
    phase = 'results';
    timer = 4.2;
    const m = $('meeting');
    m.classList.remove('voting');
    m.classList.add('results');
    let i = 0;
    for (const [voter, target] of Object.entries(ev.votes)) {
      const holder = target === 'skip' ? $('m-skipvoters') : cards[target] && cards[target].querySelector('.vvoters');
      if (!holder) continue;
      const img = avatarImg(Client.players[voter].color, { cos: Client.players[voter].cos }, 'voter-chip');
      img.style.animationDelay = (i++ * 0.18) + 's';
      holder.appendChild(img);
    }
    updateHeader();
  }

  function onEject(ev) {
    phase = 'eject';
    $('meeting-splash').classList.add('hidden');
    $('meeting').classList.add('hidden');
    $('meeting').classList.remove('results', 'voting', 'me-voted', 'ghost-view');
    UI.showEject(ev.id != null ? Client.players[ev.id] : null, ev.line1, ev.line2, ev.clip, ev.T, Client.mode === 'solo');
  }

  function hideAll() {
    phase = '';
    built = false;
    Footage.close();
    ['meeting', 'meeting-splash'].forEach((id) => $(id).classList.add('hidden'));
    $('meeting').classList.remove('results', 'voting', 'me-voted', 'ghost-view');
    UI.hideEject();
  }
  function finish() {
    hideAll();
    $('hud').classList.remove('hidden');
  }
  function abort() { hideAll(); }

  function updateHeader() {
    const sec = Math.max(0, Math.ceil(timer));
    const voted = myVote;
    const label = phase === 'discuss' ? `Discussion — voting begins in ${sec}s`
      : phase === 'vote' ? (Client.me.alive ? (voted ? `You voted. Waiting… ${sec}s` : `Vote now! ${sec}s`) : `Voting… ${sec}s`)
      : phase === 'results' ? 'Results' : '';
    $('m-timer').textContent = label;
    $('m-timer').classList.toggle('urgent', phase === 'vote' && sec <= 10);
  }

  function update(dt) {
    if (phase !== 'discuss' && phase !== 'vote') return;
    const m = Client.meeting;
    timer = m && m.phase === phase ? m.timer : Math.max(0, timer - dt);
    const sec = Math.ceil(timer);
    if (sec !== lastSec) { lastSec = sec; updateHeader(); }
  }

  return { start, onPhase, onChat, system, onVoted, onReveal, onEject, finish, abort, update };
})();
