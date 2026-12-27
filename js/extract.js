// Finds tasks in meeting notes using the rules in PRD.md section 4.
// No page access here: text and a meeting date go in, a list of tasks comes out.
// Dates are "YYYY-MM-DD" strings, and all date arithmetic is in UTC.
const TaskExtractor = (() => {
  'use strict';

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const WEEKDAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
  const SHORT_WEEKDAY = '(?:sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)';
  const DAY = '\\d{1,2}(?:st|nd|rd|th)?';
  const CALENDAR_DATE = `(?:(?:${WEEKDAY}|${SHORT_WEEKDAY}),?\\s+)?(?:${DAY}\\s+${MONTH}|${MONTH}\\s+${DAY})(?:,?\\s+\\d{4})?`;
  // Stops a match ending part-way through something longer, such as "Friday's" or "20 Jan 27".
  const DATE_END = `(?![\\p{L}\\d'/-]|,?\\s+\\d)`;

  const BY_DATE = new RegExp(`(?<![\\p{L}\\d])by\\s+(${CALENDAR_DATE}|${WEEKDAY}|${SHORT_WEEKDAY}|today|tomorrow)${DATE_END}`, 'iu');
  const DATE_AT_END = new RegExp(`(?<=^|\\s)(?:on\\s+)?(${CALENDAR_DATE}|${WEEKDAY}|today|tomorrow)[.!)]*$`, 'iu');
  // "notes from Monday" or "every Friday" is not a due date. A missing date beats a wrong one.
  const NOT_A_DUE_DATE = /(?:^|\s)(?:from|since|until|till|for|before|after|of|next|last|this|every|each|to|the|and|or|through|by)$/i;

  const BULLET = /^\s*(?:(?:[-*•◦▪–—]|\d+[.)])\s*)?(?:\[[ x]?\]\s*)?/i;
  const TASK_LABEL = /^(?:action|task|to do)\s*:\s*/i;
  const NOT_TASK = /^(?:decision\s*:|discussed\b|note\s*:|fyi\b)/i;
  // "must be" is left out: in "Report must be sent", the report is not the owner.
  const ASSIGNMENT = /^(.+?)\s+(?:to|will|needs\s+to|must(?!\s+be\b))\s+(.+)$/i;
  const OBLIGATION = /\b(?:needs?\s+to|must)\b/i;
  const NO_OBLIGATION = /\b(?:no|don't)\s+need\s+to\b/i;
  const OPENING_OBLIGATION = /^(?:(?:we|i|team)\s+)?(?:needs?\s+to|must)\s+/i;

  // Words that start an instruction, such as "Send the budget".
  const ACTION_WORDS = new Set((
    'add agree analyse analyze approve arrange ask assign audit book build buy call cancel capture ' +
    'change chase check circulate clarify clean close collect compare complete confirm connect ' +
    'contact coordinate copy correct create decide define delete deliver deploy design develop ' +
    'distribute document draft edit email escalate estimate explore export file finalise finalize ' +
    'find finish fix follow forward gather get give hire identify implement improve inform install ' +
    'look take ' +
    'interview introduce investigate invite launch make measure meet move negotiate open order ' +
    'organise organize pay phone plan post prepare print process publish purchase push put read ' +
    'rebuild recruit remind remove rename renew repair replace reply report request research reserve ' +
    'resolve respond review revise run schedule send set share sign speak start submit summarise ' +
    'summarize support talk tell test track train translate update upgrade upload use verify visit write'
  ).split(' '));
  // Action words that are often nouns or adjectives: "Test results were good", "Open items".
  const ALSO_NOUNS = new Set((
    'audit book build call change clean close complete contact copy correct design document draft ' +
    'email export file find finish fix forward interview launch move open order pay phone plan post ' +
    'print process purchase push report request research review run schedule set sign start support ' +
    'test track train update upgrade upload use visit'
  ).split(' '));
  // After one of those, these openings show it is an instruction after all.
  const CLEAR_OBJECT = /^(?:the|an?|all|our|their|his|her|my|your|this|that|these|those|any|each|every|it|them|up|anything|everything|something)\b/i;
  const NOUN_USE = /^(?:from|with|of|on|in|for|to|at|by|about|and|or|results?|items?|issues?|points?|questions?|meetings?|dates?|status|notes?)\b/i;
  const STATEMENT = /^(?:\S+\s+){0,2}(?:still|is|was|were|are|has|have|had|went|goes|looks?|looked|seems?|needs?|works?|worked|working|came|took|moved|slipped|delayed|passed|failed|completed|done|approved|rejected|cancelled|postponed|received|sent|shared|signed|agreed|finished|shipped|started|closed|late|good|ready)\b/i;
  const LEAD_IN = /^(?:(?:yes|ok|okay|so|then|also|and|next|finally|first|please|remember\s+to|(?:don't|do\s+not)\s+forget\s+to)\b[,:]?\s+)+/i;
  // "Build it" does not say what the task is.
  const ONLY_A_PRONOUN = /^(?:it|them|this|that|these|those)[\s.!]*$/i;

  // Splits a line into sentences, and into the items of a list written on one line.
  const SENTENCE_END = /(?<=(?<!\b(?:mr|mrs|ms|dr|st|no|vs|approx|e\.g|i\.e|etc|\p{L}|\d{1,2}))[.!?]["')]*)\s+(?=\p{Lu}|\d{1,2}[.)]\s+\p{L})|(?<=:)\s+(?=\d{1,2}[.)]\s+\p{L})/iu;
  const LIST_BULLET = /^\s*(?:[-*•◦▪–—]|\d+[.)]\s|\[[ x]?\])/im;

  const NAME = /^\p{Lu}[\p{L}'-]*(?:\s+\p{Lu}[\p{L}'-]*)?$/u;
  const SPEAKER = /^Speaker\s+\d{1,2}$/;
  const GROUP = /^(?:we|i|team)$/i;
  const NOT_NAMES = new Set((
    'we i team need needs plan plans planning want wants have has had try trying going remember ' +
    'agreed decided discussed asked hope hoping aim aiming ready due able happy next back up ' +
    'thanks welcome according add talk speak reply respond send move moved switch return listen ' +
    'write go get how what when where who why it this that these those there they he she you ' +
    'the a an and but if then also no nobody everyone someone action task note decision ' +
    'meeting meetings notes minutes agenda'
  ).split(' '));

  const toIso = (date) => date.toISOString().slice(0, 10);

  function addDays(iso, days) {
    const date = new Date(`${iso}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return toIso(date);
  }

  // Returns null for dates that do not exist, such as 31 Feb.
  function makeDate(year, month, day) {
    const date = new Date(Date.UTC(year, month, day));
    return date.getUTCMonth() === month && date.getUTCDate() === day ? toIso(date) : null;
  }

  function resolveDate(text, meetingDate) {
    const value = text.toLowerCase();
    if (value === 'today') return meetingDate;
    if (value === 'tomorrow') return addDays(meetingDate, 1);

    const dayMatch = value.match(/\b\d{1,2}(?!\d)/);
    if (!dayMatch) {
      const weekday = WEEKDAYS.indexOf(value.slice(0, 3));
      const meetingWeekday = new Date(`${meetingDate}T00:00:00Z`).getUTCDay();
      return addDays(meetingDate, (weekday - meetingWeekday + 7) % 7);
    }

    const day = Number(dayMatch[0]);
    const month = MONTHS.indexOf(value.match(new RegExp(`\\b${MONTH}\\b`))[0].slice(0, 3));
    const yearMatch = value.match(/\b\d{4}\b/);
    if (yearMatch) return makeDate(Number(yearMatch[0]), month, day);

    // No year: the next one on or after the meeting. Looks 8 years ahead for 29 Feb.
    const firstYear = Number(meetingDate.slice(0, 4));
    for (let year = firstYear; year <= firstYear + 8; year += 1) {
      const date = makeDate(year, month, day);
      if (date && date >= meetingDate) return date;
    }
    return null;
  }

  function takeDueDate(text, meetingDate) {
    let match = text.match(BY_DATE);
    if (!match) {
      match = text.match(DATE_AT_END);
      if (match && NOT_A_DUE_DATE.test(text.slice(0, match.index).trimEnd())) match = null;
    }
    const dueDate = match && resolveDate(match[1], meetingDate);
    if (!dueDate) return { text, dueDate: null };
    return {
      text: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`,
      dueDate
    };
  }

  function isName(text) {
    if (SPEAKER.test(text)) return true;
    const words = text.toLowerCase().split(/\s+/);
    // "Design" and "Support" alone can be teams. "Ask Omar" is an action, not a name.
    const team = words.length === 1 && (words[0] === 'design' || words[0] === 'support');
    return NAME.test(text) && !NOT_NAMES.has(words[0]) && (team || !ACTION_WORDS.has(words[0]));
  }

  // Returns the instruction in "Then send the budget", or null if there is none.
  function findAction(text) {
    const action = text.replace(LEAD_IN, '');
    const [, word, rest] = action.match(/^(\p{L}+)\s+(.+)$/u) || [];
    if (!word || !ACTION_WORDS.has(word.toLowerCase())) return null;
    if (/[?:]$/.test(action) || ONLY_A_PRONOUN.test(rest)) return null;
    if (ALSO_NOUNS.has(word.toLowerCase()) && !CLEAR_OBJECT.test(rest)
      && (NOUN_USE.test(rest) || STATEMENT.test(rest))) return null;
    return action;
  }

  // Splits "Sara to send the budget" into an owner and the rest.
  // Returns null when the line does not start that way.
  function splitAssignment(text) {
    const match = text.match(ASSIGNMENT);
    if (!match) return null;
    const [, subject, rest] = match;
    if (GROUP.test(subject)) return { owner: null, rest };
    if (subject.split(/\s+and\s+/i).every(isName)) {
      return { owner: subject.replace(/\s+/g, ' '), rest };
    }
    return null;
  }

  function tidy(text) {
    const clean = text
      .replace(/\(\s*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,;:!?)]+)(?=\s|$)/g, '$1')
      .replace(/^[\s,;:-]+|[\s.,;:-]+$/g, '');
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  function extractSentence(sentence, meetingDate, allowActions) {
    const text = sentence.replace(BULLET, '').trim();
    const labelled = TASK_LABEL.test(text);
    if (!labelled && NOT_TASK.test(text)) return null;

    const body = text.replace(TASK_LABEL, '');
    const assignment = splitAssignment(body);
    const action = allowActions && !assignment ? findAction(body) : null;
    const isTask = labelled || assignment || action
      || (OBLIGATION.test(body) && !NO_OBLIGATION.test(body))
      || BY_DATE.test(body);
    if (!isTask) return null;

    const due = takeDueDate(assignment ? assignment.rest : action || body, meetingDate);
    const description = tidy(due.text.trim().replace(OPENING_OBLIGATION, '')) || tidy(body);
    if (!description) return null;
    return {
      description,
      owner: assignment ? assignment.owner : null,
      dueDate: due.dueDate
    };
  }

  function extractLine(line, meetingDate, isTitle) {
    const text = line.replace(/’/g, "'").replace(BULLET, '').trim();
    // Sentences after "Decision:" or "Note:" explain it, so an action word there is not enough.
    const allowActions = !isTitle && !NOT_TASK.test(text);
    const tasks = text.split(SENTENCE_END).map((sentence) => {
      const task = extractSentence(sentence, meetingDate, allowActions);
      return task && { ...task, source: sentence.replace(BULLET, '').trim() };
    }).filter(Boolean);
    // One task keeps the whole line as its source. Several each show their own sentence.
    if (tasks.length === 1) tasks[0].source = line.replace(BULLET, '').trim();
    return tasks;
  }

  function extractTasks(notes, meetingDate) {
    const lines = notes.trimStart().split(/\r\n|\r|\n/);
    // Above a bulleted list, the first line is a title such as "Review meeting", not an action.
    const titled = suggestTitle(notes) !== '' && LIST_BULLET.test(lines.slice(1).join('\n'));
    return lines.flatMap((line, index) => extractLine(line, meetingDate, titled && index === 0));
  }

  // The first line is the suggested title, unless it is a bullet.
  function suggestTitle(notes) {
    const firstLine = notes.trimStart().split(/[\r\n]/, 1)[0];
    return firstLine.match(BULLET)[0].trim() ? '' : firstLine.trim();
  }

  return { extractTasks, suggestTitle };
})();
