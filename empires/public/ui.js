'use strict';
// Money bar, panels, news and chat. Buttons carry data-do="..." and are handled in one place (ACTIONS),
// so a panel can be redrawn from scratch twice a second.
const Ui = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = { rules: null, room: null, tick: null, me: null, land: {}, at: 0 };
  let tab = null, looking = null, look = null, share = 0.5, chat = [], unread = false, statusTimer = null;
  const design = { type: 'virus', spread: 2, severity: 2, stealth: 0 };

  // ---------- words and numbers ----------
  function money(m) { // m is in millions
    const n = Math.abs(m), sign = m < 0 ? '-' : '';
    const [v, unit] = n >= 1e9 ? [n / 1e9, 'Q'] : n >= 1e6 ? [n / 1e6, 'T'] : n >= 1e3 ? [n / 1e3, 'B'] : [n, 'M'];
    return `${sign}$${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)}${unit}`;
  }
  const cost = (m, word = 'free') => (m ? money(m) : word); // nothing costs anything in dev mode
  const peace = () => (S.room.dev ? 0 : S.rules.peaceSeconds);
  const num = (n) => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(Math.floor(n)));
  const country = (id) => WorldMap.countries.get(id);
  const person = (id) => S.room.people.find((p) => p.id === id);
  const nation = (id) => S.tick && S.tick.players.find((p) => p.id === id);
  const invader = (id) => S.rules.invaders.find((v) => v.id === id); // zombies and aliens own land but aren't players
  const nameOf = (id) => (invader(id) || person(id) || nation(id) || { name: 'Someone' }).name;
  const colorOf = (id) => (invader(id) || person(id) || { color: '#cccccc' }).color;
  const tag = (id) => `<i class="swatch" style="background:${colorOf(id)}"></i>${esc(nameOf(id))}`;
  const time = () => (S.tick ? S.tick.time + (performance.now() - S.at) / 1000 * S.tick.speed : 0);
  const seconds = (game) => Math.max(0, Math.ceil(game / (S.tick?.speed || 1))); // match clock to real seconds
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const playing = () => S.room?.phase === 'playing' && !!S.me && !nation(S.room.you)?.out;
  const isHost = () => S.room.you === S.room.hostId;
  const myOffer = (kind, id) => S.me.offers.find((o) => o.kind === kind && o.from === S.room.you && o.to === id);
  const theirOffer = (kind, id) => S.me.offers.find((o) => o.kind === kind && o.from === id);
  const tradingWith = (id) => S.tick.trades.some((t) => t.includes(id) && t.includes(S.room.you));
  const alliedWith = (id) => { const a = nation(S.room.you), b = nation(id); return a && b && a.group !== null && a.group === b.group; };

  const fortHelp = 'Beats any force of a lower level. An equal force and the defence wipe each other out. Against a higher level, only guards and numbers count.';
  const btn = (label, action, data = {}, { cls = '', off = false } = {}) =>
    `<button type="button" class="${cls}" data-do="${action}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} ${off ? 'disabled' : ''}>${label}</button>`;
  const fact = (name, value) => `<div class="fact"><span>${name}</span><span>${value}</span></div>`;
  const pips = (level, max) => `<span class="pips" role="img" aria-label="level ${level} of ${max}">${'●'.repeat(level)}${'○'.repeat(max - level)}</span>`;
  // Output lost across a continent because of missile hits, as text, or '' if there is none.
  function falloutLoss(continent) {
    const hits = Object.keys(S.tick.fallout).filter((id) => country(id).continent === continent).length;
    return hits ? `−${Math.round(Math.min(S.rules.falloutMost, S.rules.falloutLoss * hits) * 100)}% output` : '';
  }
  const groupInfo = (name) => { const g = S.rules.continents[name]; return `<p><b>${name}</b></p><p class="good">+ ${g.good}</p><p class="bad">− ${g.bad}</p>`; };

  // ---------- panels ----------
  const devHelp = 'For trying things out: everyone gets everything unlocked, free and instant, with no time limit.';
  function lobbyPanel() {
    const { room } = S, me = person(room.you), taken = looking && room.people.find((p) => p.pick === looking);
    let html = '';
    if (looking && taken?.id !== room.you) {
      html += `<div class="item"><b>${esc(country(looking).name)}</b>${groupInfo(country(looking).continent)}<div class="row">${taken ? `<span class="muted">Taken by ${esc(taken.name)}</span>` : btn('Choose this country', 'pick', { id: looking }, { cls: 'main' })}</div></div>`;
    } else if (me.pick) html += `<div class="item">You lead <b>${esc(country(me.pick).name)}</b>${groupInfo(country(me.pick).continent)}</div>`;
    else html += '<p>Tap a country on the map to see its strengths, then choose it. No choice means a random country.</p>';
    html += `<h3>Players</h3>${room.people.map((p) => fact(tag(p.id) + (p.id === room.you ? ' (you)' : ''), p.pick ? esc(country(p.pick).name) : 'Choosing')).join('')}`;
    if (isHost()) {
      if (!room.dev) html += `<h3>Match length in minutes</h3><div class="row">${S.rules.minutes.map((m) => btn(m, 'minutes', { m }, { cls: m === room.minutes ? 'on' : '' })).join('')}</div>`;
      html += `<div class="row">${btn(room.dev ? 'Start dev match' : 'Start match', 'start', {}, { cls: 'main' })}</div>`;
    } else html += `<p>${room.dev ? `<b>Dev mode.</b> ${devHelp}` : `${room.minutes} minute match.`} Waiting for ${esc(nameOf(room.hostId))} to start.</p>`;
    html += `<h3>How to win</h3><p class="muted">Be the last nation or alliance standing, or the strongest when time runs out. Research the army to take neighbouring countries, and spend on industry so your income keeps growing. Prices rise with the world economy, so money left lying around loses value.</p><p class="muted">In the last fifth of a match, zombies or aliens invade. Build up forces and country defences before then. From that moment, taking a rival's country also brings a bigger share of their money, manpower and forces.</p>`;
    if (room.urls.length) html += `<h3>Friends can join at</h3>${room.urls.map((u) => `<p>${esc(u)}</p>`).join('')}`;
    if (isHost()) html += `<div class="item"><div class="line"><b>Dev mode</b>${btn(room.dev ? 'On' : 'Off', 'dev', {}, { cls: room.dev ? 'on' : '' })}</div><p>${devHelp}</p></div>`;
    return html + `<div class="row">${btn('Back to all games', 'home')}</div>`;
  }
  function overPanel() {
    const { room } = S, won = room.winners;
    return `<p><b>${won.length ? `${won.map((id) => esc(nameOf(id))).join(' and ')} ${won.length > 1 ? 'win together' : won[0] === room.you ? 'wins. That is you' : 'wins'}!` : 'Nobody is left.'}</b></p>${ranking()}
      ${S.history ? `<div class="row">${btn('Show progress graph', 'graph')}</div>` : ''}
      ${isHost() ? `<div class="row">${btn('New match', 'lobby', {}, { cls: 'main' })}</div>` : `<p class="muted">Waiting for ${esc(nameOf(room.hostId))} to start a new match.</p>`}<div class="row">${btn('Back to all games', 'home')}</div>`;
  }
  const ranking = () => [...S.tick.players].sort((a, b) => b.score - a.score).map((p, i) => fact(`${i + 1}. ${tag(p.id)}`, p.out ? 'Knocked out' : `${p.score.toLocaleString('en')} points, ${p.lands} ${p.lands === 1 ? 'country' : 'countries'}`)).join('');

  function newcomerPanel() {
    const free = looking && S.land[looking] === undefined;
    return `<p>This match is already running. Pick a country nobody owns to join in, or just watch.</p>${looking ? `<div class="item"><b>${esc(country(looking).name)}</b>${groupInfo(country(looking).continent)}<div class="row">${free ? btn('Join with this country', 'pick', { id: looking }, { cls: 'main' }) : '<span class="muted">Already owned</span>'}</div></div>` : ''}<h3>Ranking</h3>${ranking()}`;
  }

  // What to expect from an attack: levels first, then numbers.
  function outlook(type, size) {
    const level = S.me.tech[type], power = size * look.power[type], guard = type === 'navy' ? look.seaGuard : look.guard;
    if (look.defence > level) return `<span class="bad">will be destroyed: your level ${level} against defence level ${look.defence}</span>`;
    if (look.defence && look.defence === level) return power < guard * S.rules.breakShare ? '<span class="bad">too few to break an equal defence</span>' : `both at level ${level}: your force and their defence level are wiped out`;
    return type === 'air' ? 'weakens it, can\'t capture' : odds(power, guard);
  }
  function fortLine(id) {
    const f = S.me.forts[id];
    if (!f) return '';
    const action = f.done !== null ? `<span class="good">Level ${f.level + 1} in ${clock(seconds(f.done - time()))}</span>` : f.cost === null ? '<span class="good">Highest level</span>' : btn(`Raise for ${cost(f.cost)}`, 'fortify', { id }, { cls: 'main', off: S.me.money < f.cost });
    return `<div class="line"><span><b>${esc(country(id).name)}</b> ${pips(f.level, S.rules.fortMax)}</span>${action}</div>`;
  }
  function odds(power, guard) {
    const r = guard ? power / guard : 9;
    return power <= 0 ? '' : r > 1.5 ? '<span class="good">strong odds</span>' : r > 1.05 ? 'close fight' : '<span class="bad">likely to fail</span>';
  }
  function countryPanel() {
    const c = country(looking), owner = S.land[looking], mine = owner === S.room.you, { me } = S;
    let html = fact('Group', c.continent) + fact('Owner', owner === undefined ? 'Independent' : tag(owner) + (mine ? ' (you)' : ''));
    if (S.tick.outbreaks[looking]) html += fact('<span class="plague">Outbreak</span>', `${Math.round(S.tick.outbreaks[looking][0] * 100)}% infected`);
    if (falloutLoss(c.continent)) html += fact(`Fallout in ${c.continent}`, `<span class="bad">${falloutLoss(c.continent)}</span>`);
    if (S.tick.fallout[looking]) html += fact('Hit by an ICBM', `Recovers in ${clock(seconds(S.tick.fallout[looking] - time()))}`);
    if (!look || look.id !== looking) return html;
    if (owner > 0) html += fact('Defence level', `${look.defence} ${pips(look.defence, S.rules.fortMax)}`);
    html += fact('Guards', `${look.exact ? '' : 'about '}${num(look.guard)}`);
    if (mine) return html + `<div class="item">${fortLine(looking)}<p>${fortHelp}</p></div><p class="muted">Your forces at home help defend every country you own, at about half strength. Forces that are away attacking don't.</p>`;
    html += fact('Wealth', '●'.repeat(Math.max(1, Math.round(look.income * 5))));
    const ally = owner !== undefined && alliedWith(owner), wait = owner !== undefined && S.tick.time < peace();
    if (owner > 0) html += `<div class="row">${dealButtons(owner)}</div>`;
    if (ally) return html;
    if (owner < 0) html += `<p class="good">Freeing this country pays a reward and earns points.</p>`;
    html += '<h3>Attack</h3>';
    if (wait) return html + `<p class="muted">Players can attack each other in ${clock(seconds(peace() - time()))}.</p>`;
    if (owner !== undefined && tradingWith(owner)) html += `<p class="bad">Attacking breaks your trade deal and costs ${S.rules.breakFine * 100}% of your money.</p>`;
    html += `<div class="row" role="group" aria-label="How much to send">${[0.25, 0.5, 0.75, 1].map((v) => btn(v === 1 ? 'All' : `${v * 100}%`, 'share', { v }, { cls: v === share ? 'on' : '' })).join('')}</div>`;
    for (const [type, u] of Object.entries(S.rules.units)) {
      const size = Math.floor(me.units[type] * share), ready = me.tech[type] > 0 && look.reach[type] && size > 0;
      const why = !me.tech[type] ? 'Needs research' : !look.reach[type] ? { army: 'No border or narrow strait', navy: 'Needs a coast at both ends', air: 'Too far away' }[type] : size < 1 ? 'None ready' :
        `Sends ${num(size)}, ${outlook(type, size)}`;
      html += `<div class="item"><div class="line"><b>${Pieces.image(type, colorOf(S.room.you))} ${u.name}${me.tech[type] ? `, level ${me.tech[type]}` : ''} ${WorldMap.sample(type)}</b>${btn(type === 'air' ? 'Strike' : 'Attack', 'attack', { type }, { cls: 'danger', off: !ready })}</div><p>${why}</p></div>`;
    }
    const immune = owner > 0 && nation(owner).immune;
    html += `<div class="item"><div class="line"><b>${Pieces.image('icbm')} ICBM${me.missiles ? `, ${me.missiles} ready` : ''}</b>${btn('Launch', 'launch', {}, { cls: 'danger', off: !me.missiles || immune })}</div><p>${immune ? `<span class="bad">${esc(nameOf(owner))} is immune to ICBMs</span>` : !me.tech.missiles ? 'Needs research' : me.missiles ? `Annexes this country at once, whatever its defences. ${owner < 0 ? 'Nobody shuns you for using it on invaders' : 'You will be shunned: no trade income and slower growth for a while'}` : 'Build one under Forces'}</p></div>`;
    return html + (me.tech.biology ? `<div class="row">${btn('Open the lab to infect it', 'tab', { tab: 'lab' })}</div>` : '');
  }
  function dealButtons(id) {
    if (nation(id).out) return '';
    let html = '';
    const kinds = [['trade', 'trade deal', tradingWith(id)], ['alliance', 'alliance', alliedWith(id)]];
    for (const [kind, label, active] of kinds) {
      if (kind === 'alliance' && !active && S.tick.players.length < 4) continue; // half the players at most, so four are needed
      if (active) html += btn(kind === 'trade' ? 'End trade' : 'Leave alliance', 'end', { kind, id });
      else if (theirOffer(kind, id)) html += btn(`Accept ${label}`, 'accept', { kind, id }, { cls: 'main' }) + btn('Decline', 'decline', { kind, id });
      else html += btn(myOffer(kind, id) ? 'Offer sent' : `Offer ${label}`, 'offer', { kind, id }, { off: !!myOffer(kind, id) });
    }
    return html;
  }

  const PANELS = {
    country: { title: () => (looking ? country(looking).name : 'Country'), body: countryPanel },
    economy: {
      title: () => 'Economy',
      body() {
        const { me } = S, i = me.income;
        return fact('Production', `<span class="good">+${money(i.own)}/s</span>`) + fact('Trade deals', `<span class="good">+${money(i.trade)}/s</span>`) + fact('Upkeep of forces', `<span class="bad">−${money(i.upkeep)}/s</span>`) + fact('<b>Income</b>', `<b>${money(i.total)}/s</b>`) +
          [...new Set(Object.keys(me.forts).map((id) => country(id).continent))].filter(falloutLoss).map((c) => fact(`Fallout in ${c}`, `<span class="bad">${falloutLoss(c)}</span>`)).join('') +
          (me.shunnedUntil > time() ? `<p class="bad">Shunned: no trade income and ${Math.round((1 - S.rules.shunGrowth) * 100)}% slower growth for ${clock(seconds(me.shunnedUntil - time()))}.</p>` : '') +
          `<div class="item"><div class="line"><b>Industry</b>${pips(me.industry, S.rules.industryMax)}</div><p>Each level raises production by ${Math.round((S.rules.industryGain - 1) * 100)}%.</p><div class="row">${me.costs.industry === null ? 'Fully developed' : btn(`Expand for ${cost(me.costs.industry)}`, 'industry', {}, { cls: 'main', off: me.money < me.costs.industry })}</div></div>
          <p class="muted">Income also grows with conquered countries, trade deals and Economy research. Prices rise with the world economy (now ×${S.tick.price.toFixed(1)}), so spend rather than save.</p><h3>Your group</h3>${groupInfo(country(nation(S.room.you).home).continent)}`;
      },
    },
    research: {
      title: () => 'Research',
      body() {
        const { me } = S;
        return Object.entries(S.rules.research).map(([key, r]) => {
          const level = me.tech[key], active = me.research?.key === key, [price, secs] = me.costs.research[key];
          const missing = r.needs && me.tech[r.needs[0]] < r.needs[1] ? `Needs ${S.rules.research[r.needs[0]].name} first` : '';
          let action;
          if (active) action = `<span class="good">${clock(seconds(me.research.done - time()))}</span>`;
          else if (level >= r.max) action = '<span class="good">Complete</span>';
          else action = btn(price ? money(price) : 'Free', 'research', { key }, { cls: 'main', off: !!me.research || !!missing || me.money < price });
          return `<div class="item"><div class="line"><span><b>${r.name}</b> ${pips(level, r.max)}</span>${action}</div><p>${missing || `${r.about}${active || level >= r.max ? '' : `. Takes ${clock(seconds(secs))}`}`}</p>${active ? `<div class="meter"><i style="width:${Math.min(100, 100 - (me.research.done - time()) / me.research.seconds * 100).toFixed(0)}%"></i></div>` : ''}</div>`;
        }).join('') + '<p class="muted">One project at a time.</p>';
      },
    },
    forces: {
      title: () => 'Forces',
      body() {
        const { me } = S;
        return fact('Manpower', `${num(me.manpower)} of ${num(me.manpowerCap)}`) + Object.entries(S.rules.units).map(([type, u]) => {
          const most = Math.floor(Math.min(me.manpower / u.manpower, me.money / me.costs.unit[type]));
          const amounts = [...new Set([10, 50, most])].filter((n) => n > 0 && n <= most);
          return `<div class="item"><div class="line"><b>${Pieces.image(type, colorOf(S.room.you))} ${u.name}${me.tech[type] ? `, level ${me.tech[type]}` : ''} ${WorldMap.sample(type)}</b><b>${num(me.units[type])}</b></div>${me.tech[type]
            ? `<p>${cost(me.costs.unit[type], 'Free')} and ${u.manpower} manpower each</p><div class="row">${amounts.map((n) => btn(n === most ? `Max (${num(n)})` : `+${n}`, 'build', { type, n }, { cls: n === most ? 'main' : '' })).join('') || '<span class="muted">Not enough money or manpower</span>'}</div>`
            : `<p>Research ${u.name} to unlock.</p>`}</div>`;
        }).join('') + `<div class="item"><div class="line"><b>${Pieces.image('icbm')} ICBMs</b><b>${me.missiles}</b></div>${me.tech.missiles
          ? `<p>Each annexes one country at once.${S.room.dev ? '' : ' The next one costs 50% more.'}</p><div class="row">${btn(`Build for ${cost(me.costs.missile)}`, 'missile', {}, { cls: 'main', off: me.money < me.costs.missile })}</div>` : '<p>Research ICBMs to unlock.</p>'}</div>` + '<p class="muted">To attack, tap a country on the map. Forces at home defend all your countries.</p>' +
          `<h3>Country defences</h3><p class="muted">${fortHelp}</p>` + Object.keys(me.forts).map((id) => `<div class="item">${fortLine(id)}</div>`).join('');
      },
    },
    lab: {
      title: () => 'Lab',
      body() {
        const { me, rules } = S, limit = rules.points[me.tech.biology], used = design.spread + design.severity + design.stealth;
        let html = '<h3>Medicines</h3>';
        for (const [type, d] of Object.entries(rules.diseases)) {
          const left = (me.medicines[type] || 0) - time(), ill = me.illness[type]?.length;
          html += `<div class="item"><div class="line"><b>${Pieces.image(type)} ${d.name} medicine</b>${me.tech.medicine ? btn(left > 0 ? 'Renew' : cost(me.costs.medicine, 'Free'), 'medicine', { type }, { cls: ill && left <= 0 ? 'main' : '', off: me.money < me.costs.medicine }) : ''}</div>
            <p>${ill ? `<span class="plague">${ill} of your countries infected. </span>` : ''}${left > 0 ? `<span class="good">Protected for ${clock(seconds(left))}</span>` : me.tech.medicine ? 'Cures it and protects all your countries for a while' : 'Research Medicine to unlock'}</p>
            ${left > 0 && me.allies.length ? `<div class="row">${me.allies.map((a) => btn(`Share with ${esc(nameOf(a.id))}`, 'cure', { type, id: a.id })).join('')}</div>` : ''}</div>`;
        }
        html += '<h3>Design a disease</h3>';
        if (!me.tech.biology) return html + '<p class="muted">Research Biology to unlock.</p>';
        html += `<div class="row">${Object.entries(rules.diseases).map(([type, d]) => btn(d.name, 'type', { type }, { cls: design.type === type ? 'on' : '', off: me.tech.biology < d.level })).join('')}</div><p class="muted">${rules.diseases[design.type].about}</p>`;
        for (const [key, about] of [['spread', 'How fast it travels'], ['severity', 'How much income it destroys'], ['stealth', 'Harder to notice and to trace to you']]) {
          html += `<div class="item"><div class="line"><b>${key[0].toUpperCase() + key.slice(1)}</b><span class="stepper">${btn('−', 'trait', { key, by: -1 }, { off: design[key] < 1 })}<b>${design[key]}</b>${btn('+', 'trait', { key, by: 1 }, { off: used >= limit || design[key] >= rules.maxTrait })}</span></div><p>${about}</p></div>`;
        }
        const price = S.room.dev ? 0 : (rules.diseaseCost[0] + rules.diseaseCost[1] * used) * S.tick.price, wait = me.labReady - time(), owner = S.land[looking];
        const early = owner !== undefined && owner !== S.room.you && S.tick.time < peace();
        html += `<p>${used} of ${limit} design points used</p>`;
        if (!looking) html += '<p>Tap a country on the map to choose where to release it.</p>';
        else html += `<div class="row">${btn(wait > 0 ? `Lab ready in ${clock(seconds(wait))}` : early ? `Players are safe for ${clock(seconds(peace() - time()))}` : `Release in ${esc(country(looking).name)} for ${cost(price)}`, 'release', {}, { cls: 'danger', off: wait > 0 || early || me.money < price || (owner !== undefined && alliedWith(owner)) })}</div>`;
        html += '<p class="muted">Diseases travel over borders, trade routes and flights, and can reach you too. Have the medicine ready.</p>';
        if (me.strains.length) html += `<h3>Your diseases</h3>${me.strains.map((s) => fact(s.name, `${s.countries} ${s.countries === 1 ? 'country' : 'countries'}, ${!s.noticed ? 'unnoticed' : s.traced ? 'traced to you' : 'origin unknown'}`)).join('')}`;
        return html;
      },
    },
    nations: {
      title: () => 'Nations',
      body: () => [...S.tick.players].sort((a, b) => b.score - a.score).map((p, i) => {
        const mine = p.id === S.room.you, ally = S.me.allies.find((a) => a.id === p.id);
        const partner = tradingWith(p.id) ? ', trading with you' : '', status = p.out ? 'Knocked out' : `${p.score.toLocaleString('en')} points, ${p.lands} ${p.lands === 1 ? 'country' : 'countries'}, forces about ${num(p.forces)}${p.icbm ? ', has ICBMs' : ''}${p.immune ? ', immune to ICBMs' : ''}${p.shunned ? ', shunned' : ''}`;
        return `<div class="item"><div class="line"><b>${i + 1}. ${tag(p.id)}${mine ? ' (you)' : ''}</b>${btn('Show', 'show', { id: p.home })}</div><p>${esc(country(p.home).name)}. ${status}${partner}</p>
          ${ally ? `<p class="good">Ally: ${num(ally.units.army)} army, ${num(ally.units.navy)} navy, ${num(ally.units.air)} air force, ${money(ally.money)}</p>` : ''}${mine || p.out ? '' : `<div class="row">${dealButtons(p.id)}</div>`}</div>`;
      }).join('') + `<p class="muted">A trade deal pays both sides. Allies can't attack each other, see each other's forces and win together. Alliances need at least 4 players.</p>${S.room.dev && isHost() ? `<h3>Send an invasion</h3><div class="row">${[['Zombies', 'zombies'], ['Aliens', 'aliens'], ['Both', 'zombies aliens']].map(([label, kinds]) => btn(label, 'invade', { kinds }, { off: !!S.tick.invasion?.some((k) => k.state !== 'beaten') })).join('')}</div><div class="row">${btn('End this match for everyone', 'finish')}</div>` : ''}<div class="row">${btn('Leave the match', 'home')}</div>`,
    },
    chat: {
      title: () => 'Chat and news',
      body: () => chat.map((m) => `<p>${m.from ? `<b>${tag(m.from)}:</b> ${esc(m.text)}` : `<span class="muted">${m.html}</span>`}</p>`).join('') || '<p class="muted">Nothing yet.</p>',
    },
  };

  // ---------- drawing ----------
  let shown = '', pressing = false, shownPanel = '';
  addEventListener('pointerdown', () => { pressing = true; }, true);
  for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { setTimeout(() => { pressing = false; }, 60); }, true);
  function drawPanel(force) {
    if (!S.rules || !S.room || (pressing && !force)) return; // never swap a button out from under a finger
    const { phase } = S.room, member = !!S.me && !!nation(S.room.you);
    let title, html, key = tab;
    if (phase === 'lobby') { title = 'Choose your country'; html = lobbyPanel(); key = 'lobby'; }
    else if (tab === 'chat') { title = PANELS.chat.title(); html = PANELS.chat.body(); }
    else if (!S.tick) return;
    else if (phase === 'over') { title = 'Match over'; html = overPanel(); key = 'over'; }
    else if (!member) { title = 'Join the match'; html = newcomerPanel(); key = 'new'; }
    else if (nation(S.room.you).out) { title = 'Your empire has fallen'; html = `<p>You can keep watching how it ends.</p>${ranking()}<div class="row">${btn('Back to all games', 'home')}</div>`; key = 'out'; }
    else if (tab) { title = PANELS[tab].title(); html = PANELS[tab].body(); }
    $('panel').hidden = !html;
    document.body.classList.toggle('sheet', !!html);
    document.body.classList.toggle('no-tabs', $('tabs').hidden);
    $('panel-close').hidden = ['lobby', 'over', 'new', 'out'].includes(key);
    $('chat-form').hidden = tab !== 'chat' || phase === 'lobby';
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    if (!html) return;
    $('panel-head').firstElementChild.textContent = title;
    if (html === shown) return;
    const body = $('panel-body'), focus = body.contains(document.activeElement) ? JSON.stringify(document.activeElement.dataset) : null;
    const bottom = body.scrollHeight - body.scrollTop - body.clientHeight < 40;
    shown = html;
    body.innerHTML = html;
    if (key !== shownPanel) body.scrollTop = 0;
    if (key === 'chat' && (bottom || shownPanel !== 'chat')) body.scrollTop = body.scrollHeight;
    shownPanel = key;
    if (focus) [...body.querySelectorAll('button')].find((b) => JSON.stringify(b.dataset) === focus)?.focus();
  }
  function drawTop() {
    const active = playing();
    $('top').hidden = !S.tick || !S.room || S.room.phase === 'lobby';
    $('tabs').hidden = !active;
    if ($('top').hidden) { $('hint').hidden = true; return; }
    const passed = (performance.now() - S.at) / 1000 * S.tick.speed;
    $('money').hidden = !S.me;
    for (const id of ['manpower', 'army', 'navy', 'air']) $(id).hidden = !S.me;
    if (S.me) {
      $('money').firstChild.textContent = S.room.dev ? 'Unlimited' : money(S.me.money + S.me.income.total * passed);
      $('money').lastChild.textContent = `${S.me.income.total >= 0 ? '+' : ''}${money(S.me.income.total * S.tick.speed)} per second`;
      $('manpower').firstChild.textContent = num(S.me.manpower);
      for (const id of ['army', 'navy', 'air']) $(id).firstChild.textContent = num(S.me.units[id]);
    }
    const left = S.tick.speed ? Math.max(0, S.tick.left - passed / S.tick.speed) : 0;
    $('clock').firstChild.textContent = S.tick.left === null ? 'Dev mode' : clock(left);
    const list = [...S.tick.players].sort((a, b) => b.score - a.score), place = list.findIndex((p) => p.id === S.room.you) + 1;
    $('clock').lastChild.textContent = place ? `Place ${place} of ${list.length}` : 'Watching';
    drawInvasion();
    drawAlerts(active);
    const text = active && !alerts.size && $('invasion').hidden ? advice() : '';
    $('hint').hidden = !text;
    $('hint').textContent = text;
    document.querySelector('[data-tab=nations]').classList.toggle('dot', active && S.me.offers.some((o) => o.to === S.room.you));
    document.querySelector('[data-tab=lab]').classList.toggle('dot', active && Object.entries(S.me.illness).some(([type]) => !(S.me.medicines[type] > time())));
    document.querySelector('[data-tab=chat]').classList.toggle('dot', unread);
  }
  // The invasion, for everybody: a large banner until they land, then one line that says how far they are.
  const THREATS = { zombies: 'zombie outbreak', aliens: 'alien invasion' };
  function drawInvasion() {
    const box = $('invasion'), all = S.room.phase === 'playing' && S.tick.invasion || [], kinds = all.filter((k) => k.state !== 'beaten');
    box.hidden = !kinds.length;
    if (!kinds.length) return;
    const first = kinds.every((k) => k.state === 'coming' && k.wave === 1), many = (n) => `${n} ${n === 1 ? 'country' : 'countries'}`;
    box.className = `${first ? 'coming ' : ''}${kinds[0].kind}`;
    const name = (k) => S.rules.invaders.find((v) => v.kind === k.kind).name;
    const html = `<span class="icon">${kinds.map((k) => Pieces.image(k.kind)).join('')}</span><span class="text">${first
      ? `<b>Incoming ${kinds.map((k) => THREATS[k.kind]).join(' and ')}</b>Landing in ${clock(seconds(kinds[0].landsAt - time()))}. Build up forces and defences. Taking rivals' countries now brings more loot.`
      : `${kinds.map((k) => (k.state === 'coming' ? `${name(k)} land again in ${clock(seconds(k.landsAt - time()))}` : `${name(k)} hold ${many(k.lands)}`)).join('. ')}.`}</span>`;
    if (box.shown !== html) { box.shown = html; box.innerHTML = html; }
  }
  // Warnings: a force on its way to one of your countries, or a new enemy disease in one.
  const notices = []; // {key, icon, text, button, land or tab, until}: missile news that concerns you
  const notice = (n) => notices.push({ key: `note${performance.now()}`, until: performance.now() + 14000, ...n });
  const alerts = new Map(), warned = new Set(); // key -> {row, until}
  function drawAlerts(active) {
    const current = new Map();
    if (active) {
      while (notices.length && notices[0].until < performance.now()) notices.shift();
      for (const n of notices.slice(-2)) current.set(n.key, n);
      if (S.me.shunnedUntil > time() && !inFlight.size) current.set('shunned', { icon: '🚫', kind: 'shunned', text: `Trade partners have shunned you for using an ICBM. No trade income and slower growth for ${clock(seconds(S.me.shunnedUntil - time()))}.` });
      const coming = S.tick.moves.filter((m) => m.by !== S.room.you && S.land[m.to] === S.room.you && m.end > time()).sort((x, y) => x.end - y.end);
      const room = innerWidth <= 800 ? 1 : 3; // the most urgent ones
      for (const m of coming.slice(0, room)) {
        const f = S.me.forts[m.to], more = coming.length > room && m === coming[room - 1] ? ` ${coming.length - room} more on the way.` : '';
        current.set(`move${m.id}`, { icon: Pieces.image(m.type, colorOf(m.by)), land: m.to, button: 'Defend', text: `${m.by < 0 ? `${nameOf(m.by)} reach` : `${nameOf(m.by)}'s ${S.rules.units[m.type].name.toLowerCase()} reaches`} ${country(m.to).name} in ${clock(seconds(m.end - time()))}. About ${num(m.size)}, level ${m.level} against your defence level ${f ? f.level : 0}.${more}` });
      }
      for (const p of S.me.plagues) {
        const key = `sick${p.id}`;
        if (!warned.has(key)) { warned.add(key); alerts.set(key, { until: performance.now() + 12000 }); }
        if (alerts.get(key)?.until > performance.now()) current.set(key, { icon: '☠', lab: true, land: p.lands[0], button: 'Open lab', text: `${p.name} is spreading in ${country(p.lands[0]).name}. ${p.by ? `It came from ${nameOf(p.by)}'s lab.` : 'Nobody knows who made it.'}` });
      }
    }
    for (const [key, a] of alerts) if (!current.has(key)) { a.row?.remove(); alerts.delete(key); }
    for (const [key, a] of current) {
      const known = alerts.get(key) || {};
      if (!known.row) {
        known.row = document.createElement('div');
        known.row.className = a.lab ? 'sickness' : a.kind || '';
        known.row.innerHTML = `<span class="icon">${a.icon}</span><span class="text"></span>${a.button ? `<button type="button">${a.button}</button>` : ''}`;
        if (a.button) known.row.lastChild.onclick = () => { if (a.land) { lookAt(a.land); WorldMap.show(a.land); } tab = a.tab || (a.lab ? 'lab' : 'country'); if (a.key) a.until = 0; if (a.lab) known.until = 0; drawPanel(true); };
        $('alerts').append(known.row);
        alerts.set(key, known);
      }
      const text = known.row.children[1];
      if (text.textContent !== a.text) text.textContent = a.text;
    }
  }
  // One suggestion at a time until a new player has found their feet.
  function advice() {
    const { me } = S, forces = me.units.army + me.units.navy, moving = S.tick.moves.some((m) => m.by === S.room.you);
    if (nation(S.room.you).lands > 1 || moving) return '';
    if (!me.tech.army) return me.research ? (me.industry ? '' : 'While your scientists work, expand your industry under Economy.') : 'Start with Research: the army lets you take other countries.';
    if (forces < 15) return 'Build an army under Forces.';
    return me.tech.navy && !country(nation(S.room.you).home).near.length ? 'Tap a coastal country and send your navy.' : 'Tap a neighbouring country and attack it.';
  }
  const inFlight = new Map(); // country -> its colour before the missile
  function drawMap() {
    if (!S.room) return;
    const colors = {};
    if (S.room.phase === 'lobby') for (const p of S.room.people) { if (p.pick) colors[p.pick] = p.color; }
    else for (const [id, owner] of Object.entries(S.land)) colors[id] = colorOf(owner);
    if (S.room.phase !== 'lobby') for (const [id, { color }] of inFlight) colors[id] = color;
    WorldMap.setOwners(colors);
    const on = S.tick && S.room.phase !== 'lobby', homes = on ? S.tick.players.filter((p) => S.land[p.home] === p.id) : [];
    WorldMap.setFallout(new Set(on ? Object.keys(S.tick.fallout).filter((id) => !inFlight.has(id)) : []));
    WorldMap.setInvaders(on ? Object.entries(S.land).filter(([, owner]) => owner < 0).map(([id, owner]) => ({ id, kind: invader(owner).kind })) : []);
    WorldMap.setCapitals(homes.map((p) => ({ id: p.home, color: colorOf(p.id) })));
    WorldMap.setMoves(on ? S.tick.moves : [], colorOf);
    WorldMap.setRoutes(on ? S.tick.trades.map(([a, b]) => [nation(a).home, nation(b).home]) : []);
    WorldMap.setOutbreaks(on ? S.tick.outbreaks : {}, (id) => S.land[id] === S.room.you);
    WorldMap.setSkulls(new Set(on && S.me ? S.me.plagues.flatMap((p) => p.lands) : []));
  }
  function draw() { drawTop(); drawPanel(); }
  setInterval(draw, 250);

  // ---------- news ----------
  function say(html, color, from, text) {
    chat.push({ html, from, text });
    if (chat.length > 150) chat.shift();
    const row = document.createElement('div');
    row.innerHTML = from ? `<b>${esc(nameOf(from))}:</b> ${esc(text)}` : html;
    if (color) row.style.setProperty('--c', color);
    $('news').append(row);
    while ($('news').children.length > (innerWidth < 800 ? 3 : 5)) $('news').firstChild.remove();
    setTimeout(() => row.remove(), 9000);
    if (from && from !== S.room.you && tab !== 'chat') unread = true;
  }
  let flashed = -1e9;
  function flash() { // for everyone, but never twice within two seconds
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || performance.now() - flashed < 2000) return;
    flashed = performance.now();
    $('flash').hidden = false;
    setTimeout(() => { $('flash').hidden = true; }, 700);
  }
  function news(m) {
    if (m.news === 'missile' && !m.landed) { // show the flight first, then tell what happened
      const flight = { color: S.land[m.to] === undefined ? null : colorOf(S.land[m.to]) };
      inFlight.set(m.to, flight); // the country keeps its old colour until the missile lands
      return WorldMap.launch(m.from, m.to, m.by === S.room.you, () => {
        if (inFlight.get(m.to) === flight) inFlight.delete(m.to);
        if (S.room.phase === 'lobby') return;
        flash();
        drawMap(); // changes behind the flash
        news({ ...m, landed: true });
      });
    }
    if (m.news === 'missile') {
      if (m.owner === S.room.you) notice({ icon: Pieces.image('icbm'), land: m.to, button: 'Show', text: `${nameOf(m.by)} annexed ${country(m.to).name} with an ICBM.${S.me?.tech.shield ? '' : ' Absolute missile defence makes you immune.'}` });
    }
    if (m.news === 'armed' && m.key === 'missiles' && m.by !== S.room.you && S.me && !S.me.tech.shield && !alliedWith(m.by)) notice({ icon: Pieces.image('icbm'), tab: 'research', button: 'Research', text: `${nameOf(m.by)} now has ICBMs. Absolute missile defence makes you immune.` });
    const place = (id) => esc(country(id).name), who = (id) => `<b>${esc(nameOf(id))}</b>`, against = m.owner !== null && m.owner !== undefined ? ` from ${who(m.owner)}` : '';
    const text = {
      captured: () => `${who(m.by)} ${m.owner < 0 ? 'freed' : 'took'} ${place(m.to)}${against}${m.share ? `, with ${Math.round(m.share * 100)}% of their money, manpower and forces` : ''}`,
      invasion: () => `Incoming ${m.kinds.map((k) => THREATS[k]).join(' and ')}`,
      landed: () => `${who(m.by)} landed in ${place(m.to)}`,
      wave: () => `${who(m.invader)} were wiped out, but more are on their way`,
      beaten: () => `${who(m.invader)} have been wiped out${m.by ? `. ${who(m.by)} dealt the last blow` : ''}`,
      held: () => `${place(m.to)} ${{ repelled: 'beat back', countered: 'destroyed', wiped: 'lost its defences stopping' }[m.how]} the ${esc(nameOf(m.invader).toLowerCase())}`,
      missile: () => `${who(m.by)} annexed ${place(m.to)}${against} with an ICBM. Fallout hurts all of ${country(m.to).continent}`,
      armed: () => `${who(m.by)} ${m.key === 'missiles' ? 'now has ICBMs' : 'is now immune to ICBMs'}`,
      repelled: () => `${place(m.to)} beat back ${who(m.by)}`,
      countered: () => `${place(m.to)}'s defences destroyed ${who(m.by)}'s level ${m.level} ${S.rules.units[m.force].name.toLowerCase()}`,
      wiped: () => `${who(m.by)}'s level ${m.level} ${S.rules.units[m.force].name.toLowerCase()} and the defences of ${place(m.to)} wiped each other out`,
      strike: () => `${who(m.by)} bombed ${place(m.to)}, destroying ${Math.round(m.hit * 100)}% of its defence`,
      out: () => `${who(m.player)} has been knocked out${m.by ? ` by ${who(m.by)}` : ''}`,
      trade: () => `${who(m.by)} and ${who(m.with)} signed a trade deal`,
      alliance: () => `${who(m.by)} and ${who(m.with)} are now allies`,
      dealBroken: () => `${who(m.by)} broke the trade deal with ${who(m.with)}`,
      left: () => `${who(m.by)} left their alliance`,
      shared: () => `${who(m.by)} shared medicine with ${who(m.with)}`,
      outbreak: () => `<span class="plague">${esc(m.strain)} has broken out in ${place(m.at)}. ${m.by ? `It came from ${who(m.by)}'s lab.` : 'Nobody knows where it came from.'}</span>`,
      researched: () => !['missiles', 'shield'].includes(m.key) && `Research finished: ${S.rules.research[m.key].name} level ${m.level}`,
      blocked: () => `The disease found nobody to infect in ${place(m.to)}: they have the medicine.`,
    }[m.news];
    const line = text && text();
    if (line) say(line, m.news === 'outbreak' ? '#c98bff' : m.by ? colorOf(m.by) : null);
  }
  function status(text, stay) {
    clearTimeout(statusTimer);
    $('status').textContent = text;
    $('status').hidden = !text;
    if (text && !stay) statusTimer = setTimeout(() => { $('status').hidden = true; }, 3500);
  }

  // ---------- input ----------
  const order = (what, data = {}) => Net.send({ type: 'order', order: { do: what, ...data } });
  function lookAt(id) {
    looking = id;
    look = null;
    WorldMap.select(id);
    Net.send({ type: 'look', id });
  }
  WorldMap.clock = time;
  WorldMap.onTap = (id) => {
    if (!S.room) return;
    if (!id) { if (tab === 'country') tab = null; lookAt(null); return drawPanel(true); }
    lookAt(id);
    if (tab !== 'lab') tab = 'country'; // in the lab, a tap chooses the target
    drawPanel(true);
  };
  // Asks inside the page: the browser's own pop-up would end full screen.
  function ask(text, yes, then) {
    const box = $('ask');
    box.querySelector('p').textContent = text;
    box.querySelector('[value=yes]').textContent = yes;
    box.returnValue = '';
    box.onclose = () => { if (box.returnValue === 'yes') then(); };
    box.showModal();
  }
  function goHome() {
    try { sessionStorage.removeItem('empiresName'); } catch { /* storage is optional */ }
    location.href = '/';
  }
  const ACTIONS = {
    home: () => { if (playing()) ask('Leave this match? Your empire carries on, and you can come back from this tab.', 'Leave', goHome); else goHome(); },
    pick: (d) => Net.send({ type: 'pick', id: d.id }),
    minutes: (d) => Net.send({ type: 'minutes', minutes: +d.m }),
    dev: () => Net.send({ type: 'dev', on: !S.room.dev }),
    finish: () => ask('End this match for everyone?', 'End match', () => Net.send({ type: 'end' })),
    graph: () => Graph.open(S.history, { money, clock, esc, colorOf, nameOf, you: S.room.you, place: (id) => country(id).name }),
    invade: (d) => Net.send({ type: 'invade', kinds: d.kinds.split(' ') }),
    start: () => Net.send({ type: 'start' }),
    lobby: () => Net.send({ type: 'lobby' }),
    tab: (d) => { tab = d.tab; },
    show: (d) => { lookAt(d.id); WorldMap.show(d.id); },
    share: (d) => { share = +d.v; },
    attack: (d) => {
      const owner = S.land[looking], plan = { type: d.type, to: looking, share };
      if (owner !== undefined && tradingWith(owner)) ask('This breaks your trade deal. Attack anyway?', 'Attack', () => order('attack', plan));
      else order('attack', plan);
    },
    missile: () => order('missile'),
    launch: () => {
      const to = looking, owner = S.land[to];
      ask(`Launch an ICBM at ${country(to).name}?${owner !== undefined && tradingWith(owner) ? ' This breaks your trade deal.' : ''}`, 'Launch', () => order('launch', { to }));
    },
    industry: () => order('industry'),
    research: (d) => order('research', { key: d.key }),
    fortify: (d) => order('fortify', { at: d.id }),
    build: (d) => order('build', { type: d.type, count: +d.n }),
    medicine: (d) => order('medicine', { type: d.type }),
    cure: (d) => order('share', { type: d.type, to: +d.id }),
    type: (d) => { design.type = d.type; },
    trait: (d) => { design[d.key] = Math.max(0, design[d.key] + +d.by); },
    release: () => order('release', { ...design, to: looking }),
    offer: (d) => order('offer', { kind: d.kind, to: +d.id }),
    accept: (d) => order('accept', { kind: d.kind, from: +d.id }),
    decline: (d) => order('decline', { kind: d.kind, from: +d.id }),
    end: (d) => { const deal = { kind: d.kind, with: +d.id }; ask(d.kind === 'trade' ? `End this trade deal? It costs ${S.rules.breakFine * 100}% of your money.` : 'Leave the alliance?', d.kind === 'trade' ? 'End trade' : 'Leave', () => order('end', deal)); },
  };
  $('panel-body').addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (!b || b.disabled) return;
    ACTIONS[b.dataset.do](b.dataset);
    drawPanel(true);
  });
  function openTab(name) {
    tab = tab === name ? null : name;
    if (tab === 'chat') unread = false;
    draw();
    drawPanel(true);
  }
  $('tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) openTab(b.dataset.tab); };
  $('panel-close').onclick = () => { if (tab === 'country') lookAt(null); tab = null; drawPanel(true); };
  $('chat-form').onsubmit = (e) => {
    e.preventDefault();
    const text = $('chat-text').value.trim();
    if (text) Net.send({ type: 'chat', text });
    $('chat-text').value = '';
  };
  document.querySelector('#join .home').onclick = () => { location.href = '/'; };

  // ---------- from the server ----------
  function receive(m) {
    switch (m.type) {
      case 'rules': S.rules = m; break;
      case 'room': {
        const before = S.room?.phase;
        S.room = m;
        if (m.phase === 'lobby' && before !== 'lobby') { S.tick = S.me = S.history = null; Graph.close(); S.land = {}; warned.clear(); notices.length = 0; inFlight.clear(); tab = null; if (before) lookAt(null); }
        if (m.phase === 'playing' && before !== 'playing') { // also after a refresh
          tab = null;
          lookAt(null);
          const mine = person(m.you).playing && person(m.you).pick;
          if (mine) WorldMap.show(mine);
        }
        if (m.phase === 'over' && before === 'playing') tab = null;
        if (looking) Net.send({ type: 'look', id: looking });
        break;
      }
      case 'land': S.land = m.land; break;
      case 'history': S.history = m; break;
      case 'tick': S.tick = m; S.at = performance.now(); break;
      case 'me': S.me = m; if (m.look) look = m.look; break;
      case 'look': look = m.look; break;
      case 'news': return news(m);
      case 'chat': return say(esc(m.text), m.from && colorOf(m.from), m.from, m.text);
      case 'problem': return status(m.text);
    }
    if (m.type !== 'rules') { drawMap(); draw(); }
  }
  return { receive, status, state: S };
})();
