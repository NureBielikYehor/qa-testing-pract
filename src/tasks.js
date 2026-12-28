export const MAX_TITLE_LENGTH = 60;

export function validateTitle(value) {
  const title = value.trim();
  if (title === '') {
    return { error: 'Введіть назву задачі.' };
  }
  if (Array.from(title).length > MAX_TITLE_LENGTH) {
    return { error: 'Назва має містити щонайбільше 60 символів.' };
  }
  return { title };
}

export function setTaskDone(tasks, id, done) {
  return tasks.map(task => task.id === id ? { ...task, done } : task);
}

export function filterTasks(tasks, filter) {
  switch (filter) {
    case 'active': return tasks.filter(task => !task.done);
    case 'done': return tasks.filter(task => task.done);
    default: return tasks;
  }
}
