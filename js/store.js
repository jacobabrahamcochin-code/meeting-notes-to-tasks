// Reads and writes meetings and tasks in localStorage (PRD.md section 7).
// Every function throws if storage is blocked, full or unreadable. Callers show the message.
const Store = (() => {
  'use strict';

  const KEY = 'meeting-notes-to-tasks';
  const VERSION = 1;

  function newId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function newTask(meetingId, { description, owner, dueDate }) {
    return { id: newId(), meetingId, description, owner, dueDate, done: false };
  }

  function load() {
    const saved = localStorage.getItem(KEY);
    if (saved === null) return { version: VERSION, meetings: [], tasks: [] };
    const data = JSON.parse(saved);
    if (data?.version !== VERSION || !Array.isArray(data.meetings) || !Array.isArray(data.tasks)) {
      throw new Error('Saved data is not in a format this version can read');
    }
    return data;
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  // Every change loads just before writing, so changes saved in another tab are kept.
  function addMeeting({ title, date, notes }, tasks) {
    const data = load();
    const meetingId = newId();
    data.meetings.push({ id: meetingId, title, date, notes });
    tasks.forEach((task) => data.tasks.push(newTask(meetingId, task)));
    save(data);
  }

  // Returns false if the meeting no longer exists.
  function addTask(meetingId, task) {
    const data = load();
    if (!data.meetings.some((meeting) => meeting.id === meetingId)) return false;
    data.tasks.push(newTask(meetingId, task));
    save(data);
    return true;
  }

  // Changes only the fields given. Returns false if the task no longer exists.
  function updateTask(id, changes) {
    const data = load();
    const task = data.tasks.find((item) => item.id === id);
    if (!task) return false;
    Object.assign(task, changes);
    save(data);
    return true;
  }

  function deleteTask(id) {
    const data = load();
    data.tasks = data.tasks.filter((task) => task.id !== id);
    save(data);
  }

  // Also deletes the meeting's tasks.
  function deleteMeeting(id) {
    const data = load();
    data.meetings = data.meetings.filter((meeting) => meeting.id !== id);
    data.tasks = data.tasks.filter((task) => task.meetingId !== id);
    save(data);
  }

  return { KEY, load, addMeeting, addTask, updateTask, deleteTask, deleteMeeting };
})();
