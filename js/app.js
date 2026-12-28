(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);

  const screens = {
    tasks: byId('tasks-screen'),
    meetings: byId('meetings-screen'),
    meeting: byId('meeting-screen'),
    notes: byId('notes-screen'),
    review: byId('review-screen')
  };
  const notes = byId('notes');
  const meetingTitle = byId('meeting-title');
  const meetingDate = byId('meeting-date');
  const reviewList = byId('review-list');
  const skippedPanel = byId('skipped');
  const skippedList = byId('skipped-list');
  const saveButton = byId('save-tasks');
  const saveError = byId('save-error');
  const messageBar = byId('message-bar');
  const replaceDialog = byId('replace-dialog');
  const deleteDialog = byId('delete-dialog');

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // The draft lives in the page's own fields, so switching screens does not lose it.
  let reviewing = false;
  let listEdited = false;
  let titleTyped = false;
  let foundCount = 0;

  // Saved tasks being edited: task id -> its open card. Kept here so redrawing the list keeps edits.
  const editors = new Map();
  // Tasks being added to a saved meeting: meeting id -> its open card.
  const newTasks = new Map();

  // ---- Helpers ----

  function todayIso() {
    const now = new Date();
    const pad = (number) => String(number).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  function formatDate(iso) {
    const [year, month, day] = iso.split('-').map(Number);
    return `${day} ${MONTHS[month - 1]} ${year}`;
  }

  const countTasks = (count) => `${count} ${count === 1 ? 'task' : 'tasks'}`;
  const cleanText = (text) => text.trim().replace(/\s+/g, ' ');
  const draftTitle = () => cleanText(meetingTitle.value) || 'Untitled meeting';

  // textContent is used throughout, so HTML in the notes is shown as text and never run.
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function setError(input, error, show) {
    error.hidden = !show;
    input.setAttribute('aria-invalid', String(show));
  }

  // ---- Message bar: 6 seconds, paused while hovered, dismissed by a tap ----

  let messageTimer;
  function hideMessageLater() {
    clearTimeout(messageTimer);
    messageTimer = setTimeout(clearMessage, 6000);
  }

  function clearMessage() {
    clearTimeout(messageTimer);
    messageBar.textContent = '';
  }

  function showMessage(text) {
    messageBar.textContent = text;
    hideMessageLater();
  }

  messageBar.addEventListener('mouseenter', () => clearTimeout(messageTimer));
  messageBar.addEventListener('mouseleave', hideMessageLater);
  messageBar.addEventListener('click', clearMessage);

  // ---- Screens ----

  let current = 'tasks';
  let openMeetingId = null;
  let nextMessage = '';

  // Opens another screen and shows a message there.
  function goTo(hash, message) {
    nextMessage = message;
    location.replace(hash);
  }

  function showScreen() {
    const { hash } = location;
    openMeetingId = hash.startsWith('#meeting/') ? hash.slice('#meeting/'.length) : null;
    if (openMeetingId) current = 'meeting';
    else if (hash === '#meetings') current = 'meetings';
    else if (hash === '#new-meeting') current = reviewing ? 'review' : 'notes';
    else current = 'tasks';

    const tab = { tasks: '#tasks', meetings: '#meetings', meeting: '#meetings' }[current] || '#new-meeting';
    Object.entries(screens).forEach(([name, screen]) => { screen.hidden = name !== current; });
    document.querySelectorAll('.main-nav a').forEach((link) => {
      if (link.hash === tab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    renderSaved();
    if (current === 'review') {
      renderReviewSummary();
      fitDescriptions();
    }
  }

  function openScreen() {
    clearMessage();
    showScreen();
    window.scrollTo(0, 0);
    screens[current].querySelector('h1').focus();
    if (nextMessage) showMessage(nextMessage);
    nextMessage = '';
  }

  // ---- Saved tasks, on the Tasks screen and inside a meeting ----

  function detail(label, value, missingText, extraClass = '') {
    const row = element('div', `detail-${label.toLowerCase()} ${value ? extraClass : 'missing'}`);
    row.append(element('dt', 'visually-hidden', label), element('dd', '', value || missingText));
    return row;
  }

  function meetingLink(id, title) {
    const link = element('a', '', title);
    link.href = `#meeting/${id}`;
    link.dataset.control = 'Meeting';
    return link;
  }

  const cardFor = (id) => screens[current].querySelector(`[data-id="${CSS.escape(id)}"]`);

  // Runs a change to saved data. Returns false, after telling the user, if it was not made.
  function changeSaved(change) {
    try {
      if (change() !== false) return true;
      showMessage('That task was deleted in another tab.');
      renderSaved();
    } catch {
      showMessage("That change wasn't saved. Browser storage may be full or blocked.");
    }
    return false;
  }

  function cardButton(text, task, onClick) {
    const button = element('button', 'button button-text', text);
    button.type = 'button';
    button.dataset.control = text;
    button.setAttribute('aria-label', `${text}: ${task.description}`);
    button.addEventListener('click', onClick);
    return button;
  }

  function doneCheckbox(task, card, meeting) {
    const label = element('label', 'tick');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = task.done;
    checkbox.dataset.control = 'Done';
    checkbox.setAttribute('aria-label', `Done: ${task.description}`);
    // The card stays where it is when ticked, so the next task does not jump under the finger.
    checkbox.addEventListener('change', () => {
      const done = checkbox.checked;
      if (!changeSaved(() => Store.updateTask(task.id, { done }))) {
        checkbox.checked = !done;
        return;
      }
      const updated = taskCard({ ...task, done }, meeting);
      card.replaceWith(updated);
      updated.querySelector('[data-control="Done"]').focus();
      if (current === 'meeting') renderMeetingSummary(Store.load());
    });
    label.append(checkbox);
    return label;
  }

  // The meeting is left out when the card is shown inside that meeting.
  function taskCard(task, meeting) {
    const card = element('li', `task-card saved-task${task.done ? ' done' : ''}`);
    card.dataset.id = task.id;
    const overdue = isOverdue(task);
    const dueText = task.dueDate && `${overdue ? 'Overdue, ' : ''}${formatDate(task.dueDate)}`;
    const body = element('div', 'task-body');
    const actions = element('div', 'task-actions');
    const details = element('dl', 'task-details');
    details.append(
      detail('Owner', task.owner, 'No owner'),
      detail('Due', dueText, 'No date', overdue ? 'overdue' : '')
    );
    if (meeting) {
      const row = detail('Meeting', meeting.title);
      row.querySelector('dd').replaceChildren(meetingLink(meeting.id, meeting.title));
      details.append(row);
    }
    body.append(element('p', 'task-description', task.description), details);
    actions.append(
      cardButton('Edit', task, () => openEditor(task)),
      cardButton('Delete', task, () => askToDeleteTask(task))
    );
    card.append(doneCheckbox(task, card, meeting), body, actions);
    return card;
  }

  const isOverdue = (task) => !task.done && task.dueDate !== null && task.dueDate < todayIso();

  // Open tasks first, then done. Within each, earliest due date first and undated last.
  function sortTasks(tasks) {
    return [...tasks].sort((a, b) => a.done - b.done
      || (a.dueDate || '9999-99').localeCompare(b.dueDate || '9999-99'));
  }

  function taskCards(tasks, meetings) {
    return sortTasks(tasks)
      .map((task) => editors.get(task.id) || taskCard(task, meetings?.find(({ id }) => id === task.meetingId)));
  }

  // ---- Editing a saved task, and adding one to a saved meeting ----

  // A card with task fields and two buttons. onSave may throw if saving fails.
  function formCard(task, saveText, onSave, onCancel) {
    const card = taskFields(task, () => { card.dataset.changed = 'true'; });
    const error = element('p', 'error');
    const save = element('button', 'button button-primary', saveText);
    const cancel = element('button', 'button button-text', 'Cancel');
    const buttons = element('div', 'edit-buttons');
    card.classList.add('edit-card');
    card.querySelector('[data-remove]').remove();
    fieldError(card, 'description').textContent = 'Enter a description.';
    save.type = 'button';
    cancel.type = 'button';
    error.setAttribute('role', 'alert');
    buttons.append(save, cancel);
    card.append(buttons, error);

    cancel.addEventListener('click', onCancel);
    save.addEventListener('click', () => {
      const invalid = checkFields(card);
      if (invalid) {
        invalid.focus();
        return;
      }
      try {
        onSave(readFields(card));
      } catch {
        error.textContent = "This wasn't saved. Browser storage may be full or blocked. What you typed is still here.";
      }
    });
    return card;
  }

  function openEditor(task) {
    const close = () => {
      editors.delete(task.id);
      renderSaved();
      // An edit can move a task out of the current filters, and so off the screen.
      (cardFor(task.id)?.querySelector('[data-control="Edit"]') || screens[current].querySelector('h1')).focus();
    };
    const card = formCard(task, 'Save changes', (values) => {
      const found = Store.updateTask(task.id, values);
      close();
      showMessage(found ? 'Changes saved' : 'That task was deleted in another tab.');
    }, close);
    card.dataset.id = task.id;
    editors.set(task.id, card);
    cardFor(task.id).replaceWith(card);
    fitDescriptions();
    field(card, 'description').focus();
  }

  byId('add-to-meeting').addEventListener('click', () => {
    const meetingId = openMeetingId;
    const close = () => {
      newTasks.delete(meetingId);
      renderSaved();
      (byId('add-to-meeting').offsetParent ? byId('add-to-meeting') : screens[current].querySelector('h1')).focus();
    };
    const card = formCard({}, 'Save task', (values) => {
      const found = Store.addTask(meetingId, values);
      close();
      showMessage(found ? 'Task saved' : 'That meeting was deleted in another tab.');
    }, close);
    newTasks.set(meetingId, card);
    renderSaved();
    field(card, 'description').focus();
  });

  // ---- Deleting a saved task or meeting ----

  let confirmDelete = null;
  function askToDelete(title, text, buttonText, onConfirm) {
    byId('delete-title').textContent = title;
    byId('delete-text').textContent = `${text} This can't be undone.`;
    byId('delete-confirm').textContent = buttonText;
    confirmDelete = onConfirm;
    deleteDialog.returnValue = 'cancel';
    deleteDialog.showModal();
  }

  deleteDialog.addEventListener('close', () => {
    if (deleteDialog.returnValue === 'delete') confirmDelete();
  });

  function askToDeleteTask({ id, description }) {
    askToDelete('Delete this task?', `"${description}" will be deleted.`, 'Delete task', () => {
      const card = cardFor(id);
      const nextId = (card?.nextElementSibling || card?.previousElementSibling)?.dataset.id;
      if (!changeSaved(() => Store.deleteTask(id))) return;
      renderSaved();
      showMessage('Task deleted');
      const next = nextId && cardFor(nextId);
      (next ? next.querySelector('button, textarea') : screens[current].querySelector('h1')).focus();
    });
  }

  byId('delete-meeting').addEventListener('click', () => {
    const id = openMeetingId;
    const data = loadSaved();
    const meeting = data?.meetings.find((item) => item.id === id);
    if (!meeting) {
      renderSaved();
      return;
    }
    const count = data.tasks.filter((task) => task.meetingId === id).length;
    const lost = count ? `, its original notes and its ${countTasks(count)}` : ' and its original notes';
    askToDelete('Delete this meeting?', `"${meeting.title}"${lost} will be deleted.`, 'Delete meeting', () => {
      if (changeSaved(() => Store.deleteMeeting(id))) goTo('#meetings', 'Meeting deleted');
    });
  });

  // ---- Home Screen note, for Safari on iPhone only ----

  // Safari can clear saved data after 7 days without a visit. Home Screen apps keep theirs.
  const HOME_NOTE_KEY = 'meeting-notes-to-tasks-home-note';
  // Other iPhone browsers also say "Safari", but only Safari has no name of its own here.
  const iphoneSafari = /iPhone.*Version\/.*Safari\//.test(navigator.userAgent)
    && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\//.test(navigator.userAgent);
  let homeNoteDismissed = false;

  function renderHomeNote(taskCount) {
    try {
      homeNoteDismissed = homeNoteDismissed || localStorage.getItem(HOME_NOTE_KEY) === 'dismissed';
    } catch {
      // Storage is blocked, so the note simply shows.
    }
    // navigator.standalone is true when the app was opened from the Home Screen.
    byId('home-note').hidden = !iphoneSafari || navigator.standalone === true || homeNoteDismissed;
    byId('home-note-saved').hidden = taskCount === 0;
  }

  byId('dismiss-home-note').addEventListener('click', () => {
    homeNoteDismissed = true;
    try {
      localStorage.setItem(HOME_NOTE_KEY, 'dismissed');
    } catch {
      // It stays dismissed until the page is reloaded.
    }
    byId('home-note').hidden = true;
    screens.tasks.querySelector('h1').focus();
  });

  // ---- Filters ----

  const statusFilter = byId('filters').elements.status;
  const ownerFilter = byId('owner-filter');
  const NO_OWNER = 'none';

  // Names that differ only in capitals or spaces are the same person.
  const ownerKey = (task) => (task.owner ? `name:${cleanText(task.owner).toLowerCase()}` : NO_OWNER);

  // Owner key -> the name to show, in alphabetical order with "No owner" last.
  function ownerNames(tasks) {
    const names = new Map();
    tasks.filter((task) => task.owner).forEach((task) => {
      if (!names.has(ownerKey(task))) names.set(ownerKey(task), cleanText(task.owner));
    });
    return new Map([...names].sort((a, b) => a[1].localeCompare(b[1])).concat([[NO_OWNER, 'No owner']]));
  }

  function matchesFilters(task) {
    const status = {
      open: !task.done, overdue: isOverdue(task), done: task.done, all: true
    }[statusFilter.value];
    return status && (ownerFilter.value === 'all' || ownerFilter.value === ownerKey(task));
  }

  function setFilters(status, owner) {
    statusFilter.value = status;
    ownerFilter.value = owner;
  }

  // Rebuilds the owner list. The chosen owner stays listed even when their last task has gone.
  function renderOwners(tasks) {
    const chosen = ownerFilter.selectedOptions[0];
    const names = new Map([['all', 'Everyone'], ...ownerNames(tasks)]);
    if (chosen && !names.has(chosen.value)) names.set(chosen.value, chosen.textContent);
    ownerFilter.replaceChildren(...[...names].map(([key, name]) => new Option(name, key)));
    ownerFilter.value = chosen ? chosen.value : 'all';
  }

  byId('filters').addEventListener('change', renderSaved);
  byId('filters').addEventListener('submit', (event) => event.preventDefault());
  byId('clear-filters').addEventListener('click', () => {
    setFilters('all', 'all');
    renderSaved();
    screens.tasks.querySelector('h1').focus();
  });

  // ---- Copy tasks ----

  // Plain text grouped by owner, in the format in PRD.md section 5.
  function tasksAsText(tasks) {
    const sorted = sortTasks(tasks);
    return [...ownerNames(tasks)].map(([key, name]) => {
      const lines = sorted.filter((task) => ownerKey(task) === key).map((task) => (
        `- ${task.description} (${task.dueDate ? `due ${formatDate(task.dueDate)}` : 'no date'})`
      ));
      return lines.length ? [name, ...lines].join('\n') : '';
    }).filter(Boolean).join('\n\n');
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Older route, for browsers that block the clipboard on pages opened from a file.
      const area = element('textarea', 'visually-hidden');
      area.value = text;
      document.body.append(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      return copied;
    }
  }

  byId('copy-tasks').addEventListener('click', async () => {
    // Redrawing first clears just-ticked tasks from the list, so what is copied is what is shown.
    renderSaved();
    const tasks = loadSaved()?.tasks.filter(matchesFilters) || [];
    if (!tasks.length) {
      showMessage('There are no tasks to copy.');
      return;
    }
    const copied = await copyText(tasksAsText(tasks));
    byId('copy-tasks').focus();
    showMessage(copied ? `${countTasks(tasks.length)} copied` : "The tasks couldn't be copied. Your browser blocked it.");
  });

  // ---- Showing saved data ----

  function loadSaved() {
    try {
      return Store.load();
    } catch {
      return null;
    }
  }

  function doneCount(tasks) {
    return tasks.length ? `${tasks.filter((task) => task.done).length} of ${tasks.length} done` : 'No tasks';
  }

  function renderTasks({ tasks, meetings }) {
    renderHomeNote(tasks.length);
    renderOwners(tasks);
    // A task being edited stays on screen whatever the filters say.
    const shown = tasks.filter((task) => matchesFilters(task) || editors.has(task.id));
    byId('tasks-count').textContent = tasks.length ? `${countTasks(shown.length)} shown` : '';
    byId('tasks-empty').hidden = tasks.length > 0;
    byId('filters').hidden = tasks.length === 0;
    byId('copy-tasks').hidden = tasks.length === 0;
    byId('no-matches').hidden = tasks.length === 0 || shown.length > 0;
    byId('saved-tasks').replaceChildren(...taskCards(shown, meetings));
  }

  function renderMeetings({ tasks, meetings }) {
    byId('meetings-empty').hidden = meetings.length > 0;
    // Newest first. Meetings on the same date show the one saved last first.
    const sorted = [...meetings].reverse().sort((a, b) => b.date.localeCompare(a.date));
    byId('meeting-list').replaceChildren(...sorted.map(({ id, title, date }) => {
      const card = element('li', 'task-card meeting-card');
      const heading = element('h2');
      const own = tasks.filter((task) => task.meetingId === id);
      card.dataset.id = id;
      heading.append(meetingLink(id, title));
      card.append(heading, element('p', 'hint', `${formatDate(date)} · ${doneCount(own)}`));
      return card;
    }));
  }

  function renderMeetingSummary({ tasks, meetings }) {
    const { date } = meetings.find(({ id }) => id === openMeetingId);
    const own = tasks.filter((task) => task.meetingId === openMeetingId);
    byId('meeting-summary').textContent = `${formatDate(date)} · ${doneCount(own)}`;
  }

  function renderMeeting(data) {
    const meeting = data.meetings.find(({ id }) => id === openMeetingId);
    byId('meeting-missing').hidden = Boolean(meeting);
    byId('meeting-content').hidden = !meeting;
    byId('meeting-heading').textContent = meeting ? meeting.title : 'Meeting not found';
    if (!meeting) return;
    const newTask = newTasks.get(meeting.id);
    renderMeetingSummary(data);
    byId('meeting-tasks').replaceChildren(...taskCards(data.tasks.filter((task) => task.meetingId === meeting.id)));
    byId('new-task').replaceChildren(...(newTask ? [newTask] : []));
    byId('add-to-meeting').hidden = Boolean(newTask);
    byId('meeting-notes').textContent = meeting.notes;
  }

  // Redraws the current screen from storage, keeping open edits and keyboard focus.
  function renderSaved() {
    const render = { tasks: renderTasks, meetings: renderMeetings, meeting: renderMeeting }[current];
    if (!render) return;
    const screen = screens[current];
    const data = loadSaved();
    screen.querySelector('.load-error').hidden = data !== null;
    screen.querySelector('.saved-content').hidden = data === null;
    if (!data) {
      byId('copy-tasks').hidden = true;
      return;
    }

    const forget = (cards, items) => [...cards.keys()]
      .filter((id) => !items.some((item) => item.id === id))
      .forEach((id) => cards.delete(id));
    forget(editors, data.tasks);
    forget(newTasks, data.meetings);

    const focused = screen.contains(document.activeElement) ? document.activeElement : null;
    const focusedId = focused?.closest('[data-id]')?.dataset.id;
    render(data);
    fitDescriptions();
    if (focused?.isConnected) focused.focus({ preventScroll: true });
    else if (focusedId) {
      cardFor(focusedId)?.querySelector(`[data-control="${focused.dataset.control}"]`)?.focus({ preventScroll: true });
    }
  }

  // ---- New meeting, step 1: notes ----

  function notesChanged() {
    byId('extract').disabled = notes.value.trim() === '';
    if (!titleTyped) meetingTitle.value = TaskExtractor.suggestTitle(notes.value);
  }

  function extract() {
    const { tasks, skipped } = TaskExtractor.readNotes(notes.value, meetingDate.value);
    foundCount = tasks.length;
    skippedList.replaceChildren(...skipped.map(skippedLine));
    skippedPanel.open = true;
    byId('skipped-status').textContent = '';
    renderSkippedCount();
    reviewList.replaceChildren(...tasks.map(reviewRow));
    listEdited = false;
    openReview();
  }

  function openReview() {
    reviewing = true;
    saveError.hidden = true;
    updateSaveButton();
    openScreen();
  }

  notes.addEventListener('input', notesChanged);
  meetingTitle.addEventListener('input', () => { titleTyped = meetingTitle.value !== ''; });
  meetingDate.addEventListener('input', () => setError(meetingDate, byId('date-error'), false));

  byId('notes-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!meetingDate.value || !meetingDate.validity.valid) {
      setError(meetingDate, byId('date-error'), true);
      meetingDate.focus();
      return;
    }
    if (listEdited) {
      replaceDialog.returnValue = 'keep';
      replaceDialog.showModal();
    } else {
      extract();
    }
  });

  // Escape closes the dialog with "keep", so edits are only discarded on request.
  replaceDialog.addEventListener('close', () => {
    if (replaceDialog.returnValue === 'replace') extract();
    else openReview();
  });

  // ---- Task fields, shared by review and editing ----

  const field = (row, name) => row.querySelector(`[data-field="${name}"]`);
  const fieldError = (row, name) => row.querySelector(`[data-error="${name}"]`);

  // Grows a description field to show all of its text.
  function fitHeight(textarea) {
    if (!textarea.offsetParent) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight + textarea.offsetHeight - textarea.clientHeight}px`;
  }

  function fitDescriptions() {
    document.querySelectorAll('.task-card textarea').forEach(fitHeight);
  }

  let rowNumber = 0;
  function taskFields(task, onInput) {
    const row = byId('task-fields').content.cloneNode(true).firstElementChild;
    rowNumber += 1;
    ['description', 'owner', 'dueDate'].forEach((name) => {
      const input = field(row, name);
      const error = fieldError(row, name);
      input.value = task[name] || '';
      if (error) {
        error.id = `${name}-error-${rowNumber}`;
        input.setAttribute('aria-describedby', error.id);
      }
      input.addEventListener('input', () => {
        if (error) setError(input, error, false);
        onInput();
      });
    });

    // A description wraps on screen but stays a single line of text.
    const description = field(row, 'description');
    description.addEventListener('input', () => fitHeight(description));
    description.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') event.preventDefault();
    });
    return row;
  }

  // Marks every problem and returns the first field to fix, if any.
  function checkFields(row) {
    const description = field(row, 'description');
    const dueDate = field(row, 'dueDate');
    const blank = cleanText(description.value) === '';
    const badDate = !dueDate.validity.valid;
    setError(description, fieldError(row, 'description'), blank);
    setError(dueDate, fieldError(row, 'dueDate'), badDate);
    return (blank && description) || (badDate && dueDate) || null;
  }

  function readFields(row) {
    return {
      description: cleanText(field(row, 'description').value),
      owner: cleanText(field(row, 'owner').value) || null,
      dueDate: field(row, 'dueDate').value || null
    };
  }

  // ---- New meeting, step 2: review ----

  // Lines of the notes that were not picked as tasks. Adding one hides it here, and removing
  // that task again brings it back, so no line is ever lost.
  function skippedLine(text) {
    const item = element('li', 'skipped-line');
    const add = element('button', 'button button-secondary', 'Add');
    add.type = 'button';
    add.setAttribute('aria-label', `Add: ${text}`);
    add.addEventListener('click', () => {
      const lines = [...skippedList.children].filter((line) => !line.hidden);
      const next = lines[lines.indexOf(item) + 1] || lines[lines.indexOf(item) - 1];
      const { top } = item.getBoundingClientRect();
      reviewList.append(reviewRow({ description: text }, () => {
        item.hidden = false;
        renderSkippedCount();
      }));
      fitDescriptions();
      item.hidden = true;
      listEdited = true;
      renderSkippedCount();
      updateSaveButton();
      byId('skipped-status').textContent = `Added to your task list: ${text}`;
      if (next) {
        // The new task pushes this list down, so scroll to keep the next line under the finger.
        window.scrollBy(0, next.getBoundingClientRect().top - top);
        next.querySelector('button').focus({ preventScroll: true });
      } else {
        byId('add-task').focus();
      }
    });
    item.append(element('span', '', text), add);
    return item;
  }

  function renderSkippedCount() {
    const count = [...skippedList.children].filter((line) => !line.hidden).length;
    skippedPanel.hidden = count === 0;
    byId('skipped-title').textContent = `${count} ${count === 1 ? 'line' : 'lines'} not picked as tasks`;
  }

  function reviewRow(task = {}, onRemove = () => {}) {
    const row = taskFields(task, () => {
      listEdited = true;
      nameRemoveButton();
    });
    const remove = row.querySelector('[data-remove]');
    function nameRemoveButton() {
      remove.setAttribute('aria-label', `Remove: ${field(row, 'description').value || 'new task'}`);
    }
    nameRemoveButton();

    if (task.source) {
      const source = row.querySelector('[data-source]');
      source.textContent = `From: "${task.source}"`;
      source.hidden = false;
    }

    remove.addEventListener('click', () => {
      const neighbour = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      onRemove();
      listEdited = true;
      updateSaveButton();
      (neighbour ? neighbour.querySelector('[data-remove]') : byId('add-task')).focus();
    });
    return row;
  }

  function renderReviewSummary() {
    const meeting = `${draftTitle()}, ${formatDate(meetingDate.value)}`;
    byId('review-summary').textContent = foundCount
      ? `${countTasks(foundCount)} found in ${meeting}`
      : `No tasks found in ${meeting}. Add them by hand, or go back to your notes.`;
  }

  function updateSaveButton() {
    saveButton.disabled = reviewList.children.length === 0;
  }

  function resetDraft() {
    reviewing = false;
    listEdited = false;
    titleTyped = false;
    reviewList.replaceChildren();
    skippedList.replaceChildren();
    renderSkippedCount();
    notes.value = '';
    meetingDate.value = todayIso();
    notesChanged();
  }

  byId('back-to-notes').addEventListener('click', () => {
    reviewing = false;
    openScreen();
  });

  byId('add-task').addEventListener('click', () => {
    const row = reviewRow();
    reviewList.append(row);
    listEdited = true;
    updateSaveButton();
    field(row, 'description').focus();
  });

  saveButton.addEventListener('click', () => {
    saveError.hidden = true;
    const invalid = [...reviewList.children].map(checkFields).find(Boolean);
    if (invalid) {
      invalid.focus();
      return;
    }
    const tasks = [...reviewList.children].map(readFields);
    try {
      Store.addMeeting({ title: draftTitle(), date: meetingDate.value, notes: notes.value }, tasks);
    } catch {
      saveError.textContent = "Your tasks weren't saved. Browser storage may be full or blocked, or the saved data can't be read. Your work is still on this page.";
      saveError.hidden = false;
      return;
    }
    resetDraft();
    // Back to the starting filters, so the new tasks are not hidden.
    setFilters('open', 'all');
    goTo('#tasks', `${countTasks(tasks.length)} saved`);
  });

  // ---- Start ----

  // The on-screen keyboard shrinks the visual viewport but not the page. Zooming is allowed for.
  function checkKeyboard() {
    const { height, scale } = window.visualViewport;
    document.body.classList.toggle('keyboard-open', window.innerHeight - height * scale > 150);
  }

  window.visualViewport.addEventListener('resize', checkKeyboard);
  window.addEventListener('resize', fitDescriptions);
  window.addEventListener('hashchange', openScreen);
  window.addEventListener('storage', renderSaved);
  // Overdue depends on today's date, so a page left open overnight is redrawn.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderSaved();
  });
  window.addEventListener('beforeunload', (event) => {
    const editing = [...editors.values(), ...newTasks.values()].some((card) => card.dataset.changed);
    if (notes.value.trim() || reviewList.children.length || editing) event.preventDefault();
  });

  meetingDate.value = todayIso();
  notesChanged();
  showScreen();
})();
