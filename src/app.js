import { filterTasks, setTaskDone, validateTitle } from './tasks.js';

const storageKey = 'qa-tasks-v1';
const form = document.querySelector('#new-task');
const input = document.querySelector('#title');
const status = document.querySelector('#status');
const list = document.querySelector('#tasks');
const empty = document.querySelector('#empty');
const count = document.querySelector('#count');
const message = document.querySelector('#message');

function readTasks() {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(items) ? items.filter(item =>
      typeof item?.id === 'string' &&
      typeof item.title === 'string' &&
      typeof item.done === 'boolean'
    ) : [];
  } catch {
    return [];
  }
}

let tasks = readTasks();

function showMessage(text) {
  message.textContent = text;
  message.hidden = text === '';
}

function saveTasks(nextTasks) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(nextTasks));
  } catch {
    showMessage('Не вдалося зберегти зміни. Перевірте доступність сховища браузера.');
    return false;
  }
  tasks = nextTasks;
  showMessage('');
  render();
  return true;
}

function taskRow(task) {
  const row = document.createElement('li');
  const label = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = task.done;
  checkbox.addEventListener('change', () => {
    if (!saveTasks(setTaskDone(tasks, task.id, checkbox.checked))) {
      checkbox.checked = task.done;
    }
  });
  const title = document.createElement('span');
  title.textContent = task.title;
  label.append(checkbox, title);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = 'Видалити';
  remove.setAttribute('aria-label', `Видалити: ${task.title}`);
  remove.addEventListener('click', () => {
    if (saveTasks(tasks.filter(item => item.id !== task.id))) {
      input.focus();
    }
  });

  row.append(label, remove);
  return row;
}

function render() {
  const visibleTasks = filterTasks(tasks, status.value);
  list.replaceChildren(...visibleTasks.map(taskRow));
  empty.hidden = visibleTasks.length > 0;
  count.textContent = `Показано ${visibleTasks.length} з ${tasks.length}`;
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const result = validateTitle(input.value);
  if (result.error) {
    showMessage(result.error);
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }

  const task = { id: crypto.randomUUID(), title: result.title, done: false };
  input.removeAttribute('aria-invalid');
  if (saveTasks([...tasks, task])) {
    input.value = '';
    status.value = 'all';
    render();
  }
  input.focus();
});

status.addEventListener('change', render);
render();
