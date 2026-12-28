# Meeting Notes to Tasks: Design

Status: approved on 27 December 2026. Visual style updated the same day from the screenshots in `references/`.
Features and behaviour are covered in [PRD.md](PRD.md).

## 1. Design direction

Calm, clean and professional: a near-white page with a hint of warmth, white cards, near-black text and one teal accent. Titles are large and bold, and everything else is quiet. Red is kept for overdue tasks, errors and delete actions. Light mode only.

What we take from the screenshots in `references/`:

| Reference | What we saw | How we use it |
|---|---|---|
| **Todoist** | Near-white warm page (`#FEFDFC`), white cards on a softly tinted panel, small icon labels for dates and people | Warm page, the notes form as a white card on a pale teal panel, icon labels on task cards |
| **Google Keep** | Simple rounded cards that need no explanation, with generous space around them | One idea per card, 12 px corners, thin borders |
| **Notion** | Large, tightly spaced bold titles, warm grey panels (`#F6F5F4`), quiet grey second buttons | Title style, warm greys, borderless grey secondary buttons |

We take the style only. Their wording, pictures, icons, logos, brand colours and fonts are never copied. Icons in the app are drawn for it. The screenshots are private references and are not put online with the app.

What we avoid: gradients, heavy animation, pop-up tours and crowded dashboards.

## 2. Colour palette

| Name | Hex | Used for |
|---|---|---|
| Page | `#FDFCFA` | Page and top bar background |
| Surface | `#FFFFFF` | Cards, inputs, dialogs |
| Subtle | `#F5F3EF` | Secondary buttons, hover, neutral labels, quoted notes |
| Subtle pressed | `#EAE6DF` | Hover on secondary buttons |
| Divider | `#E8E4DD` | Card borders, lines between rows |
| Control border | `#85807A` | Input and checkbox borders |
| Text | `#24211E` | Main text, message bar background |
| Muted text | `#68625B` | Summaries, meeting names, hints |
| Teal | `#0F766E` | Main buttons, links, ticked boxes, focus outline |
| Dark teal | `#115E59` | Hover and pressed state, selected text, owner and due date labels |
| Pale teal | `#E6F2EF` | Tinted panels, selected filter or menu item, owner and due date labels |
| Red | `#B42318` | Overdue, errors, delete |
| Pale red | `#FDECEA` | Overdue label and error background |

Every text and background pair used here has a contrast ratio of at least 4.5:1. Control borders have at least 3:1. Colour is never the only signal: overdue tasks also show the word "Overdue".

## 3. Fonts

Use the fonts already on the device. This keeps the app fast and free of outside requests. The references use their own brand fonts, so we match their size, weight and spacing instead.

```css
font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
```

| Use | Size / line height | Weight |
|---|---|---|
| Screen title | 36 / 44 px (28 / 36 on phones), letter spacing -0.02em | 700 |
| Section title | 20 / 28 px, letter spacing -0.01em | 700 |
| Summary under a title | 18 / 28 px (16 / 24 on phones) | 400 |
| Task text on a card | 16 / 24 px | 600 |
| Body, inputs, buttons | 16 / 24 px | 400, buttons 600 |
| Details, labels, hints | 14 / 20 px | 400, labels 600 |

Sizes are set in `rem` so they follow the user's browser text size.

## 4. Spacing and shape

- Spacing steps: 4, 8, 12, 16, 24, 32, 48 and 64 px.
- Corners: 8 px for buttons, inputs and labels, 12 px for cards, 16 px for tinted panels and dialogs.
- Cards in a list sit 8 px apart, with a 1 px divider border and no shadow.
- Only a card on a tinted panel, dialogs and the message bar have a soft shadow.
- The top bar shares the page colour and has no line under it.
- Content is centred, up to 880 px wide, with 48 px above the screen title (24 px on phones).

## 5. Buttons and controls

| Type | Look | Examples |
|---|---|---|
| Primary | Teal background, white text | Extract tasks, Save tasks |
| Secondary | Subtle grey background, no border, dark text | Copy tasks, Add task |
| Text | Teal text, no border | Clear filters, Cancel |
| Delete | Red background, white text | Delete task, Delete meeting, in the confirmation only |

- Each view has one primary button at most.
- Buttons are 44 px high with 16 px side padding, and use plain verbs.
- Hover darkens the button slightly. Disabled buttons look faded and cannot be selected.
- Keyboard focus shows a 2 px teal outline with a 2 px gap.
- Inputs are at least 44 px high, with a visible label above. Errors appear in red below the field.
- Checkboxes are 20 px, inside a 44 px touch area.

## 6. Cards and messages

- **Task card:** checkbox on the left and description beside it. Below are the owner, due date and a link to the meeting. **Edit** and **Delete** are on the right and always visible.
- **Overdue task:** a pale red "Overdue" label and a red due date. The card itself stays white.
- **Done task:** ticked, with the description in muted text and struck through. It stays in place when ticked. The next time the list is drawn, it follows the filters, and sits below any open tasks.
- **Labels:** owner and due date are small pale teal labels, each with a simple line icon. The meeting name follows in muted text. Screen readers hear "Owner", "Due" and "Meeting".
- **Missing details:** "No owner" and "No date" appear as neutral grey labels.
- **Tinted panel:** a pale teal panel holds the notes form, and the message shown when there are no tasks. The form sits on it as a white card.
- **Quoted notes:** in review, the original line sits in a subtle grey strip at the bottom of the card.
- **Editing:** the card opens in place with description, owner and due date fields, plus **Save changes** and **Cancel**.
- **Meeting card:** title, date and a count such as "2 of 3 done". Selecting anywhere on the card opens the meeting.
- **Message bar:** a dark bar at the bottom for "Tasks copied" or "Task deleted". It stays for 6 seconds, pauses while hovered, and goes away when tapped or when another screen opens.
- **Confirmation dialog:** used for deleting a task, deleting a meeting and leaving unsaved work. It names what will be lost, such as the task's description or the number of tasks in the meeting. Escape cancels it, and **Cancel** has focus when it opens.

## 7. Screen layouts

A top bar appears on every screen, with the app name on the left and **Tasks**, **Meetings** and **New meeting** on the right. The current screen is shown in pale teal.

The sketches below show what goes where. Colours, panels and labels follow sections 2 to 6.

### Tasks (home)

```text
+------------------------------------------------------------+
| Meeting Notes to Tasks       [Tasks] Meetings  New meeting |
+------------------------------------------------------------+
| Tasks                                         [Copy tasks] |
| 3 tasks shown                                              |
|                                                            |
| Status: [Open] Overdue  Done  All       Owner: [Everyone v]|
|                                                            |
| +--------------------------------------------------------+ |
| | [ ] Send revised budget                   Edit  Delete | |
| |     Sara · Overdue, 15 Jan 2027 · Weekly Ops Meeting   | |
| +--------------------------------------------------------+ |
| +--------------------------------------------------------+ |
| | [ ] Book the venue                        Edit  Delete | |
| |     Omar · 20 Jan 2027 · Weekly Ops Meeting            | |
| +--------------------------------------------------------+ |
+------------------------------------------------------------+
```

- The owner list includes "Everyone", each owner and "No owner".
- When nothing matches, a tinted panel says so. **Clear filters** then shows every task, including done ones.
- Saving a new meeting sets the filters back to **Open** and **Everyone**, so the new tasks are never hidden.
- A task being edited stays on screen even if it does not match the filters.
- When there are no tasks at all, filters and **Copy tasks** are hidden. A short explanation and a primary **New meeting** button take their place.

### New meeting, step 1: paste notes

```text
| New meeting                                                |
|                                                            |
| Meeting notes                                              |
| +--------------------------------------------------------+ |
| | Paste your notes here, one point per line              | |
| |                                                        | |
| +--------------------------------------------------------+ |
| Your notes stay in this browser.                           |
|                                                            |
| Title [ Weekly Ops Meeting      ]   Date [ 12 Jan 2027 ]   |
|                                                            |
| [Extract tasks]                                            |
```

- The notes box is about 12 lines tall and can be made taller.
- The title fills in from the first line of the notes when that line is not a bullet, without replacing anything the user typed. The whole line is used, so "Weekly Ops Meeting - 12 Jan" keeps its date until the user edits it. The layouts here show the title after that edit.
- The date starts as today. A hint below it says "Due dates are worked out from this date".
- **Extract tasks** is disabled until there are notes.

### New meeting, step 2: review

```text
| Review tasks                                               |
| 3 tasks found in Weekly Ops Meeting, 12 Jan   Back to notes|
|                                                            |
| +--------------------------------------------------------+ |
| | Task [ Send revised budget                           ] | |
| | Owner [ Sara          ]  Due [ 15 Jan 2027 ]    Remove | |
| | From: "Sara to send revised budget by Friday"          | |
| +--------------------------------------------------------+ |
|                                                            |
| [Add task]                                                 |
|                                                            |
| v 2 lines not picked as tasks                              |
| Check these before you save. ...                           |
| ---------------------------------------------------------- |
| Discussed Q1 budget                                  [Add] |
| ---------------------------------------------------------- |
| We still need a website                              [Add] |
|                                                            |
| [Save tasks]                                               |
```

- The meeting date is always shown under the screen title, so a wrong one is noticed before saving.
- All fields can be edited straight away. The task field grows so long text is never cut off.
- The original line is shown under each task so it is easy to check.
- Lines not picked as tasks sit between the review list and **Save tasks**, so they are seen before saving. The list starts open and can be closed. It is hidden when there is nothing in it.
- Lines are muted text between thin dividers, not cards, so they do not look like tasks. **Add** is a secondary button.
- After **Add**, the page scrolls so the next line stays where the last one was, unless the page has no more room to scroll. No message bar is shown, because it would cover the next button. Screen readers hear "Added to your task list".
- **Back to notes** keeps the notes. Finding tasks again replaces the review list, and the app warns first if the list was edited.
- After saving, the app opens Tasks and confirms how many were saved.

### Meetings

```text
| Meetings                                                   |
| +--------------------------------------------------------+ |
| | Weekly Ops Meeting                                     | |
| | 12 Jan 2027 · 2 of 3 done                              | |
| +--------------------------------------------------------+ |
```

- Newest meeting first.
- Opening a meeting shows its title and date, then its tasks, then the original notes exactly as pasted. A **Delete meeting** link is at the bottom.
- An **Add task** button sits below the meeting's tasks. It opens a blank card with the same fields as editing, plus **Save task** and **Cancel**.
- The meeting's title, date and notes cannot be edited after saving.
- When there are no meetings, a short message and a **New meeting** button are shown.

## 8. Mobile behaviour

The layout changes below 640 px wide and works down to 360 px without sideways scrolling. It is checked on a real phone as well as at phone size on a laptop.

- **Navigation:** the top bar shows only the app name. The three links move to a fixed bar at the bottom.
- **Page:** 16 px side margins, with cards at full width.
- **Task cards:** details wrap onto more lines, and **Edit** and **Delete** move below them.
- **Filters:** the four status options share one row, with the owner list at full width below.
- **Forms:** title, date, owner and due date stack in one column.
- **Main actions:** **Extract tasks** and **Save tasks** are full width.
- **Message bar:** sits above the bottom navigation.
- **Touch:** every control has a touch area at least 44 px high, and nothing depends on hover.
- **Keyboard:** the bottom navigation hides while the on-screen keyboard is open, so it never covers a field. Text in fields stays at 16 px or larger, so iPhones do not zoom in.
- **Screen edges:** the bottom navigation and message bar stay clear of the notch and the iPhone home bar.
- **Dates:** date fields use the phone's own date picker.
- **iPhone Home Screen:** in Safari on iPhone, Tasks shows a small dismissible note: "Add this app to your Home Screen before you start, so Safari doesn't clear your tasks." It then says how: "Tap Share, then Add to Home Screen." If tasks are already saved, it adds that they won't move to the Home Screen app. It is not a pop-up, and once dismissed it does not come back. The Home Screen app has a simple teal icon and the name "Meeting Tasks".

## 9. Accessibility and motion

- Everything works by keyboard, in a sensible order, with visible focus.
- Every field has a label, and buttons name their task for screen readers, such as "Delete: Book the venue".
- Messages such as "Task deleted" are announced to screen readers.
- Dialogs keep focus inside, then return it to the button that opened them.
- Motion is limited to fades of 150 ms or less, and is turned off when the device asks for reduced motion.
