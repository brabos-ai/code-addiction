'use strict';

/** In-memory note store. Ids are sequential strings starting at "1". */
function createStore() {
  const notes = new Map();
  let nextId = 1;

  function create({ title, body = '' }) {
    const note = { id: String(nextId++), title, body, createdAt: new Date().toISOString() };
    notes.set(note.id, note);
    return note;
  }

  function list() {
    return [...notes.values()];
  }

  function get(id) {
    return notes.get(id) ?? null;
  }

  return { create, list, get };
}

module.exports = { createStore };
