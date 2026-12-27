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

  const NAME = /^\p{Lu}[\p{L}'-]*(?:\s+\p{Lu}[\p{L}'-]*)?$/u;
  const SPEAKER = /^Speaker\s+\d{1,2}$/;
  const GROUP = /^(?:we|i|team)$/i;
  const NOT_NAMES = new Set((
    'we i team need needs plan plans planning want wants have has had try trying going remember ' +
    'agreed decided discussed asked hope hoping aim aiming ready due able happy next back up ' +
    'thanks welcome according add talk speak reply respond send move moved switch return listen ' +
    'write go get how what when where who why it this that these those there they he she you ' +
    'the a an and but if then also no nobody everyone someone action task note decision'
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
    return SPEAKER.test(text) || NAME.test(text) && !NOT_NAMES.has(text.split(/\s+/)[0].toLowerCase());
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
      .replace(/\s+([.,;:!?)])/g, '$1')
      .replace(/^[\s,;:-]+|[\s.,;:-]+$/g, '');
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  function extractLine(line, meetingDate) {
    const text = line.replace(/’/g, "'").replace(BULLET, '').trim();
    const labelled = TASK_LABEL.test(text);
    if (!labelled && NOT_TASK.test(text)) return null;

    const body = text.replace(TASK_LABEL, '');
    const assignment = splitAssignment(body);
    const isTask = labelled || assignment
      || (OBLIGATION.test(body) && !NO_OBLIGATION.test(body))
      || BY_DATE.test(body);
    if (!isTask) return null;

    const due = takeDueDate(assignment ? assignment.rest : body, meetingDate);
    const description = tidy(due.text.trim().replace(OPENING_OBLIGATION, '')) || tidy(body);
    if (!description) return null;
    return {
      description,
      owner: assignment ? assignment.owner : null,
      dueDate: due.dueDate,
      source: line.replace(BULLET, '').trim()
    };
  }

  function extractTasks(notes, meetingDate) {
    return notes.split(/\r\n|\r|\n/).map((line) => extractLine(line, meetingDate)).filter(Boolean);
  }

  // The first line is the suggested title, unless it is a bullet.
  function suggestTitle(notes) {
    const firstLine = notes.trimStart().split(/[\r\n]/, 1)[0];
    return firstLine.match(BULLET)[0].trim() ? '' : firstLine.trim();
  }

  return { extractTasks, suggestTitle };
})();
