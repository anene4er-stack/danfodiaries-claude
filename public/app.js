// 7 Laws App web page: one tab per law, an assessment form and a reflection box.
// Everything from the server or the user is inserted as text, never as HTML.

// Native builds use the live HTTPS API while the browser keeps same-origin requests.
const IS_NATIVE_APP = Boolean(window.Capacitor?.isNativePlatform?.());
if (IS_NATIVE_APP) document.documentElement.classList.add('native-mobile');
const API_ORIGIN = IS_NATIVE_APP ? 'https://7laws.app' : '';
const apiUrl = (path) => `${API_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`;
// App stores don't allow selling Pro through the web's Stripe checkout, so the native app shows
// no prices or subscribe buttons until store purchases are built.
const NATIVE_NO_PURCHASE = 'Pro isn’t available to buy in the app yet.';
// Where to sign in: the website has the sign-in box at the top; the app has it on the Profile tab.
const SIGN_IN_AT = IS_NATIVE_APP ? 'on the Profile tab' : 'at the top of the page';

// ---------- DOM helpers ----------

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') value = v;
    else if (k === 'checked') el.checked = true;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  if (value !== undefined) el.value = String(value);
  return el;
}

const range = (min, max) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

// A labelled field. Help text (a string or a list of lines) sits between the label and
// the field, in plain words, so people know what a question means before answering it.
let fieldSeq = 0;
function field(label, control, help) {
  const lines = [help].flat(Infinity).filter(Boolean);
  if (!lines.length) return h('label', {}, label, control);
  const id = `field-${++fieldSeq}`;
  control.id = id;
  control.setAttribute('aria-describedby', `${id}-help`);
  return h('div', { class: 'field' },
    h('label', { for: id }, label),
    h('span', { class: 'help', id: `${id}-help` }, lines.map((l) => h('span', {}, l))),
    control);
}
// "1 = low end" and "5 = high end" on their own lines, so a number on a scale has a meaning.
const scaleLine = (min, max, scale) => (scale ? [`${min} = ${scale[0]}`, `${max} = ${scale[1]}`] : null);

// Each control returns { el, get }.
function rating(label, value, { min = 1, max = 5, help, scale } = {}) {
  const sel = h('select', { value }, range(min, max).map((n) => h('option', { value: n }, n)));
  return { el: field(label, sel, [help, scaleLine(min, max, scale)]), get: () => Number(sel.value) };
}
function choice(label, options, value, help) {
  const sel = h('select', { value }, options.map(([v, t]) => h('option', { value: v }, t)));
  return { el: field(label, sel, help), get: () => (sel.value === '' ? undefined : sel.value) };
}
function yesNo(label, value, help) {
  // value: true | false | undefined (skip)
  const sel = h(
    'select',
    { value: value === undefined ? '' : value ? 'yes' : 'no' },
    h('option', { value: '' }, '— skip —'),
    h('option', { value: 'yes' }, 'Yes'),
    h('option', { value: 'no' }, 'No'),
  );
  return { el: field(label, sel, help), get: () => (sel.value === '' ? undefined : sel.value === 'yes') };
}
function number(label, value, { min = 0, max, step = 1, optional = false, help } = {}) {
  const input = h('input', { type: 'number', min, max, step, value: value ?? '', placeholder: optional ? 'optional' : undefined });
  return { el: field(label, input, help), get: () => (input.value === '' ? undefined : Number(input.value)) };
}
function text(label, value, placeholder, help) {
  const input = h('input', { type: 'text', value: value ?? '', placeholder, maxlength: 100 });
  return { el: field(label, input, help), get: () => input.value };
}
// items: [id, name, description?]
function checkboxes(label, items, checkedIds = [], intro) {
  const boxes = items.map(([id, name, desc]) => ({ id, box: h('input', { type: 'checkbox', checked: checkedIds.includes(id) }), name, desc }));
  return {
    el: h('fieldset', {}, h('legend', {}, label), intro ? h('p', { class: 'hint' }, intro) : '',
      h('div', { class: 'grid' }, boxes.map((b) => h('label', { class: 'inline' }, b.box,
        h('span', {}, b.name, b.desc ? h('span', { class: 'help' }, b.desc) : null))))),
    get: () => boxes.filter((b) => b.box.checked).map((b) => b.id),
  };
}
// A short explanation shown at the top of a group of questions: one paragraph per line.
// A short term before a colon ("Resources: ...") is shown in bold, like a glossary.
const hints = (...lines) => lines.flat().filter(Boolean).map((l) => {
  const m = /^([^:.]{1,25}): (.*)$/.exec(l);
  return h('p', { class: 'hint' }, m ? [h('strong', {}, `${m[1]}:`), ` ${m[2]}`] : l);
});
// An optional group: a checkbox that switches a set of controls on or off.
function optionalGroup(legend, on, controls, { intro, extra = [] } = {}) {
  const toggle = h('input', { type: 'checkbox', checked: on });
  const body = h('div', {}, hints(intro), h('div', { class: 'grid' }, controls.map((c) => c.el)), extra);
  const sync = () => { body.hidden = !toggle.checked; };
  toggle.addEventListener('change', sync);
  sync();
  return { el: h('fieldset', {}, h('legend', {}, h('label', { class: 'inline' }, toggle, legend)), body), on: () => toggle.checked };
}
// A list of rows the user can add to and remove from.
function repeater(legend, items, makeRow, blank, { max = 20, intro } = {}) {
  const rows = [];
  const list = h('div');
  const add = (item) => {
    if (rows.length >= max) return;
    const row = makeRow(item);
    const remove = h('button', { type: 'button', class: 'small', 'aria-label': 'Remove' }, 'Remove');
    const el = h('div', { class: 'row' }, row.controls.map((c) => c.el), remove);
    const entry = { el, get: row.get };
    remove.addEventListener('click', () => { rows.splice(rows.indexOf(entry), 1); el.remove(); });
    rows.push(entry);
    list.append(el);
  };
  items.forEach(add);
  const addBtn = h('button', { type: 'button', class: 'small', onclick: () => add(blank()) }, '+ Add');
  return { el: h('fieldset', {}, h('legend', {}, legend), hints(intro), list, addBtn), get: () => rows.map((r) => r.get()) };
}
// Drop keys whose value is undefined, and return undefined for an empty object.
function compact(obj) {
  const out = Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
  return Object.keys(out).length ? out : undefined;
}

// ---------- The seven laws ----------

const LAWS = [
  {
    id: 'correspondence',
    build(fw) {
      const defaults = {
        organization: { culture: [5, 4], standards: [5, 2], indoc: [3, 3], upkeep: [2, 4] },
      };
      const guide = fw.law.howToRate ?? {};
      const levelsBox = h('div');
      let levelControls = [];
      const renderLevels = (systemId) => {
        const sys = fw.systems[systemId];
        levelControls = sys.levels.map((l) => {
          const [a, b] = defaults[systemId]?.[l.id] ?? [3, 3];
          const above = rating(`${l.above} (Above: the principle)`, a, { help: l.aboveMeans, scale: l.aboveScale });
          const below = rating(`${l.below} (Below: the practice)`, b, { help: l.belowMeans, scale: l.belowScale });
          return {
            id: l.id, above, below,
            el: h('div', { class: 'level' },
              h('p', { class: 'level-title' }, `${l.level}. ${l.above} → ${l.below}`),
              l.insight ? h('p', { class: 'hint' }, l.insight) : '',
              h('div', { class: 'grid' }, above.el, below.el)),
          };
        });
        levelsBox.replaceChildren(
          h('fieldset', {}, h('legend', {}, sys.name),
            hints(sys.description, guide.above, guide.below, guide.scale),
            levelControls.map((c) => c.el)),
        );
      };
      const system = choice('Which system are you checking?', Object.values(fw.systems).map((s) => [s.id, s.name]), 'organization',
        'Organizational: your business, team or group. Nature to Self: the same check, using patterns from nature as the principles.');
      system.el.querySelector('select').addEventListener('change', (e) => renderLevels(e.target.value));
      renderLevels('organization');
      const checks = fw.healthChecklist.map((c, i) => ({
        id: c.id,
        ctl: rating(c.name, [3, 4, 2][i], { help: c.question, scale: [c.symptom, c.healthy] }),
      }));
      const checklist = optionalGroup('Include the health checklist for the Below', true, checks.map((c) => c.ctl),
        { intro: 'Three quick checks on how healthy the day-to-day side (the Below) is.' });
      return {
        el: [system.el, levelsBox, checklist.el],
        collect: () => ({
          system: system.get(),
          levels: Object.fromEntries(levelControls.map((c) => [c.id, { above: c.above.get(), below: c.below.get() }])),
          checklist: checklist.on() ? Object.fromEntries(checks.map((c) => [c.id, c.ctl.get()])) : undefined,
        }),
      };
    },
    headline: (r) => [
      `Alignment: ${r.alignment}%`,
      r.verdict,
      `Weakest level: ${r.weakestLevel.above} → ${r.weakestLevel.below} (${r.weakestLevel.status})`,
    ],
  },
  {
    id: 'proportionality',
    build() {
      const c = {
        depth: rating('Depth: quality of your seed', 5, {
          help: 'Your seed is what you offer: a skill, product, service or piece of work. How good is it?',
          scale: ['rough and untested', 'excellent and proven'] }),
        nexus: rating('Nexus: integrity of your intent', 4, {
          help: 'How clear and true is the purpose behind it, and do you stick to it?',
          scale: ['unclear, or only for a quick win', 'a clear purpose you keep to'] }),
        reach: rating('Reach', 2, {
          help: 'How many people, markets or problems see what you offer?',
          scale: ['a handful of people', 'very many, in many places'] }),
        diversity: rating('Diversity', 3, {
          help: 'How many different kinds of seed are you planting at once (for example writing, consulting and a course)?',
          scale: ['just one', 'a wide mix'] }),
        availability: rating('Availability', 2, {
          help: 'How long is your seed active? Work you must be present for stops when you stop; a book, video or online shop keeps working.',
          scale: ['only while I am working', 'around the clock, without me'] }),
      };
      const awake = yesNo('Is your seed active only while you are awake?', true,
        'Yes if it earns or helps only while you are there, such as hourly work or live sessions.');
      const loss = choice('If your primary source disappeared tomorrow…', [['', '— skip —'], ['total-collapse', 'Total collapse'], ['major-setback', 'Major setback'], ['minor-setback', 'Minor setback']], 'total-collapse',
        'Your main source of income, clients or results.');
      return {
        el: [
          h('fieldset', {}, h('legend', {}, 'Rate each from 1 (low) to 5 (high)'), h('div', { class: 'grid' }, Object.values(c).map((x) => x.el))),
          h('fieldset', {}, h('legend', {}, 'Nexus Questions (optional)'), hints('Two quick tests of how exposed you are if one thing stops.'), h('div', { class: 'grid' }, awake.el, loss.el)),
        ],
        collect: () => ({
          ...Object.fromEntries(Object.entries(c).map(([k, x]) => [k, x.get()])),
          tests: compact({ activeOnlyWhenAwake: awake.get(), primarySourceLoss: loss.get() }),
        }),
      };
    },
    headline: (r) => [
      `Diagnosis: ${r.diagnosis.name}. ${r.diagnosis.summary}`,
      `Surface area: ${r.surfaceArea.percent}% (${r.surfaceArea.field})`,
      `Weakest dimension: ${r.weakestDimension.name}`,
    ],
  },
  {
    id: 'cultivation',
    build(fw) {
      const fields = repeater(
        'Your fields: talents, relationships and projects',
        [
          { name: 'Writing', effort: 'cultivate', returns: 'none' },
          { name: 'Guitar', effort: 'neglect', returns: 'none' },
          { name: 'Family', effort: 'cultivate', returns: 'massive' },
        ],
        (f) => {
          const name = text('Field', f.name, 'e.g. Writing');
          const effort = choice('Effort', [['cultivate', 'Cultivating'], ['neglect', 'Neglecting'], ['shortcut', 'Shortcut (no work)']], f.effort);
          const returns = choice('Returns so far', [['none', 'None yet'], ['growing', 'Growing'], ['massive', 'Massive']], f.returns);
          return { controls: [name, effort, returns], get: () => ({ name: name.get(), effort: effort.get(), returns: returns.get() }) };
        },
        () => ({ name: '', effort: 'cultivate', returns: 'none' }),
        { intro: [
          'A field is anything you could grow: a talent, a relationship, a business or a project.',
          'Effort: Cultivating means steady, regular work on it. Neglecting means little or no attention. Shortcut means hoping for results without doing the work.',
          'Returns so far: what it has given back to you, in money, skill, joy or support.',
        ] },
      );
      const reinvest = choice('What you do with the harvest', [['', '— skip —'], ['consume', 'Consume it (Survival)'], ['seeds', 'Reinvest in better seeds (Growth)'], ['soil', 'Reinvest in better soil (Mastery)']], 'consume',
        'The harvest is what your work brings in. Better seeds means improving your skills or offer. Better soil means building the tools, systems and surroundings that help everything grow.');
      const container = yesNo('Would your systems break if the input grew 10x?', true,
        'If your customers, requests or opportunities grew ten times overnight, would your time, tools and processes cope?');
      const leverage = checkboxes('Force multipliers you use (leave all unchecked if none)',
        fw.forceMultipliers.leverage.map((l) => [l.id, l.name, l.description]),
        [], 'Things that let the same effort reach more fields.');
      return {
        el: [fields.el, h('div', { class: 'grid' }, reinvest.el, container.el), leverage.el],
        collect: () => ({ fields: fields.get(), reinvestment: reinvest.get(), containerBreaksAt10x: container.get(), leverage: leverage.get() }),
      };
    },
    headline: (r) => [
      `Profile: ${r.profile.name}. ${r.profile.summary}`,
      `Cultivation rate: ${r.cultivationRate}%`,
      `In a box: ${r.boxes.join(', ') || 'none'}`,
    ],
  },
  {
    id: 'compensation',
    build() {
      const c = {
        seedQuality: rating('Seed quality (1–5)', 4, {
          help: 'How good is each attempt?',
          scale: ['rushed or generic', 'carefully made for the person receiving it'] }),
        seedsPerWeek: number('Seeds sown this cycle', 20, { max: 100000, help: 'How many attempts you made in this cycle.' }),
        germinating: number('How many got a response', 1, { max: 100000, help: 'How many of those attempts got any reply or interest.' }),
        targetHarvests: number('Target harvests', 5, { min: 1, max: 100000, help: 'How many results you want from one cycle, for example 5 new clients.' }),
        stewardship: rating('Stewardship (0–5)', 2, { min: 0, max: 5,
          help: 'How well you look after what you already have: follow-ups, records, money and relationships. 3 means you keep it as it is.',
          scale: ['it is wasted or lost', 'it is protected and multiplied'] }),
        cycleComplete: choice('Has the cycle had time to mature?', [['yes', 'Yes'], ['no', 'No, still in the Lag Phase']], 'yes',
          'The Lag Phase is the waiting time between sowing and seeing results. If it is too soon to judge, choose No.'),
      };
      const weeds = yesNo('Do you weed out fields that are not germinating?', true,
        'Do you stop spending effort where nothing is growing, even after a fair try?');
      const reinvests = yesNo('Do you reinvest part of each win?', false,
        'For example, putting part of each sale back into training, tools or savings.');
      const governance = choice('Governance', [['', '— skip —'], ['reacting', 'Reacting: putting out fires'], ['setting-terms', 'Setting the terms']], 'reacting',
        'Who runs your days? Reacting: urgent problems decide for you. Setting the terms: you decide the priorities and the limits.');
      const gratitude = yesNo('Do you receive with gratitude?', true,
        'When something good comes, do you accept and acknowledge it, rather than brushing it off?');
      return {
        el: [
          h('fieldset', {}, h('legend', {}, 'One cycle (for example, one week)'),
            hints('A seed is any attempt to get a result: a pitch, an application, a post, an offer or a call. A harvest is a result you want, such as a sale or a new client.'),
            h('div', { class: 'grid' }, Object.values(c).map((x) => x.el))),
          h('fieldset', {}, h('legend', {}, 'Stewardship Audit and Flow (optional)'), h('div', { class: 'grid' }, weeds.el, reinvests.el, governance.el, gratitude.el)),
        ],
        collect: () => ({
          ...Object.fromEntries(Object.entries(c).map(([k, x]) => [k, x.get()])),
          cycleComplete: c.cycleComplete.get() === 'yes',
          audit: compact({ weedsLowYield: weeds.get(), reinvestsHarvest: reinvests.get(), governance: governance.get() }),
          receivesWithGratitude: gratitude.get(),
        }),
      };
    },
    headline: (r) => [
      `Harvest index: ${r.harvest.index} (${r.harvest.quality} × ${r.harvest.volume} × ${r.harvest.stewardshipFactor})`,
      r.volume.germinationRate === null
        ? 'Nothing was sown this cycle.'
        : `Germination: ${r.volume.germinationRate}%${r.volume.seedsNeeded ? `; seeds needed for your target: ${r.volume.seedsNeeded}` : ''}`,
      `Verdict: ${r.calibration.summary}`,
    ],
  },
  {
    id: 'reciprocity',
    build() {
      const rels = repeater(
        'Relationships and teams: what you offer (1–5) and what comes back (1–5)',
        [
          { name: 'Team', environment: 4, appreciation: 2, resources: 3, received: 2 },
          { name: 'Partner', environment: 4, appreciation: 2, resources: 5, received: 3, gratitude: false },
          { name: 'Mentor', environment: 3, appreciation: 3, resources: 2, received: 5, measureMatches: true },
        ],
        (r) => {
          const ctl = {
            name: text('Name', r.name, 'e.g. Team'),
            environment: rating('Environment', r.environment),
            appreciation: rating('Appreciation', r.appreciation),
            resources: rating('Resources', r.resources),
            received: rating('Received', r.received),
            measureMatches: yesNo('Fair measure?', r.measureMatches),
            gratitude: yesNo('Gratitude?', r.gratitude),
          };
          return {
            controls: Object.values(ctl),
            get: () => ({
              name: ctl.name.get(),
              offered: { environment: ctl.environment.get(), appreciation: ctl.appreciation.get(), resources: ctl.resources.get() },
              received: ctl.received.get(),
              measureMatches: ctl.measureMatches.get(),
              gratitude: ctl.gratitude.get(),
            }),
          };
        },
        () => ({ name: '', environment: 3, appreciation: 3, resources: 3, received: 3 }),
        { intro: [
          'Add the people and groups in your life or work. Rate what you give them from 1 (very little) to 5 (a great deal):',
          'Environment: the conditions they need to do their best work, such as safety, calm and clear expectations.',
          'Appreciation: whether they know their effort is seen and valued.',
          'Resources: the time, money, training or access you give them.',
          'Received: how much comes back to you from them, from 1 (very little) to 5 (a great deal).',
          'Fair measure?: would you accept being judged by the same standard you use on them?',
          'Gratitude?: do you thank them for what you receive?',
        ] },
      );
      const peak = yesNo('Are you in a Peak season right now?', true,
        'A Peak is a time of high energy, attention and results, when it is easy to forget the people who helped you get there.');
      return {
        el: [rels.el, peak.el],
        collect: () => ({ relationships: rels.get(), inPeak: peak.get() }),
      };
    },
    headline: (r) => [
      `You offer ${r.mirror.averageOffered}/5 on average and receive ${r.mirror.averageReceived}/5`,
      r.mirror.pattern ? `The Mirror: ${r.mirror.pattern.name} is your lowest offer in ${r.mirror.pattern.count} of ${r.mirror.pattern.of} relationships.` : 'The Mirror: no repeating pattern.',
      r.relationships.map((x) => `${x.name}: ${x.status}`).join(' · '),
    ],
  },
  {
    id: 'rhythm',
    build(fw) {
      let mode = 'signals';
      const season = choice('Season', fw.seasons.map((s) => [s.id, `${s.name} (${s.stage})`]), 'peak',
        'Peak: high energy and results. Descending: energy fading as things finish. Valley: low energy, rest and quiet. Ascending: energy returning and new growth.');
      const momentum = rating('Momentum (1–5)', 4, {
        help: 'How much energy, progress and results you have right now, in work or life.',
        scale: ['stalled', 'everything is moving'] });
      const trend = choice('Momentum is…', [['rising', 'Rising'], ['steady', 'Steady'], ['falling', 'Falling']], 'falling',
        'Compared with a month or two ago. Momentum 3 holding steady fits more than one season; if that is you, choose “I know my season” above.');
      const seasonBox = h('div', { class: 'grid' }, season.el);
      const signalBox = h('div', { class: 'grid' }, momentum.el, trend.el);
      const modeBtns = [['signals', 'Diagnose my season'], ['season', 'I know my season']].map(([id, label]) =>
        h('button', { type: 'button', 'aria-pressed': String(id === mode), onclick: () => setMode(id) }, label));
      const setMode = (m) => {
        mode = m;
        modeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(['signals', 'season'][i] === m)));
        seasonBox.hidden = m !== 'season';
        signalBox.hidden = m !== 'signals';
      };
      setMode(mode);
      const activity = choice('What you are doing right now', fw.activities.map((a) => [a.id, a.name]), 'pushing',
        'Pick what most of your time and energy is going into. The app checks whether it suits your season.');
      const values = rating('How much are you acting from your core values? (1–5)', 3, {
        scale: ['mostly reacting to pressure', 'guided by what matters most to me'] });
      const routine = yesNo('Kept your routine regardless of the season?', true,
        'Your core daily habits, such as sleep, exercise, prayer or practice, kept in good times and bad.');
      const frequency = optionalGroup('Check my Frequency', true, [values, routine],
        { intro: 'Your frequency is the steady part of you that should not change with the seasons.' });
      const attachments = repeater(
        'Attachments: people, places, habits and projects you are tied to (optional)',
        [
          { name: 'Side project', trend: 'falling', wouldCollapseWithIt: false },
          { name: 'Writing group', trend: 'rising' },
        ],
        (a) => {
          const name = text('Attachment', a.name, 'e.g. Old job');
          const t = choice('Trend', [['rising', 'Rising'], ['stable', 'Stable'], ['falling', 'Falling']], a.trend);
          const collapse = yesNo('Would you fall with it?', a.wouldCollapseWithIt);
          return { controls: [name, t, collapse], get: () => ({ name: name.get(), trend: t.get(), wouldCollapseWithIt: collapse.get() }) };
        },
        () => ({ name: '', trend: 'stable' }),
        { intro: 'Trend: is this attachment growing (Rising), holding (Stable) or declining (Falling)? Would you fall with it?: if it went down, would your own work or life go down with it?' },
      );
      const months = number('Months in this season', undefined, { max: 60, optional: true,
        help: 'Roughly how long you have been in your current season.' });
      return {
        el: [h('div', { class: 'mode' }, modeBtns), seasonBox, signalBox, activity.el, frequency.el, attachments.el, months.el],
        // Medium, steady momentum fits more than one season: offer to name the season instead.
        explainError: (message) => {
          if (mode !== 'signals' || !/more than one season/.test(message)) return null;
          const box = h('div', { class: 'notice' },
            h('p', {}, h('strong', {}, 'The app cannot tell your season from these answers. '),
              'Middle momentum (3) that is neither rising nor falling could be a pause on the way up (Ascending) or on the way down (Descending). ',
              'Pick the season that feels closest, or change Momentum or its trend if one of them is not quite right.'),
            h('button', { type: 'button', class: 'small', onclick: () => {
              setMode('season');
              season.el.querySelector('select').focus();
              box.remove();
            } }, 'Choose my season'));
          return box;
        },
        collect: () => ({
          season: mode === 'season' ? season.get() : undefined,
          signals: mode === 'signals' ? { momentum: momentum.get(), trend: trend.get() } : undefined,
          activity: activity.get(),
          frequency: frequency.on() ? compact({ actingFromValues: values.get(), keptRoutine: routine.get() }) : undefined,
          attachments: attachments.get(),
          monthsInSeason: months.get(),
        }),
      };
    },
    headline: (r) => [
      `Season: ${r.season.name} (${r.season.stage}), ${r.season.source}`,
      `Alignment: ${r.alignment.status}${r.alignment.trap ? `: ${r.alignment.trap}` : ''}`,
      `Master thought: “${r.season.masterThought}”`,
    ],
  },
  {
    id: 'polarity',
    build(fw) {
      const scale = choice('Scale', fw.scales.map((s) => [s.id, `${s.low} → ${s.high}`]), 'anxiety-excitement',
        'Each scale joins two opposites that are the same energy at different strengths, like anxiety and excitement. Pick the one that fits what you feel.');
      const position = choice('Where are you on it?', [
        ['1', '1: at the low pole'], ['2', '2: leaning low'], ['3', '3: midpoint'], ['4', '4: leaning high'], ['5', '5: at the high pole'],
      ], '2', 'Where you are today: 1 is fully at the first word, 5 is fully at the second.');
      const signal = number('Hours on signal (your priorities)', 3, { max: 24, step: 0.5,
        help: 'Time on a typical day spent on what truly moves your goals forward.' });
      const noise = number('Hours on noise', 4, { max: 24, step: 0.5,
        help: 'Time on distractions, busywork and scrolling. Signal and noise together cannot be more than 24.' });
      const loops = number('Open loops', 5, { max: 500,
        help: 'Anything you started but have not finished or scheduled. Each one quietly drains your attention.' });
      const leaks = checkboxes('Leaks', fw.attention.leaks.map((l) => [l.id, l.name]), ['notifications'],
        'Tick what drains your attention most.');
      const attention = optionalGroup('Audit my attention', true, [signal, noise, loops], { extra: [leaks.el] });
      const trait = text('A trait in someone else', 'confidence', undefined,
        'A quality in another person that you react to strongly, such as confidence, laziness or arrogance.');
      const reaction = choice('Your reaction', [['irritation', 'It irritates me'], ['admiration', 'I admire it'], ['envy', 'I envy it']], 'admiration');
      const pattern = choice('Do you react this way to many people?', [['no', 'No'], ['yes', 'Yes']], 'no',
        'If the same reaction comes up with many different people, the common factor may be how you see things.');
      const mirror = optionalGroup('Look in the Mirror', true, [trait, reaction, pattern],
        { intro: 'What we notice strongly in others often says something about ourselves.' });
      const talk = h('textarea', { placeholder: 'How have you been talking to yourself? (optional)', maxlength: 2000 }, 'I have to give this talk and I am so nervous.');
      return {
        el: [h('div', { class: 'grid' }, scale.el, position.el), attention.el, mirror.el, field('Self-talk (the Agency Audit)', talk, 'Write a few lines in the way you have been speaking to yourself. The app spots phrases like "I have to" and suggests a stronger way to say them.')],
        collect: () => ({
          scale: scale.get(),
          position: Number(position.get()),
          attention: attention.on() ? compact({ signalHours: signal.get(), noiseHours: noise.get(), openLoops: loops.get(), leaks: leaks.get() }) : undefined,
          mirror: mirror.on() ? { trait: trait.get(), reaction: reaction.get(), pattern: pattern.get() === 'yes' } : undefined,
          selfTalk: talk.value.trim() ? talk.value : undefined,
        }),
      };
    },
    headline: (r) => [
      `${r.location.label}: ${r.scale.low} → ${r.scale.high}`,
      r.attention ? `Attention: ${r.attention.status}${r.attention.signalShare === null ? '' : ` (${r.attention.signalShare}% on signal)`}` : null,
      r.language?.length ? `Self-talk: ${r.language.map((f) => `“${f.found}” → “${f.suggestion}”`).join('; ')}` : null,
    ].filter(Boolean),
  },
];

// ---------- Rendering results ----------

// ---------- Usage counts (anonymous) ----------

// A random id kept in this browser, so return visits can be counted. It is not linked
// to an account, and events carry only the event name and which law or page it was.
const VISITOR_KEY = 'dd-visitor';
function visitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(VISITOR_KEY, id); }
    return id;
  } catch { return null; }
}
function track(event, props = {}) {
  const id = visitorId();
  if (!id) return;
  try {
    fetch(apiUrl('/api/events'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, visitorId: id, props }),
      keepalive: true,
    }).catch(() => {});
  } catch { /* counting must never break the page */ }
}

// ---------- Sign-in (shown only when the server has Supabase configured) ----------

const SESSION_KEY = 'dd-session';
let signInConfig = null;
let current = null; // { accessToken, refreshToken, expiresAt, email }
let notice = null; // a one-off message for the sign-in box
let noticeIsError = false;
let accountNote = null; // a one-off message shown under "Signed in as ..."

// ---------- Free and Pro ----------

// What this person can use, from GET /api/access: { tiers, plan, laws, reflections, freeLaws }.
// The server enforces the same rules; this only decides what the page shows as locked.
let access = null;
let accessKey;
const UPGRADE = 'Join Pro to have access to all 7 laws and reflections.';
const canUse = (lawId) => !access || access.laws.includes(lawId);
const canReflect = () => !access || access.reflections;

async function refreshAccess() {
  try { access = await api('/api/access'); } catch { access = null; }
  markTabs();
  const key = JSON.stringify(access);
  if (key === accessKey) return;
  const first = accessKey === undefined;
  accessKey = key;
  route(first); // the first time shows the page; later, sign-in or a new plan redraws it
}

// Marks the laws that need Pro, for anyone who is not a Pro member yet.
function markTabs() {
  const showBadges = access?.tiers && access.plan !== 'pro';
  document.querySelectorAll('#tabs button[data-law]').forEach((button) => {
    button.querySelector('.pro-badge')?.remove();
    if (showBadges && !access.freeLaws.includes(button.dataset.id)) button.append(h('span', { class: 'pro-badge' }, 'Pro'));
  });
}

function goToSignIn() {
  if (IS_NATIVE_APP && location.hash !== '#profile') { focusSignIn = true; location.hash = 'profile'; return; }
  const input = document.querySelector('#account input[type="email"]');
  if (!input) return;
  input.scrollIntoView({ behavior: 'smooth', block: 'center' });
  input.focus({ preventScroll: true });
}

// Subscribe buttons that start Stripe checkout. Problems are shown in `statusLine`.
function checkoutButtons(statusLine) {
  const wrap = h('div', { class: 'billing-actions' });
  const go = async (plan) => {
    const buttons = wrap.querySelectorAll('button');
    buttons.forEach((button) => { button.disabled = true; });
    try {
      const result = await api('/api/billing/checkout', { plan });
      if (result.url) location.assign(result.url);
    } catch (error) {
      statusLine.className = 'error';
      statusLine.textContent = error.message;
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  };
  wrap.append(
    h('button', { type: 'button', class: 'small', onclick: () => go('monthly') }, 'Subscribe — $8/month'),
    h('button', { type: 'button', class: 'small', onclick: () => go('annual') }, 'Subscribe — $79/year'),
  );
  return wrap;
}

// Shown in place of an assessment or the reflection box that this person cannot use yet.
function lockedNotice(kind, lawId) {
  const signedOut = !current;
  if (kind === 'assessment' && signedOut && access?.freeLaws.includes(lawId)) {
    return h('div', { class: 'locked' },
      h('p', {}, h('strong', {}, 'Free with an account. '), 'Create a free account or sign in to use the Rhythm and Compensation assessments.'),
      h('button', { type: 'button', class: 'small', onclick: goToSignIn }, 'Sign in or create an account'));
  }
  const status = h('p', { class: 'hint' });
  const box = h('div', { class: 'locked' }, h('p', {}, h('strong', {}, 'Pro. '), UPGRADE));
  if (signedOut) {
    status.textContent = 'Free accounts include the Rhythm and Compensation assessments.';
    box.append(status, h('button', { type: 'button', class: 'small', onclick: goToSignIn }, 'Sign in or create an account'));
  } else if (IS_NATIVE_APP) {
    status.textContent = NATIVE_NO_PURCHASE;
    box.append(status);
  } else {
    status.textContent = 'Pro is $8 a month or $79 a year.';
    box.append(status, checkoutButtons(status));
  }
  return box;
}


function readSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch { return null; }
}
function writeSession(value) {
  current = value;
  try {
    if (value) sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* storage can be unavailable; the session then lasts until reload */ }
}

async function supabaseAuth(path, body) {
  const res = await fetch(`${signInConfig.supabaseUrl.replace(/\/+$/, '')}/auth/v1/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: signInConfig.supabaseAnonKey },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error_description || data.msg || data.message || 'Sign-in failed.');
  return data;
}

// Where Supabase's email links send people back to: this page, wherever it is hosted. In the
// iOS and Android apps it is the app's own link, which the phone opens in the app (registered in
// the native projects by scripts/mobile-app-links.mjs; the scheme is the app id). Supabase only
// follows an address that is allowed under Authentication → URL Configuration → Redirect URLs.
const APP_LINK = 'com.sevenlaws.app://auth-callback';
const redirectTo = () => (IS_NATIVE_APP ? APP_LINK : `${location.origin}${location.pathname}`);

// After a confirmation link, Supabase returns here with the session (or an error) in the
// address after "#". Returns { session } or { error } for such an address, otherwise null.
function readAuthRedirect(hash) {
  if (!/(^|[#&])(access_token|error_description|error)=/.test(hash)) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.get('access_token')) return { session: toSession(Object.fromEntries(params), undefined) };
  const reason = params.get('error_description') || params.get('error') || 'The link could not be used.';
  return { error: reason.replace(/\+/g, ' ') };
}

function toSession(data, fallbackEmail) {
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    email: data.user?.email || fallbackEmail,
  };
}

// Returns a usable access token, renewing it shortly before it expires.
async function freshToken() {
  if (!current) return null;
  if (current.expiresAt - 30_000 > Date.now()) return current.accessToken;
  if (!signInConfig || !current.refreshToken) { writeSession(null); renderAccount(); return null; }
  try {
    const data = await supabaseAuth('token?grant_type=refresh_token', { refresh_token: current.refreshToken });
    writeSession(toSession(data, current.email));
    return current.accessToken;
  } catch {
    writeSession(null);
    renderAccount();
    return null;
  }
}

function renderBilling(box) {
  const panel = h('section', { class: 'billing-panel card' },
    h('h3', {}, '7 Laws Pro'),
    h('p', { class: 'hint', 'data-billing-status': '' }, 'Checking your subscription…'));
  const statusLine = panel.querySelector('[data-billing-status]');
  const action = async (path, body) => {
    const buttons = panel.querySelectorAll('button');
    buttons.forEach((button) => { button.disabled = true; });
    try {
      const result = await api(path, body);
      if (result.url) location.assign(result.url);
      else statusLine.textContent = 'Your request was completed.';
    } catch (error) {
      statusLine.textContent = error.message;
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  };
  const monthly = h('button', { type: 'button', class: 'small', onclick: () => action('/api/billing/checkout', { plan: 'monthly' }) }, 'Subscribe — $8/month');
  const annual = h('button', { type: 'button', class: 'small', onclick: () => action('/api/billing/checkout', { plan: 'annual' }) }, 'Subscribe — $79/year');
  const portal = h('button', { type: 'button', class: 'small', onclick: () => action('/api/billing/portal', {}) }, 'Manage billing');
  if (!IS_NATIVE_APP) panel.append(h('div', { class: 'billing-actions' }, monthly, annual, portal));
  box.append(panel);
  // Complimentary Pro (for backers and investors) is not a Stripe subscription, so it comes
  // from /api/access rather than the billing status.
  Promise.allSettled([api('/api/billing/status'), api('/api/access')]).then(([billing, accessNow]) => {
    const grant = accessNow.status === 'fulfilled' ? accessNow.value.grant : undefined;
    if (billing.status === 'rejected' && !grant) { statusLine.textContent = billing.reason.message; return; }
    const result = billing.status === 'fulfilled' ? billing.value : { plan: 'free' };
    const sub = result.subscription;
    const until = grant?.until
      ? new Date(`${grant.until}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' })
      : '';
    statusLine.textContent = result.plan === 'pro'
      ? `Pro membership active. Status: ${sub.status}.${sub.current_period_end ? ` Current period ends ${new Date(sub.current_period_end).toLocaleDateString()}.` : ''}${sub.cancel_at_period_end ? ' Cancellation is scheduled at period end.' : ''}`
      : grant
        ? `Complimentary Pro${until ? ` until ${until}` : ''}: all 7 laws and reflections. Thank you for your support.`
        : `Free plan: the Rhythm and Compensation assessments. ${IS_NATIVE_APP ? NATIVE_NO_PURCHASE : UPGRADE}`;
    const isPro = result.plan === 'pro' || Boolean(grant);
    monthly.hidden = isPro;
    annual.hidden = isPro;
    portal.hidden = !sub;
  });
}

function renderAccount() {
  const box = document.getElementById('account');
  if (!box) return;
  if (!signInConfig) { box.replaceChildren(); refreshAccess(); return; }
  if (current) {
    const extra = accountNote;
    accountNote = null;
    box.replaceChildren(h('p', { class: 'hint' }, `Signed in as ${current.email || 'your account'} `,
      h('button', { type: 'button', class: 'small', onclick: () => { writeSession(null); renderAccount(); } }, 'Sign out')),
      extra ? h('p', { class: 'hint saved' }, extra) : '');
    renderBilling(box);
    refreshHistoryView();
    refreshAccess();
    return;
  }
  const email = h('input', { type: 'email', placeholder: 'Email', autocomplete: 'email', required: true });
  const password = h('input', { type: 'password', placeholder: 'Password (8+ characters)', autocomplete: 'current-password', required: true, minlength: 8 });
  const note = h('p', { class: 'hint' }, notice || `Create a free account to use the Rhythm and Compensation assessments and save them to your History. ${UPGRADE}`);
  if (noticeIsError) note.className = 'error';
  notice = null;
  noticeIsError = false;
  const resend = h('button', { type: 'button', class: 'small', hidden: true, 'data-action': 'resend' }, 'Resend confirmation email');
  const form = h('form', { class: 'account-form' }, email, password,
    h('button', { type: 'submit', class: 'small' }, 'Sign in'),
    h('button', { type: 'button', class: 'small', 'data-action': 'signup' }, 'Create account'),
    resend,
    note);
  const run = async (action) => {
    note.className = 'hint';
    note.textContent = 'Working…';
    try {
      if (action === 'signup') {
        const data = await supabaseAuth(`signup?redirect_to=${encodeURIComponent(redirectTo())}`, { email: email.value, password: password.value });
        track('signup');
        if (data.access_token) { writeSession(toSession(data, email.value)); renderAccount(); saveUnsaved(); return; }
        note.textContent = IS_NATIVE_APP
          ? `We asked for a confirmation email to be sent to ${email.value}. Check your inbox and spam folder; it can take a few minutes. Open the link in it on this phone and it brings you back to the app, signed in. No email after 10 minutes? Use “Resend confirmation email”.`
          : `We asked for a confirmation email to be sent to ${email.value}. Check your inbox and spam folder; it can take a few minutes. Open the link in it, then sign in here. No email after 10 minutes? Use “Resend confirmation email”.`;
        resend.hidden = false;
      } else if (action === 'resend') {
        await supabaseAuth(`resend?redirect_to=${encodeURIComponent(redirectTo())}`, { type: 'signup', email: email.value });
        note.textContent = `Asked for another confirmation email for ${email.value}. Check your inbox and spam folder.${IS_NATIVE_APP ? ' Open its link on this phone.' : ''} If you already confirmed, just sign in.`;
      } else {
        const data = await supabaseAuth('token?grant_type=password', { email: email.value, password: password.value });
        writeSession(toSession(data, email.value));
        track('signin');
        renderAccount();
        saveUnsaved();
      }
    } catch (err) {
      note.className = 'error';
      note.textContent = /not confirmed/i.test(err.message)
        ? 'This email address is not confirmed yet. Open the link in the confirmation email, or use “Resend confirmation email”.'
        : err.message;
      if (/not confirmed/i.test(err.message)) resend.hidden = false;
    }
  };
  refreshHistoryView();
  form.addEventListener('submit', (e) => { e.preventDefault(); run('signin'); });
  form.querySelector('[data-action="signup"]').addEventListener('click', () => { if (form.reportValidity()) run('signup'); });
  resend.addEventListener('click', () => { if (email.reportValidity()) run('resend'); });
  box.replaceChildren(form);
  refreshAccess();
}

async function loadAccount() {
  try {
    const config = await (await fetch(apiUrl('/api/config'))).json();
    signInConfig = config.signIn || null;
  } catch { signInConfig = null; }
  current = readSession();
  accountLoaded();
  // Stripe sends people back with ?billing=success or ?billing=cancelled.
  const billing = new URLSearchParams(location.search).get('billing');
  if (billing === 'success' || billing === 'cancelled') {
    accountNote = billing === 'success'
      ? 'Thank you for joining Pro. If a law is still locked, wait a minute and reload the page.'
      : 'Checkout was cancelled. You have not been charged.';
    history.replaceState(null, '', `${location.pathname}${location.hash}`);
  }
  const redirect = signInConfig ? readAuthRedirect(location.hash) : null;
  if (redirect) {
    history.replaceState(null, '', `${location.pathname}${location.search}`);
    await useAuthRedirect(redirect);
  }
  renderAccount();
}

// Signs in with the session from a confirmation link, or keeps the link's error to show in the
// sign-in box.
async function useAuthRedirect(redirect) {
  if (redirect.session) {
    writeSession(redirect.session);
    if (!current.email) {
      try {
        const res = await fetch(`${signInConfig.supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
          headers: { apikey: signInConfig.supabaseAnonKey, Authorization: `Bearer ${current.accessToken}` },
        });
        if (res.ok) writeSession({ ...current, email: (await res.json()).email });
      } catch { /* the email is only for display */ }
    }
  } else {
    notice = `That link did not work: ${redirect.error.replace(/\.?$/, '.')} Sign in, or use “Resend confirmation email”.`;
    noticeIsError = true;
  }
}

// Resolves once the sign-in settings and any saved session are known.
let accountLoaded;
const accountReady = new Promise((resolve) => { accountLoaded = resolve; });

// ---------- Sign-in links that open the app ----------
// When a confirmation email's link opens the app, Capacitor's App plugin reports the address:
// as an event if the app was already running, or as the launch address if the link started it.
// Both can report the same link, so each is used once. Without the plugin nothing happens here.
const usedAppLinks = new Set();
async function openAppLink(url) {
  if (typeof url !== 'string' || !url.startsWith(APP_LINK) || usedAppLinks.has(url)) return;
  usedAppLinks.add(url);
  await accountReady;
  // Supabase puts the session after "#"; some errors come after "?".
  const query = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const fragment = url.includes('#') ? url.slice(url.indexOf('#') + 1) : '';
  const redirect = signInConfig ? readAuthRedirect(`#${[fragment, query].filter(Boolean).join('&')}`) : null;
  if (!redirect) return;
  await useAuthRedirect(redirect);
  if (redirect.session) accountNote = 'Your email is confirmed and you are signed in.';
  renderAccount();
  if (location.hash !== '#profile') location.hash = 'profile';
}

function listenForAppLinks() {
  const cap = window.Capacitor;
  try {
    if (typeof cap?.addListener === 'function') cap.addListener('App', 'appUrlOpen', (event) => { openAppLink(event?.url); });
    if (typeof cap?.nativePromise === 'function') cap.nativePromise('App', 'getLaunchUrl', {}).then((r) => openAppLink(r?.url), () => {});
  } catch { /* without the App plugin, confirmation links open the website instead */ }
}

async function api(path, body, method = body === undefined ? 'GET' : 'POST', extraHeaders = {}) {
  const token = await freshToken();
  const headers = { ...extraHeaders };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(apiUrl(path), body === undefined ? { method, headers } : { method, headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: `The server answered ${res.status}.` }));
  if (res.status === 401 && current) { writeSession(null); renderAccount(); }
  if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
  return data;
}

function renderAssessment(law, result, request) {
  return h('div', { class: 'result card' },
    h('h3', {}, 'Result'),
    h('ul', { class: 'headline' }, law.headline(result).map((line) => h('li', {}, line))),
    h('h3', {}, 'Recommendations'),
    h('ol', { class: 'recs' }, result.recommendations.map((r) =>
      h('li', {}, h('strong', {}, r.practice ?? r.step), h('br'), h('span', { class: 'reason' }, r.reason), h('br'), r.action))),
    h('details', {}, h('summary', {}, 'Request sent'), h('pre', {}, JSON.stringify(request, null, 2))),
    h('details', {}, h('summary', {}, 'Full JSON response'), h('pre', {}, JSON.stringify(withoutSaved(result), null, 2))),
  );
}

function withoutSaved(result) {
  const { saved, ...rest } = result || {};
  return rest;
}

// A line under a result saying whether it was saved to History.
function savedNote(result) {
  if (result && result.saved) return h('p', { class: 'hint saved' }, 'Saved to your ', h('a', { href: '#history' }, 'History'), '.');
  if (result && 'saved' in result) return h('p', { class: 'hint' }, 'This could not be saved to your History this time.');
  if (signInConfig && !current) return h('p', { class: 'hint' }, `Sign in ${SIGN_IN_AT} to save results to your History.`);
  return null;
}

// Assessments run while signed out are kept in memory for this visit. When the person signs
// in, they are run again with the sign-in so they are saved: an assessment gives the same
// result for the same answers, so nothing changes except that it is now in History.
const unsaved = [];
const MAX_UNSAVED = 10;
const UNSAVED_FAILED = 'This result could not be saved to your History. Run it again to try once more.';

function assessmentNote(lawId, request, result, session = {}) {
  if (result && 'saved' in result) return savedNote(result);
  if (!signInConfig) return null;
  // The server did not save it: the person is signed out, or the server did not accept
  // their sign-in (for example it expired). Either way, say so and offer to save it later.
  const note = h('p', { class: 'hint unsaved' });
  if (current) {
    writeSession(null);
    renderAccount();
    note.textContent = `Your sign-in had expired, so this result was not saved. Sign in again ${SIGN_IN_AT} and it will be saved to your History.`;
  } else {
    note.textContent = `Not saved: you are not signed in. Sign in ${SIGN_IN_AT} and this result will be saved to your History.`;
  }
  unsaved.push({ lawId, request, note, session });
  if (unsaved.length > MAX_UNSAVED) unsaved.shift();
  return note;
}

async function saveUnsaved() {
  const items = unsaved.splice(0);
  let count = 0;
  for (const item of items) {
    try {
      const result = await api(`/api/${item.lawId}/assess`, item.request, undefined, item.session);
      if (result.saved) {
        count += 1;
        item.note.className = 'hint saved';
        item.note.replaceChildren('Saved to your ', h('a', { href: '#history' }, 'History'), '.');
      } else {
        item.note.textContent = UNSAVED_FAILED;
      }
    } catch {
      item.note.textContent = UNSAVED_FAILED;
    }
  }
  if (count && current) {
    accountNote = count === 1
      ? 'Saved the assessment you ran before signing in to your History.'
      : `Saved the ${count} assessments you ran before signing in to your History.`;
    renderAccount();
  }
}

// ---------- History ----------

const LAW_NAMES = {
  correspondence: 'Correspondence', proportionality: 'Proportionality', cultivation: 'Cultivation',
  compensation: 'Compensation', reciprocity: 'Reciprocity', rhythm: 'Rhythm', polarity: 'Polarity',
};
let historyFilter = '';

const when = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

// A random id for one visit to a law tab, sent with its assessment and reflection.
function sessionHeaders() {
  try { return { 'X-History-Session': crypto.randomUUID() }; } catch { return {}; }
}

// The saved answers, without the session id the server added.
function withoutSession(input) {
  const { session, ...rest } = input || {};
  return rest;
}

// Joins History items into sessions: everything saved from one visit to a law tab. Items
// saved before sessions existed have no id; for those, a reflection is joined with the
// assessment on the same law saved closest to it, within 30 minutes.
const PAIR_WINDOW_MS = 30 * 60 * 1000;
const timeOf = (item) => new Date(item.created_at).getTime() || 0;
function groupHistory(items) {
  const units = [];
  const bySession = new Map();
  for (const item of items) {
    const id = item.input?.session;
    if (id && bySession.has(id)) { bySession.get(id).push(item); continue; }
    const unit = [item];
    if (id) bySession.set(id, unit);
    units.push(unit);
  }
  const loose = (kind) => units.filter((u) => u.length === 1 && !u[0].input?.session && u[0].kind === kind);
  const assessments = loose('assessment');
  for (const [reflection] of loose('reflection')) {
    let best = null;
    for (const unit of assessments) {
      const gap = Math.abs(timeOf(unit[0]) - timeOf(reflection));
      if (unit[0].law === reflection.law && unit.length === 1 && gap <= PAIR_WINDOW_MS && (!best || gap < best.gap)) best = { unit, gap };
    }
    if (best) {
      best.unit.push(reflection);
      units.splice(units.findIndex((u) => u.length === 1 && u[0] === reflection), 1);
    }
  }
  // Oldest first inside a session; newest session first.
  for (const unit of units) unit.sort((a, b) => timeOf(a) - timeOf(b));
  return units.sort((a, b) => timeOf(b[b.length - 1]) - timeOf(a[a.length - 1]));
}

function historySummary(item) {
  if (item.kind === 'reflection') {
    const title = item.title && item.title !== 'Untitled entry' ? item.title : '';
    const start = String(item.input?.content || '').replace(/\s+/g, ' ').trim();
    return title || (start.length > 90 ? `${start.slice(0, 90)}…` : start) || 'Untitled entry';
  }
  const law = LAWS.find((l) => l.id === item.law);
  try { return law ? law.headline(item.result)[0] : 'Assessment'; } catch { return 'Assessment'; }
}

function historyBody(item) {
  const law = LAWS.find((l) => l.id === item.law);
  if (item.kind === 'reflection') {
    return h('div', { class: 'reflection' },
      item.input?.content ? h('details', {}, h('summary', {}, 'Your entry'), h('p', { class: 'entry' }, item.input.content)) : null,
      markdown(String(item.result?.reflection || '')));
  }
  return law && item.result?.recommendations
    ? renderAssessment(law, item.result, withoutSession(item.input))
    : h('pre', {}, JSON.stringify(item.result, null, 2));
}

const KIND_NAMES = { assessment: 'Assessment', reflection: 'Reflection' };

// One History card: a single item, or a session with its assessment and reflection together.
function renderHistoryUnit(unit, onDelete) {
  const first = unit[0];
  const kinds = [...new Set(unit.map((i) => i.kind))].sort();
  const count = (kind) => unit.filter((i) => i.kind === kind).length;
  const del = h('button', { type: 'button', class: 'small' }, unit.length > 1 ? 'Delete this session' : 'Delete');
  del.addEventListener('click', async () => {
    const what = unit.length > 1 ? `this session (${unit.length} items)` : 'this';
    if (!window.confirm(`Delete ${what} from your History? This cannot be undone.`)) return;
    del.disabled = true;
    try {
      for (const item of unit) await api(`/api/history/${item.id}`, undefined, 'DELETE');
      onDelete();
    } catch (err) { del.disabled = false; window.alert(err.message); onDelete(); }
  });
  const lines = kinds.map((kind) => {
    const latest = unit.filter((i) => i.kind === kind).pop();
    return h('span', { class: 'summary-line' }, unit.length > 1 ? h('em', {}, `${KIND_NAMES[kind]}: `) : '', historySummary(latest));
  });
  const parts = unit.map((item) => {
    const n = count(item.kind) > 1 ? ` (${when(item.created_at)})` : '';
    return unit.length > 1
      ? h('section', { class: 'session-part' }, h('h4', {}, `${KIND_NAMES[item.kind] || item.kind}${n}`), historyBody(item))
      : historyBody(item);
  });
  return h('details', { class: `card history-item${unit.length > 1 ? ' session' : ''}` },
    h('summary', {},
      kinds.map((kind) => [h('span', { class: 'badge' }, KIND_NAMES[kind] || kind), ' ']),
      h('strong', {}, LAW_NAMES[first.law] || first.law), ' · ', h('span', { class: 'when' }, when(first.created_at)),
      lines.map((l) => [h('br'), l])),
    parts,
    h('p', {}, del));
}

async function showHistory() {
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.id === 'history')));
  const main = document.getElementById('law');
  const heading = [h('h2', {}, 'History'), h('p', {}, 'Your saved assessments and reflections, newest first. An assessment and a reflection done in the same visit to a law are kept together as one session. Only you can see them.')];
  if (!signInConfig) { main.replaceChildren(...heading, h('p', { class: 'hint' }, 'History needs sign-in, which is not set up on this site.')); return; }
  if (!current) { main.replaceChildren(...heading, h('p', { class: 'hint' }, `Sign in ${SIGN_IN_AT} to see your History. Assessments and reflections you run while signed in are saved here.`)); return; }

  main.replaceChildren(...heading, h('p', { class: 'loading' }, 'Loading…'));
  let data;
  try {
    data = await api(`/api/history${historyFilter ? `?law=${historyFilter}` : ''}`);
  } catch (err) {
    if (location.hash === '#history') main.replaceChildren(...heading, h('p', { class: 'error' }, err.message));
    return;
  }
  if (location.hash !== '#history') return;

  const filter = h('select', { 'aria-label': 'Show', value: historyFilter },
    h('option', { value: '' }, 'All laws'),
    Object.entries(LAW_NAMES).map(([id, name]) => h('option', { value: id }, name)));
  filter.addEventListener('change', () => { historyFilter = filter.value; showHistory(); });
  const { usedToday = 0, dailyLimit } = data.reflections || {};
  const items = data.items || [];
  main.replaceChildren(
    ...heading,
    h('div', { class: 'history-bar' },
      h('label', { class: 'inline' }, 'Show ', filter),
      dailyLimit ? h('span', { class: 'hint' }, `Reflections today: ${usedToday} of ${dailyLimit}`) : null),
    items.length
      ? h('div', { class: 'history-list' }, groupHistory(items).map((unit) => renderHistoryUnit(unit, showHistory)))
      : h('p', { class: 'hint' }, historyFilter
        ? `Nothing saved for ${LAW_NAMES[historyFilter]} yet.`
        : 'Nothing saved yet. Run an assessment or write a reflection on any law tab and it will appear here.'),
    items.length >= 100 ? h('p', { class: 'hint' }, 'Showing your 100 most recent items.') : '',
  );
}

function refreshHistoryView() {
  if (location.hash === '#history') showHistory();
}

// A small Markdown reader for Claude's reflections: headings, lists, bold, paragraphs.
function inline(textLine) {
  return textLine.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) =>
    part.startsWith('**') && part.endsWith('**') ? h('strong', {}, part.slice(2, -2)) : part);
}
function markdown(md) {
  const out = [];
  let list = null;
  let para = [];
  const flushPara = () => { if (para.length) out.push(h('p', {}, inline(para.join(' ')))); para = []; };
  const flushList = () => { if (list) out.push(list); list = null; };
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd();
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    const bullet = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/);
    if (heading) { flushPara(); flushList(); out.push(h(heading[1].length <= 2 ? 'h3' : 'h4', {}, inline(heading[2]))); }
    else if (bullet) { flushPara(); list = list || h(/^\s*\d/.test(line) ? 'ol' : 'ul'); list.append(h('li', {}, inline(bullet[1]))); }
    else if (!line.trim()) { flushPara(); flushList(); }
    else { flushList(); para.push(line.trim()); }
  }
  flushPara();
  flushList();
  return out;
}

// ---------- About ----------

const ABOUT_LAWS = [
  ['correspondence', 'Correspondence', 'As above, so below.', 'Whether what you say you stand for (culture, standards, training, upkeep) matches what you actually practise, and where they drift apart.'],
  ['proportionality', 'Proportionality', 'The harvest matches the scale of the seed.', 'How much “surface area” your work has (reach × diversity × availability), and whether you are a spear, a net, or spread wide and shallow.'],
  ['cultivation', 'Cultivation', 'Whatever you don’t cultivate, you will lose.', 'Which areas of your life you are tending, neglecting or shortcutting, and whether you reinvest what they return.'],
  ['compensation', 'Compensation', 'What you give, you get.', 'Your harvest as quality × volume × stewardship, how many more “seeds” you need to hit your target, and why results are lagging.'],
  ['reciprocity', 'Reciprocity', 'The measure you use is returned to you.', 'Relationship by relationship: whether you give more than you get back, or the reverse, and whether you keep holding back the same thing.'],
  ['rhythm', 'Rhythm', 'This too shall pass.', 'Which season you are in (peak, descending, valley, ascending), and whether what you are doing fits that season.'],
  ['polarity', 'Polarity', 'Everything is on a continuum.', 'Where you sit between two poles (such as anxiety and excitement), whether your attention is leaking, and how to reword negative self-talk.'],
];

function showAbout() {
  const main = document.getElementById('law');
  main.replaceChildren(
    ...backLink('profile', 'Profile'),
    h('h2', {}, 'About 7 Laws App'),
    h('p', {}, `Seven laws for reading your life and work. Each law turns a set of ideas into a self-check you can fill in. ${IS_NATIVE_APP ? 'Pick a law below.' : 'Pick a law below, or use the tabs above.'}`),
    h('section', { class: 'card' },
      h('h3', {}, IS_NATIVE_APP ? 'Two things for every law' : 'Two things on every tab'),
      h('ol', {},
        h('li', {}, h('strong', {}, 'Assessment. '), 'Answer a short form, mostly 1–5 ratings and a few choices. The page scores your answers with fixed rules and returns a diagnosis plus numbered recommendations, each with a reason and an action. This does not use Claude, so it gives the same answer every time.'),
        h('li', {}, h('strong', {}, 'Reflection. '), 'Paste a journal entry and Claude reads it through the lens of that law. This only works where an Anthropic API key is set up; otherwise you will see a message saying so.'),
      ),
      h('p', {}, h('strong', {}, 'History. '), 'When you are signed in, every assessment and reflection is saved to your ', h('a', { href: '#history' }, 'History'), ', where you can read it again or delete it. Only you can see it.'),
    ),
    access?.tiers ? h('section', { class: 'card' },
      h('h3', {}, 'Free and Pro'),
      h('ul', {},
        h('li', {}, h('strong', {}, 'Free account. '), 'The ', h('a', { href: '#rhythm' }, 'Rhythm'), ' and ', h('a', { href: '#compensation' }, 'Compensation'), ' assessments, saved to your History.'),
        h('li', {}, h('strong', {}, IS_NATIVE_APP ? 'Pro. ' : 'Pro, $8 a month or $79 a year. '), 'All 7 laws and reflections.'),
      ),
      h('p', {}, IS_NATIVE_APP ? NATIVE_NO_PURCHASE : UPGRADE),
    ) : '',
    h('section', { class: 'card' },
      h('h3', {}, 'The seven laws'),
      h('dl', { class: 'about-laws' }, ABOUT_LAWS.map(([id, name, maxim, what]) => [
        h('dt', {}, h('a', { href: `#${id}` }, `Law of ${name}`), ' ', h('span', { class: 'maxim' }, `“${maxim}”`)),
        h('dd', {}, what),
      ])),
    ),
  );
}

// ---------- The app: tab bar, Home, Laws, Journal and Profile ----------
// The iOS and Android apps have a tab bar at the bottom and screens of their own. The website
// keeps its header tabs: nothing in this section runs there.

const LAST_LAW_KEY = 'dd-last-law';
const NATIVE_TABS = [['home', 'Home'], ['laws', 'Laws'], ['journal', 'Journal'], ['history', 'History'], ['profile', 'Profile']];
const NATIVE_PAGES = new Set([...NATIVE_TABS.map(([id]) => id), 'about']);
// Simple line icons on a 24-unit grid.
const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  laws: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  journal: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  history: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM12 7v5l3 2',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

let accountBox = null; // the sign-in form, or "Signed in as" and the plan: shown on the Profile tab
let accountHome = null; // where the box waits, hidden, while another screen is shown
let shownPage = null;
let focusSignIn = false;
// A journal entry being written, kept while the app is open so switching tabs doesn't lose it.
// It is never stored on the phone.
const journalDraft = { law: '', title: '', content: '' };

function rememberLaw(id) {
  try { localStorage.setItem(LAST_LAW_KEY, id); } catch { /* only used to suggest where to continue */ }
}
function lastLaw() {
  try {
    const id = localStorage.getItem(LAST_LAW_KEY);
    return LAWS.some((l) => l.id === id) ? id : null;
  } catch { return null; }
}

function buildNativeShell() {
  listenForAppLinks();
  accountBox = document.getElementById('account');
  accountHome = accountBox.parentNode;
  document.body.append(h('nav', { class: 'app-tabbar', 'aria-label': 'Main' },
    NATIVE_TABS.map(([id, label]) => h('a', { href: `#${id}`, 'data-tab': id }, icon(id), h('span', {}, label)))));
}

// A link back to the screen above this one, shown only in the app.
function backLink(hash, label) {
  return IS_NATIVE_APP ? [h('a', { class: 'app-back', href: `#${hash}` }, `‹ ${label}`)] : [];
}

function nativeRoute(countView) {
  const id = location.hash.slice(1);
  const isLaw = LAWS.some((l) => l.id === id);
  const page = isLaw || NATIVE_PAGES.has(id) ? id : 'home';
  if (countView) track('page_view', { page });
  const tab = isLaw ? 'laws' : page === 'about' ? 'profile' : page;
  document.querySelectorAll('.app-tabbar a').forEach((a) => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (page !== shownPage) window.scrollTo(0, 0);
  shownPage = page;
  if (page !== 'profile') accountHome.append(accountBox);
  if (isLaw) { rememberLaw(id); return showLaw(id); }
  if (page === 'history') return showHistory();
  if (page === 'about') return showAbout();
  if (page === 'laws') return showLaws();
  if (page === 'journal') return showJournal();
  if (page === 'profile') return showProfile();
  return showHome();
}

// The signed-in person's saved items, or null when signed out or they can't be loaded.
async function historyItems() {
  if (!signInConfig || !current) return null;
  try { return (await api('/api/history')).items || []; } catch { return null; }
}

const lawName = (id) => `Law of ${LAW_NAMES[id] || id}`;
const maximOf = (id) => ABOUT_LAWS.find(([lawId]) => lawId === id)?.[2] || '';

// The person's plan in a few words, for the Home screen.
function planCard() {
  if (!access?.tiers) return '';
  if (!current) {
    return h('section', { class: 'card app-plan' },
      h('span', { class: 'plan-chip' }, 'Not signed in'),
      h('p', {}, 'Create a free account to use the Rhythm and Compensation assessments and keep your results.'),
      h('a', { class: 'app-button', href: '#profile', onclick: () => { focusSignIn = true; } }, 'Sign in or create an account'));
  }
  if (access.plan === 'pro') {
    return h('section', { class: 'card app-plan' },
      h('span', { class: 'plan-chip pro' }, access.grant ? 'Complimentary Pro' : 'Pro'),
      h('p', {}, 'All 7 laws and reflections are open to you.'));
  }
  return h('section', { class: 'card app-plan' },
    h('span', { class: 'plan-chip' }, 'Free plan'),
    h('p', {}, `The Rhythm and Compensation assessments are open to you. ${NATIVE_NO_PURCHASE}`));
}

function showHome() {
  const main = document.getElementById('law');
  const last = lastLaw();
  const resume = last && canUse(last);
  const start = resume ? last : ['rhythm', ...LAWS.map((l) => l.id)].find(canUse) || 'rhythm';
  const progress = h('section', { class: 'card app-progress' }, h('h3', {}, 'Your progress'),
    current ? h('p', { class: 'loading' }, 'Loading…')
      : h('p', { class: 'hint' }, signInConfig ? 'Sign in to keep your results and see your progress here.' : 'Your progress shows here when you are signed in.'));
  const recent = h('section', { class: 'card app-recent' }, h('h3', {}, 'Recent activity'),
    current ? h('p', { class: 'loading' }, 'Loading…') : h('p', { class: 'hint' }, 'Nothing yet.'));
  main.replaceChildren(
    h('h2', { class: 'app-title' }, current ? 'Welcome back' : 'Welcome'),
    h('p', { class: 'app-sub' }, 'Seven laws for reading your life and work.'),
    planCard(),
    continueCard(start, resume),
    h('div', { class: 'app-actions' },
      h('a', { class: 'app-action', href: '#laws' }, icon('laws'), h('span', {}, 'Run an assessment')),
      h('a', { class: 'app-action', href: '#journal' }, icon('journal'), h('span', {}, 'Write in your journal'))),
    progress,
    recent,
  );
  if (current) fillHome(progress, recent, !last);
}

// "Continue" with the law last opened on this phone (or, after loading History, the law of
// the latest saved item); "Start here" for someone new.
function continueCard(id, resume) {
  return h('a', { class: 'card app-continue', href: `#${id}` },
    h('span', { class: 'eyebrow' }, resume ? 'Continue' : 'Start here'),
    h('strong', {}, lawName(id)),
    h('span', { class: 'maxim' }, `“${maximOf(id)}”`));
}

async function fillHome(progress, recent, suggestFromHistory) {
  const items = await historyItems();
  if (!progress.isConnected) return;
  const latestLaw = items?.[0]?.law;
  if (suggestFromHistory && latestLaw && canUse(latestLaw)) document.querySelector('.app-continue')?.replaceWith(continueCard(latestLaw, true));
  if (!items) {
    progress.replaceChildren(h('h3', {}, 'Your progress'), h('p', { class: 'hint' }, 'Your progress could not be loaded. Open Home again in a moment to retry.'));
    recent.remove();
    return;
  }
  const assessed = new Set(items.filter((i) => i.kind === 'assessment').map((i) => i.law));
  const count = (kind) => items.filter((i) => i.kind === kind).length;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  progress.replaceChildren(
    h('h3', {}, 'Your progress'),
    h('p', { class: 'app-progress-line' }, h('strong', {}, `${assessed.size} of 7`), ' laws assessed'),
    h('ol', { class: 'app-dots', 'aria-label': 'Laws assessed' }, LAWS.map((l) =>
      h('li', { class: assessed.has(l.id) ? 'done' : '' },
        LAW_NAMES[l.id], h('span', { class: 'visually-hidden' }, assessed.has(l.id) ? ': assessed' : ': not yet')))),
    h('p', { class: 'hint' }, `${plural(count('assessment'), 'assessment')} · ${plural(count('reflection'), 'reflection')}${items.length >= 100 ? ' in your latest 100 items' : ''}`),
  );
  const units = groupHistory(items).slice(0, 3);
  recent.replaceChildren(
    h('h3', {}, 'Recent activity'),
    units.length
      ? h('ul', { class: 'app-recent-list' }, units.map((unit) => {
        const kinds = [...new Set(unit.map((i) => i.kind))].sort();
        const latest = unit[unit.length - 1];
        return h('li', {}, h('a', { href: '#history' },
          h('span', { class: 'app-recent-top' }, kinds.map((k) => h('span', { class: 'badge' }, KIND_NAMES[k] || k)),
            h('strong', {}, LAW_NAMES[latest.law] || latest.law), h('span', { class: 'when' }, when(latest.created_at))),
          h('span', { class: 'summary-line' }, historySummary(latest))));
      }))
      : h('p', { class: 'hint' }, 'Nothing saved yet. Run an assessment or write in your journal and it will show here.'),
    units.length ? h('a', { class: 'app-more', href: '#history' }, 'See all in History ›') : '',
  );
}

function showLaws() {
  const main = document.getElementById('law');
  const badges = access?.tiers && access.plan !== 'pro';
  main.replaceChildren(
    h('h2', { class: 'app-title' }, 'The seven laws'),
    h('p', { class: 'app-sub' }, 'Each law has an assessment you fill in, and a reflection on a journal entry.'),
    h('div', { class: 'app-law-list' }, ABOUT_LAWS.map(([id, name, maxim, what], i) =>
      h('a', { class: 'card app-law', href: `#${id}` },
        h('span', { class: 'app-law-num', 'aria-hidden': 'true' }, String(i + 1)),
        h('span', { class: 'app-law-text' },
          h('strong', {}, `Law of ${name}`,
            badges ? h('span', { class: access.freeLaws.includes(id) ? 'free-badge' : 'pro-badge' }, access.freeLaws.includes(id) ? 'Free' : 'Pro') : ''),
          h('span', { class: 'maxim' }, `“${maxim}”`),
          h('span', { class: 'app-law-what' }, what))))),
  );
}

function showJournal() {
  const main = document.getElementById('law');
  const heading = [
    h('h2', { class: 'app-title' }, 'Journal'),
    h('p', { class: 'app-sub' }, 'Write an entry, pick a law, and Claude reads your entry through it.'),
  ];
  if (!canReflect()) {
    main.replaceChildren(...heading, h('section', { class: 'card' }, lockedNotice('reflection')));
    return;
  }
  journalDraft.law ||= lastLaw() || 'rhythm';
  const lawSelect = h('select', { value: journalDraft.law }, LAWS.map((l) => h('option', { value: l.id }, lawName(l.id))));
  const title = h('input', { type: 'text', placeholder: 'Title (optional)', maxlength: 200, value: journalDraft.title });
  const entry = h('textarea', { placeholder: 'Write or paste a journal entry…', value: journalDraft.content });
  lawSelect.addEventListener('change', () => { journalDraft.law = lawSelect.value; });
  title.addEventListener('input', () => { journalDraft.title = title.value; });
  entry.addEventListener('input', () => { journalDraft.content = entry.value; });
  const out = h('div');
  const button = h('button', { type: 'submit', class: 'primary' }, 'Reflect with Claude');
  const form = h('form', { class: 'card app-journal' },
    h('label', {}, 'Read it through', lawSelect), h('label', {}, 'Title', title), h('label', {}, 'Journal entry', entry), button);
  const recent = h('section', { class: 'app-journal-recent' });
  const loadRecent = async () => {
    const items = await historyItems();
    if (!items || !recent.isConnected) return;
    const reflections = items.filter((i) => i.kind === 'reflection').slice(0, 5);
    recent.replaceChildren(h('h3', {}, 'Recent reflections'),
      ...(reflections.length ? reflections.map((item) => renderHistoryUnit([item], loadRecent))
        : [h('p', { class: 'hint' }, 'Your reflections will show here.')]));
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!entry.value.trim()) { out.replaceChildren(h('p', { class: 'error' }, 'Write a journal entry first.')); return; }
    const law = lawSelect.value;
    button.disabled = true;
    out.replaceChildren(h('p', { class: 'hint' }, 'Claude is reading your entry…'));
    try {
      const r = await api(`/api/${law}/reflect`, { title: title.value || undefined, content: entry.value }, undefined, sessionHeaders());
      out.replaceChildren(h('div', { class: 'result card reflection' },
        h('p', { class: 'eyebrow' }, `Through the ${lawName(law)}`), h('h3', {}, r.title), markdown(r.reflection)), savedNote(r) || '');
      track('reflection_written', { law });
      loadRecent();
    } catch (err) {
      out.replaceChildren(h('p', { class: 'error' }, err.message));
    } finally {
      button.disabled = false;
    }
  });
  main.replaceChildren(...heading, form, out, recent);
  loadRecent();
}

function showProfile() {
  const main = document.getElementById('law');
  main.replaceChildren(
    h('h2', { class: 'app-title' }, 'Profile'),
    signInConfig ? h('section', { class: 'card app-account' }, h('h3', {}, current ? 'Your account' : 'Sign in or create an account'), accountBox) : '',
    h('section', { class: 'card' }, h('h3', {}, 'About'),
      h('p', {}, h('a', { href: '#about' }, 'About 7 Laws App and the seven laws ›'))),
    h('section', { class: 'card' }, h('h3', {}, 'Privacy'),
      h('p', {}, 'Assessments are scored by fixed rules without calling Claude. Reflections send your journal entry to Claude.'),
      h('p', {}, 'When you are signed in, your assessments and reflections are saved to your History, which only you can see and from which you can delete anything.'),
      h('p', {}, 'We count visits, assessments and sign-ups anonymously to improve the app; journal text and email addresses are never included.')),
  );
  if (focusSignIn) {
    focusSignIn = false;
    accountBox.querySelector('input[type="email"]')?.focus();
  }
}

// ---------- Page ----------

const frameworks = {};

async function showLaw(id) {
  const law = LAWS.find((l) => l.id === id) || LAWS[0];
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.id === law.id)));
  const main = document.getElementById('law');
  main.replaceChildren(h('p', { class: 'loading' }, 'Loading…'));

  let fw;
  try {
    fw = frameworks[law.id] ||= await api(`/api/${law.id}`);
  } catch (e) {
    main.replaceChildren(h('p', { class: 'error' }, `Could not load this law: ${e.message}`));
    return;
  }

  // One session per visit to this tab: the assessment and the reflection done here are
  // saved with the same id, so History keeps them together.
  const session = sessionHeaders();
  const form = law.build(fw);
  const assessOut = h('div');
  const runBtn = h('button', { type: 'submit', class: 'primary' }, 'Run assessment');
  const assessForm = h('form', {}, form.el, runBtn);
  assessForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const request = form.collect();
    runBtn.disabled = true;
    try {
      const result = await api(`/api/${law.id}/assess`, request, undefined, session);
      assessOut.replaceChildren(renderAssessment(law, result, request), assessmentNote(law.id, request, result, session) || '');
      track('assessment_run', { law: law.id });
    } catch (err) {
      assessOut.replaceChildren(form.explainError?.(err.message) || h('p', { class: 'error' }, err.message));
    } finally {
      runBtn.disabled = false;
    }
  });

  const title = h('input', { type: 'text', placeholder: 'Title (optional)', maxlength: 200 });
  const entry = h('textarea', { placeholder: 'Write or paste a journal entry…' });
  const reflectOut = h('div');
  const reflectBtn = h('button', { type: 'submit', class: 'primary' }, 'Reflect with Claude');
  const reflectForm = h('form', {}, h('label', {}, 'Title', title), h('label', {}, 'Journal entry', entry), reflectBtn);
  reflectForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!entry.value.trim()) { reflectOut.replaceChildren(h('p', { class: 'error' }, 'Write a journal entry first.')); return; }
    reflectBtn.disabled = true;
    reflectOut.replaceChildren(h('p', { class: 'hint' }, 'Claude is reading your entry…'));
    try {
      const r = await api(`/api/${law.id}/reflect`, { title: title.value || undefined, content: entry.value }, undefined, session);
      reflectOut.replaceChildren(h('div', { class: 'result card reflection' }, h('h3', {}, r.title), markdown(r.reflection)), savedNote(r) || '');
      track('reflection_written', { law: law.id });
    } catch (err) {
      const keyProblem = /401|authentication_error|invalid x-api-key/i.test(err.message);
      reflectOut.replaceChildren(h('p', { class: 'error' },
        keyProblem ? `Claude could not be reached: ${err.message} Add ANTHROPIC_API_KEY to .env and restart the server.` : err.message));
    } finally {
      reflectBtn.disabled = false;
    }
  });

  main.replaceChildren(
    ...backLink('laws', 'All laws'),
    h('h2', {}, fw.law.name),
    h('p', { class: 'maxim' }, `“${fw.law.maxim}”`),
    canUse(law.id)
      ? h('section', { class: 'card' }, h('h3', {}, 'Assessment'), h('p', { class: 'hint' }, 'Pre-filled with an example. Change anything and run it.'), assessForm, assessOut)
      : h('section', { class: 'card' }, h('h3', {}, 'Assessment'), lockedNotice('assessment', law.id)),
    canReflect()
      ? h('section', { class: 'card' }, h('h3', {}, 'Reflection'), h('p', { class: 'hint' }, `Claude reads your entry through ${fw.law.name}.`), reflectForm, reflectOut)
      : h('section', { class: 'card' }, h('h3', {}, 'Reflection'), h('p', { class: 'hint' }, `Claude reads a journal entry through ${fw.law.name}.`), lockedNotice('reflection', law.id)),
  );
}

// Shows the page for the address after "#". A redraw after sign-in passes false, so it is
// not counted as another page view.
function route(countView = true) {
  if (IS_NATIVE_APP) return nativeRoute(countView);
  const id = location.hash.slice(1);
  const isLaw = id && id !== 'about' && LAWS.some((l) => l.id === id);
  if (countView) track('page_view', { page: id === 'history' ? 'history' : isLaw ? id : 'about' });
  if (id === 'history') return showHistory();
  if (isLaw) return showLaw(id);
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.id === 'about')));
  showAbout();
}

function init() {
  if (IS_NATIVE_APP) { buildNativeShell(); window.addEventListener('hashchange', route); return; }
  const tabs = document.getElementById('tabs');
  tabs.append(h('button', { type: 'button', role: 'tab', 'data-id': 'about', onclick: () => { location.hash = 'about'; } }, 'About'));
  for (const law of LAWS) {
    tabs.append(h('button', { type: 'button', role: 'tab', 'data-id': law.id, 'data-law': '', onclick: () => { location.hash = law.id; } }, LAW_NAMES[law.id]));
  }
  tabs.append(h('button', { type: 'button', role: 'tab', 'data-id': 'history', onclick: () => { location.hash = 'history'; } }, 'History'));
  window.addEventListener('hashchange', route);
}

// The first page is shown once sign-in and access are known (see refreshAccess), so locked
// laws never flash open.
init();
loadAccount();
