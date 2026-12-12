// Law of Correspondence: "As above, so below."
//
// Source: the "System of Correspondence" design doc and the companion notes on
// "The Below" (the Manifestation Layer) in Google Drive. Each principle in the
// higher plane (The Above) has a corresponding process in the lower plane
// (The Below). The two are linked by TRAITS (what the principle is) and
// LIKENESS (how faithfully the process mirrors it).

export const LAW = {
  name: 'The Law of Correspondence',
  maxim: 'As above, so below.',
  statement:
    'The principles and laws that govern the higher (etheric) plane have corresponding ' +
    'principles in the lower (physical) plane. What is designed Above must be mirrored ' +
    'Below, and what happens Below reveals the true state of what is Above.',
  planes: {
    above: {
      name: 'The Above',
      label: 'Higher Plane — Principles',
      role: 'Strategy, intent and design. Sets the hard boundaries.',
    },
    below: {
      name: 'The Below',
      label: 'Lower Plane — Processes (Manifestation Layer)',
      role:
        'Where abstract strategy meets the friction of reality. The foundation and the ' +
        "system's primary validation loop: the only place where truth exists.",
    },
  },
  howToRate: {
    above: 'Above is the principle: what is said, written or designed. Rate how clearly it is defined.',
    below: 'Below is the practice: what actually happens day to day. Rate how consistently it is lived.',
    scale: '1 = not at all, 5 = fully. A big gap between the two shows where words and actions have drifted apart.',
  },
  linkTypes: {
    traits: 'The defining qualities a principle carries down into its process.',
    likeness: 'How faithfully the process mirrors the principle (fidelity).',
  },
};

// The core four-level system from the sketch: Above (principle) -> Below (process).
export const SYSTEMS = {
  organization: {
    id: 'organization',
    name: 'Organizational System of Correspondence',
    description:
      'For a business, team or group. Checks whether what you say you stand for matches what really happens.',
    levels: [
      {
        level: 1,
        id: 'culture',
        above: 'Culture',
        below: 'Leadership',
        aboveSphere: 'Culture & Leadership Principles',
        belowSphere: 'Corporate Culture & Leadership Actions',
        insight: 'Higher principles form the basis of physical leadership.',
        aboveMeans: 'Your values, beliefs and "the way we do things here". How clearly are they defined, written down and understood?',
        aboveScale: ['nobody could say what they are', 'everyone can explain them'],
        belowMeans: 'How leaders actually behave each day. Do their decisions, priorities and example match those values?',
        belowScale: ['leaders often act against them', 'leaders live them every day'],
      },
      {
        level: 2,
        id: 'standards',
        above: 'Standards',
        below: 'Implement',
        aboveSphere: 'Standards & Implementation',
        belowSphere: 'Operating Procedures & Implementation Tasks',
        insight: 'Physical implementation must reflect higher standard principles.',
        aboveMeans: 'The agreed definition of good work: quality bars, rules and procedures. How clearly are they set and written down?',
        aboveScale: ['there are no standards', 'clear, written and known by all'],
        belowMeans: 'How the work is really done. Do people carry out their tasks to those standards day to day?',
        belowScale: ['everyone does it their own way', 'done to standard every time'],
      },
      {
        level: 3,
        id: 'indoc',
        above: 'Indoc',
        below: 'Training',
        aboveSphere: 'Indoc & Training',
        belowSphere: 'Indoctrination Methods & Training Programs',
        insight: 'Training programs are the below manifestation of indoctrination principles.',
        aboveMeans: 'Short for indoctrination: how new people are brought into your mission, story and "why" (often called onboarding or induction). How well is it planned?',
        aboveScale: ['no onboarding at all', 'a planned welcome for everyone'],
        belowMeans: 'The training people actually receive to learn the skills of their role. How well does it happen in practice?',
        belowScale: ['people learn by guessing', 'regular, practical training for every role'],
      },
      {
        level: 4,
        id: 'upkeep',
        above: 'Upkeep',
        below: 'Re-iterate',
        aboveSphere: 'Upkeep & Re-iteration',
        belowSphere: 'Iterative Feedback & Process Upkeep',
        insight:
          'Continuous re-iteration is the upkeep of the system, reflecting principle upkeep.',
        aboveMeans: 'The commitment to look after and refresh your values, standards and processes over time. How clearly is it set: who reviews what, and how often?',
        aboveScale: ['set once and forgotten', 'reviewed on a clear schedule'],
        belowMeans: 'Re-iterate means improve and repeat. Is feedback actually collected, and are processes changed because of it?',
        belowScale: ['it never happens', 'it happens regularly and visibly'],
      },
    ],
  },
  nature: {
    id: 'nature',
    name: 'Nature to Self',
    description:
      'Uses patterns from nature (interdependence, seasons, growth and balance) as the Above, and checks whether your team or organization mirrors them.',
    levels: [
      {
        level: 1,
        id: 'ecology',
        above: 'Ecology & Interdependence',
        below: 'Interdepartmental Synergy',
        insight: 'No part of a living system thrives in isolation.',
        aboveMeans: 'The principle from nature that every part depends on the others. How clearly do people understand that teams, or areas of life, rely on each other?',
        aboveScale: ['each part sees itself as separate', 'everyone sees how the parts connect'],
        belowMeans: 'Whether teams actually share information, help each other and work toward common goals.',
        belowScale: ['silos that ignore or compete with each other', 'teams cooperate every day'],
      },
      {
        level: 2,
        id: 'seasonality',
        above: 'Seasonality & Cycles',
        below: 'Iterative Project Cycles',
        insight: 'Work moves in seasons: plant, grow, harvest, rest.',
        aboveMeans: 'The principle that work moves in seasons: plant, grow, harvest, rest. How clearly is this rhythm recognised and planned for?',
        aboveScale: ['always "on", no cycles planned', 'clear cycles planned in advance'],
        belowMeans: 'Whether projects actually run in cycles: plan, build, review, rest, then begin again.',
        belowScale: ['work never pauses or gets reviewed', 'every project ends with a review and a rest'],
      },
      {
        level: 3,
        id: 'growth',
        above: 'Growth & Adaptation',
        below: 'Employee Development & Adaptability',
        insight: 'What does not adapt to its environment does not grow.',
        aboveMeans: 'The principle that living things grow by adapting to change. How clearly are learning and adapting valued?',
        aboveScale: ['change is resisted', 'growth and change are core values'],
        belowMeans: 'Whether people actually get development (coaching, new skills, stretch roles) and adapt when things change.',
        belowScale: ['no development, slow to adapt', 'people grow and adapt quickly'],
      },
      {
        level: 4,
        id: 'balance',
        above: 'Balance & Harmony',
        below: 'Balanced Scorecard & Organizational Health',
        insight: 'Health is balance across every part, not excellence in one.',
        aboveMeans: 'The principle that health is balance across every part, not excellence in one. How clearly is balance valued: money, people, customers and growth together?',
        aboveScale: ['only one thing matters, often money', 'balance is an explicit goal'],
        belowMeans: 'Whether every part is actually measured and looked after. A balanced scorecard tracks money, customers, processes and people side by side.',
        belowScale: ['one number is tracked', 'every part is measured and cared for'],
      },
    ],
  },
};

// Properties a robust "Below" must have.
export const BELOW_PROPERTIES = [
  {
    id: 'autonomy',
    name: 'Boundary-Protected Autonomy',
    description:
      'Set hard boundaries Above and let the Below operate freely within them. ' +
      'Micromanagement destroys the feedback loops.',
  },
  {
    id: 'signal',
    name: 'High Sensitivity to Signal',
    description:
      'The Below is the primary generator of data. Failures are reported as system ' +
      'insights, not punishable offenses.',
  },
  {
    id: 'standardization',
    name: 'Maintenance of Standardization',
    description:
      'Variability in execution equals variability in results. Ten ways of doing one task ' +
      'means the system has lost its likeness to the design.',
  },
];

// Architectural health checklist for the Below.
export const HEALTH_CHECKLIST = [
  {
    id: 'coherence',
    name: 'Coherence',
    question: 'Does the worker know why their task matters to the Above?',
    healthy: 'Everyone can explain how their task serves the strategy.',
    symptom: 'The worker sees tasks as arbitrary "busy work."',
  },
  {
    id: 'resilience',
    name: 'Resilience',
    question: 'Can the team adapt to a problem without waiting for the Above?',
    healthy: 'The team solves local problems inside the guardrails.',
    symptom: 'Everything stops until a supervisor gives an order.',
  },
  {
    id: 'transparency',
    name: 'Transparency',
    question: 'Is the team comfortable reporting a process failure?',
    healthy: 'Failures surface quickly and are treated as system insights.',
    symptom: 'Mistakes are hidden or blamed on other teams.',
  },
];

export const PRACTICES = {
  reset: {
    name: 'The Reset',
    description:
      'A routine, periodic audit of how things are actually done versus how the Above ' +
      'designed them. Entropy makes the Below drift; the Reset corrects it.',
  },
  gembaWalk: {
    name: 'The Gemba Walk',
    description:
      'The Above observes the Below in its natural state, rather than relying on reports ' +
      'written by the Middle.',
  },
  directReporting: {
    name: 'Direct Reporting',
    description:
      'Channels for the Below to signal issues directly to the Above, preventing the ' +
      '"Telephone Effect" where bad news is sanitized on the way up.',
  },
};

export const EXECUTION_SUMMARY = [
  'Stop over-complicating: if the Below cannot explain the strategy in one sentence, the translation from the Middle has failed.',
  'Focus on trait-based recruitment: a struggling Below is often a recruitment issue, not a training issue.',
  'Respect the physics: design for human capacity, fatigue and resource limits.',
];

export function getFramework() {
  return {
    law: LAW,
    systems: SYSTEMS,
    belowProperties: BELOW_PROPERTIES,
    healthChecklist: HEALTH_CHECKLIST,
    practices: PRACTICES,
    executionSummary: EXECUTION_SUMMARY,
  };
}
