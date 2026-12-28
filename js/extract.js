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
  const TASK_LABEL = /^(?:action(?:\s+(?:item|point))?|task|to do)\s*:\s*/i;
  const NOT_TASK = /^(?:decision\s*:|discussed\b|note\s*:|fyi\b)/i;
  // "must be" is left out: in "Report must be sent", the report is not the owner.
  const ASSIGNMENT = /^(.+?)\s+(to|will|(?:is|are)\s+going\s+to|needs\s+to(?!\s+be\b)|must(?!\s+be\b))\s+(.+)$/i;
  // "Sara will not be there" and "Sara will be away" are news, not tasks.
  const NOT_A_PROMISE = /^(?:not|never|likely)\b|^be\s+(?!\p{L}+ing\b|responsible\b|in\s+charge\b)/iu;
  const OBLIGATION = /\b(?:needs?\s+to|must)\b/i;
  const NO_OBLIGATION = /\b(?:no|don't)\s+need\s+to\b/i;
  const ADVERBS = '(?:(?:also|then|now|probably|first|next|just|still)\\s+)*';
  const WILL = new RegExp(`(?:(?:^|[,;:]\\s+|\\s[-–—]\\s+|\\b(?:he|she|they|we|i)\\s+)will|\\b(?:he|she|they|we|i)'ll)\\s+${ADVERBS}(\\p{L}+)`, 'iu');
  const SHOULD = new RegExp(`\\bshould\\s+${ADVERBS}(\\p{L}+)(?:\\s+(\\p{L}+))?`, 'iu');
  const PLANNING = /^(?:(?:we|i)(?:'re|'m|\s+are|\s+am)?\s+)?(?:plan|planning|going)\s+to\s+(\p{L}+)/iu;
  const FOLLOWING_UP = /^following\s+up\s+(?:on|with)\s/i;
  const NEED_SOMETHING = /^needs?\s+(?!to\b)\S+\s+\S/i;
  const PAST_FORM = /(?:ed|set|done|sent|made|written|built|kept|put|given|taken)$/i;
  // In "people who need to travel", the obligation only describes someone.
  const DEPENDENT = /\b(?:if|who|whom|whose|how|what|when|whether|why|like|because|since|that|which)\b/i;
  const QUESTION = /\?["')]*$/;
  // Openings removed from the description: "We should call Bob" becomes "Call Bob".
  const OPENING = new RegExp(`^(?:(?:(?:we|i|team)\\s+)?(?:needs?\\s+to|must)|(?:(?:we|i|he|she|they)\\s+)?will|(?:we|i|he|she|they)'ll|(?:(?:we|i|someone|somebody)\\s+)?should(?!\\s+be\\b)|(?:(?:we|i)(?:'re|'m|\\s+are|\\s+am)?\\s+)?(?:plan|planning|going)\\s+to)\\s+${ADVERBS}`, 'i');

  // Words that start an instruction, such as "Send the budget".
  const ACTION_WORDS = new Set((
    'add agree analyse analyze approve arrange ask assign audit book build buy call cancel capture ' +
    'change chase check circulate clarify clean close collect compare complete confirm connect ' +
    'contact coordinate copy correct create decide define delete deliver deploy design develop ' +
    'distribute document draft edit email escalate estimate explore export file finalise finalize ' +
    'find finish fix follow forward gather get give hire identify implement improve inform install ' +
    'look take archive attend back backfill borrow bring bump collate communicate continue convert ' +
    'cut demo determine disable double-check enable engage ensure evaluate extend figure fill flag ' +
    'handle hold host increase integrate keep let link list log maintain merge migrate monitor ' +
    'notify offer outline pick ping prioritise prioritize promote propose provide raise reach rebook ' +
    'recheck reconsider record redesign reduce refactor refresh register remake reopen ' +
    'reschedule restart revisit rewrite rework save select set simplify solicit sort switch sync ' +
    'transfer trial try turn tweak validate vote watch ' +
    'interview introduce investigate invite launch make measure meet move negotiate open order ' +
    'organise organize pay phone plan post prepare print process publish purchase push put read ' +
    'rebuild recruit remind remove rename renew repair replace reply report request research reserve ' +
    'resolve respond review revise run schedule send set share sign speak start submit summarise ' +
    'summarize support talk tell test track train translate update upgrade upload use verify visit write'
  ).split(' '));
  // Clear enough after "will", "should" or "plan to", but not alone: "Discuss budget" is an agenda item.
  const PROMISE_WORDS = new Set([...ACTION_WORDS, 'discuss', 'do', 'release', 'proceed', 'work', 'help', 'consider']);
  // Action words that are often nouns or adjectives: "Test results were good", "Open items".
  const ALSO_NOUNS = new Set((
    'audit book build call change clean close complete contact copy correct design document draft ' +
    'email export file find finish fix forward interview launch move open order pay phone plan post ' +
    'print process purchase push report request research review run schedule set sign start support ' +
    'test track train update upgrade upload use visit back bump cut demo experiment flag host ' +
    'increase link list log monitor offer outline pick promote raise reach record redesign register ' +
    'release rework save sort switch sync transfer trial turn vote watch'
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

  const NAME = /^(?:\p{Lu}[\p{L}'-]*(?:\s+\p{Lu}[\p{L}'-]*)?|@[\w-]+)$/u;
  const SPEAKER = /^Speaker\s+\d{1,2}$/;
  const GROUP = /^(?:we|i|team)$/i;
  const NOT_NAMES = new Set((
    'we i team need needs plan plans planning want wants have has had try trying going remember ' +
    'agreed decided discussed asked hope hoping aim aiming ready due able happy next back up ' +
    'thanks welcome according add talk speak reply respond send move moved switch return listen ' +
    'write go get how what when where who why it this that these those there they he she you ' +
    'the a an and but if then also no nobody everyone someone action task note decision ' +
    'meeting meetings notes minutes agenda link links agreement click access introduction intro ' +
    'approval proposal response related changes thank attendees attending present participants ' +
    'actions tasks steps summary status topic topics question questions update updates'
  ).split(' '));

  const HEADING = /^\s*#{1,6}\s/;
  // Every bullet under one of these headings is a task.
  const ACTION_HEADING = /^(?:(?:key|new|open)\s+)?(?:action\s+(?:items?|points?)|actions?|next\s+steps?|to[\s-]?dos?|tasks|follow[\s-]?ups?)\s*:?$/i;
  const NOTHING = /^(?:none|n\/?a|nothing|no\s+(?:action|actions|items|tasks)\b.*|tb[cd])[\s.]*$/i;
  const ATTENDANCE = /^(?:attendees|attending|attendance|in\s+attendance|present|participants)(?:\s+on\s+[^:]+)?\s*(?::\s*(.*))?$/i;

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
    const [, word, rest] = action.match(/^(\p{L}+(?:-check)?)\s+(.+)$/iu) || [];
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
    const [, subject, link, rest] = match;
    if (/^will$/i.test(link) && NOT_A_PROMISE.test(rest)) return null;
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

  // True for "will follow up", "we should fix it" and "need to call", but not in a question.
  function isCommitment(text) {
    if (QUESTION.test(text)) return false;
    const found = (pattern, accept) => {
      const match = text.match(pattern);
      return Boolean(match) && !DEPENDENT.test(text.slice(0, match.index)) && accept(match);
    };
    const promise = ([, verb]) => PROMISE_WORDS.has(verb.toLowerCase());
    return (found(OBLIGATION, () => true) && !NO_OBLIGATION.test(text))
      || found(WILL, promise)
      || found(PLANNING, promise)
      || found(SHOULD, ([, verb, next = '']) => (/^be$/i.test(verb) ? PAST_FORM.test(next)
        : /^look$/i.test(verb) ? /^(?:at|into|for)$/i.test(next) : PROMISE_WORDS.has(verb.toLowerCase())))
      || FOLLOWING_UP.test(text)
      || NEED_SOMETHING.test(text);
  }

  // Splits "Sara: send the budget" into the name and the rest.
  function splitLabel(text) {
    const [, name, rest] = text.match(/^([^:]{1,40}?)\s*:\s+(.+)$/) || [];
    return name && isName(name) ? { name, rest } : null;
  }

  // context: owner (named above the list), listed (under "Action items"), people (known names).
  function extractSentence(sentence, meetingDate, allowActions, context) {
    const text = sentence.replace(BULLET, '').trim();
    const labelled = TASK_LABEL.test(text);
    if (!labelled && NOT_TASK.test(text)) return null;

    let body = text.replace(TASK_LABEL, '');
    let { owner } = context;
    const label = splitLabel(body);
    const known = label && (context.listed || label.name.startsWith('@') || context.people.has(label.name.toLowerCase()));
    if (known) {
      owner = label.name;
      body = label.rest;
    }
    const assignment = splitAssignment(body);
    const action = allowActions && !assignment ? findAction(body) : null;
    // "Website: update the page" is a task, but "Website" may not be a person, so it stays in the text.
    const labelAction = allowActions && label && !known && findAction(label.rest) !== null;
    const isTask = labelled || assignment || action || labelAction || context.listed
      || isCommitment(body) || BY_DATE.test(body);
    if (!isTask) return null;

    const due = takeDueDate(assignment ? assignment.rest : action || body, meetingDate);
    const description = tidy(due.text.trim().replace(OPENING, '')) || tidy(body);
    if (!description) return null;
    return {
      description,
      owner: (assignment && assignment.owner) || owner,
      dueDate: due.dueDate
    };
  }

  // Returns the tasks in a line, and any text in it that the user will not see in a task.
  function extractLine(line, meetingDate, isTitle, context) {
    const text = line.replace(/’/g, "'").replace(BULLET, '').trim();
    // Sentences after "Decision:" or "Note:" explain it, so an action word there is not enough.
    const allowActions = !isTitle && !NOT_TASK.test(text);
    // A bullet under "Action items" is one task, with any later sentences as its detail.
    const sentences = context.listed ? [text] : text.split(SENTENCE_END);
    const tasks = [];
    const skipped = [];
    sentences.forEach((sentence) => {
      const task = extractSentence(sentence, meetingDate, allowActions, context);
      const source = sentence.replace(BULLET, '').trim();
      if (task) tasks.push({ ...task, source });
      else skipped.push(source);
    });
    const whole = line.replace(BULLET, '').trim();
    if (!tasks.length) return { tasks, skipped: [whole] };
    // One task keeps the whole line as its source. Several each show their own sentence.
    if (tasks.length === 1) {
      tasks[0].source = whole;
      return { tasks, skipped: [] };
    }
    return { tasks, skipped };
  }

  // Adds the people in "Sara Jones (SJ, @sara), Omar" to the set of known names.
  function addPeople(people, text) {
    const add = (name) => {
      if (!isName(name)) return;
      people.add(name.toLowerCase());
      people.add(name.split(/\s+/)[0].toLowerCase());
    };
    (text.match(/@[\w-]+/g) || []).forEach(add);
    (text.match(/\(\p{Lu}{2,3}\)/gu) || []).forEach((initials) => add(initials.slice(1, -1)));
    text.replace(/\([^)]*\)/g, '').split(/,|;|\s+and\s+|\s[-–—]\s/).forEach((name) => add(name.trim()));
  }

  // Returns the tasks, and every other line of the notes so the user can check nothing was missed.
  // Left out of both: the title, headings the rules used, and lines with no words.
  function readNotes(notes, meetingDate) {
    const lines = notes.trimStart().split(/\r\n|\r|\n/);
    // Above a bulleted list, the first line is a title such as "Review meeting", not an action.
    const titled = suggestTitle(notes) !== '' && LIST_BULLET.test(lines.slice(1).join('\n'));
    const people = new Set();
    let section = '';
    let listIndent = null;
    let owner = null;
    const tasks = [];
    const skipped = [];
    const skip = (line) => {
      if (/[\p{L}\d]/u.test(line)) skipped.push(line.replace(HEADING, '').replace(BULLET, '').trim());
    };

    lines.forEach((line, index) => {
      const text = line.replace(/’/g, "'").replace(HEADING, '').replace(BULLET, '').replace(/^[*_]+|[*_]+$/g, '').trim();
      if (!text) return;
      const bullet = line.match(BULLET)[0].trim() !== '' && !HEADING.test(line);
      const indent = line.match(/^\s*/)[0].replace(/\t/g, '    ').length;

      if (owner && !(bullet && indent > owner.indent)) owner = null;
      const attendance = text.match(ATTENDANCE);
      if (attendance || ACTION_HEADING.test(text)) {
        // Names on the same line end there. Names listed below run to the end of the list.
        section = attendance ? (attendance[1] ? '' : 'people') : 'actions';
        if (attendance && attendance[1]) {
          addPeople(people, attendance[1]);
          skip(line);
        }
        listIndent = null;
        return;
      }

      // "Sara:", "Sara will:" or, for someone at the meeting, "Sara" alone above a list.
      const [, name, mark] = text.match(/^(.+?)(\s+(?:will|to)\s*:|\s*:)?[*_]*$/i);
      const nextLine = lines.slice(index + 1).find((next) => next.trim()) || '';
      const nextIndent = nextLine.match(/^\s*/)[0].replace(/\t/g, '    ').length;
      const listFollows = LIST_BULLET.test(nextLine) && (!bullet || nextIndent > indent);
      const person = people.has(name.toLowerCase()) || name.startsWith('@');
      if (listFollows && section !== 'people' && isName(name)
        && (person || (mark && (section === 'actions' || /will|to/i.test(mark))))) {
        owner = { name, indent: bullet ? indent : -1 };
        return;
      }

      if (!bullet) section = '';
      if (section === 'people') {
        addPeople(people, text);
        skip(line);
        return;
      }
      // Headings name a topic, even when they start with an action word.
      if (HEADING.test(line)) {
        if (index > 0) skip(line);
        return;
      }
      // Bullets nested under an action are usually its details, so the normal rules decide.
      if (listIndent === null) listIndent = indent;
      const listed = section === 'actions' && (indent <= listIndent || owner !== null) && !NOTHING.test(text) && !/:$/.test(text);
      const found = extractLine(line, meetingDate, titled && index === 0, { owner: owner && owner.name, listed, people });
      tasks.push(...found.tasks);
      if (index > 0 || !suggestTitle(notes)) found.skipped.forEach(skip);
    });
    return { tasks, skipped };
  }

  const extractTasks = (notes, meetingDate) => readNotes(notes, meetingDate).tasks;

  // The first line is the suggested title, unless it is a bullet.
  function suggestTitle(notes) {
    const firstLine = notes.trimStart().split(/[\r\n]/, 1)[0];
    return firstLine.match(BULLET)[0].trim() ? '' : firstLine.trim();
  }

  return { readNotes, extractTasks, suggestTitle };
})();
