# Meeting Notes to Tasks: Product Requirements

Status: approved on 27 December 2026. The first version was built the same day and is live at <https://meeting-notes-to-tasks.netlify.app>. Real phone checks and the accuracy test on real notes are still to do.
Look and layout are covered in [DESIGN.md](DESIGN.md).

## 1. Purpose

Paste meeting notes into a web page and get a task list, with an owner and due date for each task. Check the list, fix anything the app got wrong, save it, and tick tasks off as they are done.

## 2. Users

Team leads, project coordinators and anyone else who takes notes in meetings and follows up afterwards.

Each person uses the app alone, on a laptop, a phone or both. There is no login, sharing or syncing, so **a laptop and a phone each keep their own separate list**.

## 3. Problems it solves

| Problem | How the app helps |
|---|---|
| **Buried actions:** tasks get lost in long notes | Finds likely tasks and lists them |
| **Unclear ownership and deadlines** | Shows an owner and due date for each task, and marks any that are missing |
| **No follow-through** after the meeting | Keeps every open task in one list and marks overdue ones |

### How we will know it works

Test the app on five real sets of meeting notes, with private details changed, that were not used to write the rules:

- It finds at least 80% of the tasks a person would pick out.
- No more than 1 in 5 of the tasks it suggests are wrong.
- Going from pasted notes to saved tasks takes under 2 minutes per meeting.

If it misses the first two targets, fix the rules before adding any feature.

**Results so far (28 December 2026): the accuracy targets are not met.** The app was scored on real notes that software and community teams have published online.

| Notes | Tasks found | Wrong suggestions |
|---|---|---|
| Ten sets, before the latest rule changes | 16 of 44 (36%) | 14 of 37 (38%) |
| The same ten sets, after the changes | 36 of 44 (82%) | 8 of 57 (14%) |
| **Eight new sets, not seen while changing the rules** | **18 of 30 (60%)** | **10 of 34 (29%)** |

The last row is the fair score, because the rules were tuned on the first ten sets. The rules before these changes scored 17 of 30 (57%) on the same eight sets, with 6 of 28 (21%) wrong. Three faults found in that run were then fixed, which gave 20 of 30 (67%) and 5 of 31 (16%), but those notes were no longer unseen. Claude Code chose the expected tasks before each run, and nobody checked them independently. Notes from the user's own meetings have not been scored.

## 4. Core feature: find tasks in notes

1. The user pastes notes and selects **Extract tasks**.
2. The app applies built-in rules to each line. It does not use AI or send the notes anywhere.
3. A review list shows the tasks found. The user can edit, remove or add tasks. Below it, every other line of the notes is listed as "not picked as tasks", with an **Add** button.
4. Nothing is saved until the user selects **Save tasks**.

Expected input is short, rough English bullets. A line with several sentences is checked one sentence at a time, so it can give more than one task.

### Rules for finding tasks

Rules are checked in this order. Capital letters do not matter, except in names.

| Order | Line | Result |
|---|---|---|
| 1 | Starts with "Action:", "Action item:", "Task:" or "To do:", or is a bullet under a heading such as "Action items" or "Next steps" | Task |
| 2 | Starts with "Decision:", "Discussed", "Note:" or "FYI" | Not a task |
| 3 | Starts with a name, "We", "I" or "Team", then "to", "will", "is going to", "needs to" or "must" | Task, with the name as owner if there is one |
| 4 | Contains "need to", "needs to" or "must", but not "no need to" or "don't need to". Or says someone "will", "should" or is "planning to" do an action, such as "Will follow up with the vendor" | Task |
| 5 | Contains "by" followed by a date or weekday | Task |
| 6 | Starts with a common action word, such as "Send", "Book", "Fix" or "Review" | Task, with "No owner" |
| 7 | Anything else | Not a task |

- **Name:** one or two words that each start with a capital letter, or a handle such as "@sara". "We", "I", "Team" and common opening words such as "Need", "Plan" and "Want" are not names. "Speaker" followed by a number, such as "Speaker 2", also counts as a name.
- **Owner:** taken from "Name to", "Name will", "Name needs to" or "Name must", including after "Action:". "Must be" does not give an owner, because in "Report must be sent" the report is not a person. "Sara and Omar to ..." gives one task owned by "Sara and Omar". If no name is found, the task shows "No owner".
- **Owner above a list:** in "Sara will:" followed by bullets, Sara owns each task found below. "Sara:" or "Sara" alone works the same way if Sara is listed under "Attendees" or "Present". Otherwise the word could be a topic, such as "Website:", so no owner is set.
- **Owner before a colon:** "Sara: send the budget" gives Sara as the owner if Sara is a listed attendee or the line is under "Action items". Otherwise it is still a task, with "Sara:" left in the text and "No owner".
- **Not a commitment:** "Sara will be away", "Sara will not attend", questions, and lines such as "people who need to travel" are not tasks.
- **Under "Action items":** each main bullet is one task. Bullets nested below it follow the normal rules.
- **Headings and attendees:** Markdown headings (lines starting with "#") and lists of attendees are never tasks.
- **Action words:** a fixed list in `js/extract.js`. "Please", "Then", "Yes,", "Remember to" and similar openings before the word are skipped. These are not tasks: a question, a heading that ends in a colon, "Build it" with nothing more specific, and a line where the word is really a noun, such as "Test results were good" or "Update from Omar".
- **After "Decision:", "Discussed", "Note:" or "FYI":** later sentences on the same line do not count as tasks because of an action word alone.
- **Title:** when the first line is a title above a bulleted list, an action word in it does not make it a task. "Meeting", "Notes", "Minutes" and "Agenda" are not names.
- **Description:** bullet marks, labels such as "Action:", the owner and the due date are removed. "Sara to send revised budget by Friday" becomes "Send revised budget".

### Lines not picked as tasks

The rules miss some tasks, so the review screen shows what they left out.

- The list has every line that gave no task. When a line gives several tasks, any sentence left over is listed too. Only the title, headings the rules used (such as "Attendees" or "Action items") and lines with no words are left out.
- **Add** puts the line at the end of the review list, worded as in the notes, with "No owner" and "No date" until the user fills them in.
- Removing an added task puts its line back in the list.
- Lines that are not added are not saved as tasks. They stay in the meeting's original notes.

### Rules for dates

- Recognised: "20 Jan", "Jan 20", "20th Jan", "Jan 20th", "20 January 2027", weekdays, "today" and "tomorrow".
- Dates are worked out from the **meeting date**, not the day the notes are pasted.
- A weekday, or a date with no year, means the next one on or after the meeting date.
- Anything else, such as "end of month" or "20/01/2027", is left in the description and the task shows "No date". A missing date is easier to spot than a wrong one.

### Meeting title and date

If the first line is not a bullet, it is suggested as the title. The meeting date starts as today and is not guessed from the notes. Both can be edited before **Extract tasks**. The review list shows the meeting date, because every due date depends on it.

## 5. Small features

1. **Filters:** filter tasks by owner and by status (open, done, overdue). A task is overdue when it is open and its due date is before today. Owner names that differ only in capitals or extra spaces count as the same person.
2. **Copy tasks:** copies the tasks currently shown as plain text, grouped by owner, ready to paste into an email or chat.

Example of copied text:

```text
Omar
- Book the venue (due 20 Jan 2027)

Sara
- Send revised budget (due 15 Jan 2027)

No owner
- Update the client contact list (no date)
```

## 6. Screens

| Screen | What the user can do |
|---|---|
| **Tasks** (home) | See all tasks, filter them, tick them off, edit, delete, and copy them |
| **New meeting** | Paste notes, find tasks, then review and save |
| **Meetings** | See past meetings and open one to read its original notes and tasks, add a task that was missed, or delete it |

### Behaviour to handle

- **No tasks yet:** Tasks explains what the app does and links to New meeting.
- **No tasks found in notes:** the pasted notes stay in place, and the user can add tasks by hand.
- **No filter matches:** a message and a **Clear filters** button are shown.
- **Leaving with unsaved work:** the app warns before pasted notes or reviewed tasks are lost.
- **Deleting a task:** asks first.
- **Deleting a meeting:** asks first, and states how many tasks will be deleted with it.
- **Saving fails** because browser storage is full or blocked: a clear message is shown and the user's work stays on screen.
- **Open in two tabs:** a change in one tab must not wipe out a change made in the other.

## 7. Data stored

Data is saved in the browser's `localStorage`, so it is still there after a refresh or restart.

**Meeting**

| Field | Required | Notes |
|---|---|---|
| id | Yes | Created by the app |
| title | Yes | "Untitled meeting" if left blank |
| date | Yes | Defaults to today |
| notes | Yes | Original text, unchanged |

**Task**

| Field | Required | Notes |
|---|---|---|
| id | Yes | Created by the app |
| meetingId | Yes | The meeting it came from |
| description | Yes | Cannot be blank |
| owner | No | Shown as "No owner" when blank |
| dueDate | No | Shown as "No date" when blank |
| done | Yes | Starts as not done |

Overdue is worked out when tasks are shown, not stored. A version number is saved with the data so the format can change later.

**Limits to know about:** clearing browser data deletes everything, and there is no backup. Data does not move between browsers or devices, and private browsing windows do not keep it. Anyone using the same browser profile can see it.

**iPhone and Mac Safari:** Safari can delete a site's saved data after 7 days of browser use without a visit to that site. Adding the app to the iPhone Home Screen avoids this, so the app should recommend it to iPhone users.

## 8. Technical limits

- Plain HTML, CSS and JavaScript. No frameworks, libraries or build step.
- Put online as plain files at one secure (https) web address, used by both laptop and phone. Anyone with the address can open the app, but not see another person's notes.
- Needs an internet connection to open. Once open, finding and saving tasks works without one.
- Makes no requests to outside services, including for fonts or analytics.
- Meant for current versions of Chrome and Edge on a laptop, Safari on iPhone, and Chrome on Android. The real phone checks are still to do. Other browsers may work but are not checked in this version.

## 9. Not in this version

AI, Zoom or Teams transcripts, login, sharing, syncing, reminders, priorities, tags, subtasks, calendar links, dark mode, and notes in languages other than English.

Also cut or left out after the product review:

- Dates written in numbers, such as 20/01/2027
- Guessing the meeting date from the notes
- **Undo** after deleting a task
- Checking Firefox, and Safari on a Mac
- Opening the app without an internet connection
- Editing a meeting's title, date or notes after saving
- Warning when the same notes are pasted twice

**First in line for the next version:** backing up data to a file and restoring it.

## 10. What done looks like

The first version is done when all of these are true.

**Finding tasks:** with a meeting date of 12 January 2027, this sample gives exactly the three tasks below.

```text
Weekly Ops Meeting - 12 Jan
- Discussed Q1 budget, slightly over on travel
- Sara to send revised budget by Friday
- Decision: move the launch to 2 Feb
- Action: Omar to book the venue by 20 Jan
- Need to update the client contact list
```

| Description | Owner | Due date |
|---|---|---|
| Send revised budget | Sara | 15 Jan 2027 |
| Book the venue | Omar | 20 Jan 2027 |
| Update the client contact list | No owner | No date |

**Everything else.** A tick means it was checked during building, in a desktop browser. The rest are still to be done or fully checked.

- [ ] The targets in "How we will know it works" are met. Tested on real notes on 28 December 2026 and **not met**: see section 3.
- [x] Tasks can be edited, removed and added during review, and only saved ones appear in Tasks.
- [x] Every line not picked as a task is listed in review and can be added.
- [x] A missed task can be added to a saved meeting, and saved tasks can be edited.
- [x] Meetings, tasks and done status are unchanged after a refresh and a browser restart.
- [x] Owner and status filters work alone and together.
- [x] A task due yesterday is overdue. One due today is not, and neither is a done task.
- [x] **Copy tasks** copies only the tasks shown, in the format in section 5.
- [x] Each task links to its meeting, where the original notes are unchanged.
- [x] Deleting a task or a meeting asks first.
- [x] With the app open in two tabs, a change in each tab is kept in both.
- [ ] Every item under "Behaviour to handle" works as described.
- [x] Notes containing HTML are shown as plain text and never run.
- [ ] All screens work at 360 px wide without sideways scrolling, and by keyboard alone.
- [x] The browser's network panel shows no requests to outside services.
- [ ] On a real phone, a user can open the web address, paste notes, save tasks, tick one off, copy the list, and find everything still there after closing and reopening the browser.
- [ ] On iPhone, the app also works from the Home Screen and keeps its data there.

## 11. Approved choices and open items

These details did not come up in the interview. They were approved with this document.

1. Deleting a meeting also deletes its tasks.
2. **Copy tasks** follows the current filters.
3. Tasks opens showing open tasks, including overdue ones, with the earliest due date first and undated tasks last.
4. The 80%, 1 in 5 and 2 minute targets in section 3 are starting points, not measured figures.

**Decided:** the laptop and phone keep separate lists.

**Decided since approval:** the app is hosted on Netlify, and should work on both iPhone and Android.

**Still needed**

1. **Phone checks:** on a real iPhone and a real Android phone.
2. **Test notes:** five real sets of meeting notes, with names and private details changed.
