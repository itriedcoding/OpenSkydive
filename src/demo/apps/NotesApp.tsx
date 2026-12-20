import { useRef, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';

interface Note {
  id: string;
  title: string;
  body: string;
  updated: string;
  tint: string;
}

const INITIAL_NOTES: Note[] = [
  {
    id: 'welcome',
    title: 'Welcome to OpenSkydive',
    body:
      'This is a safe demo workspace.\n\nAsk me to add a note, plan an event, search the browser, edit a cell, send an email, or point to a control.\n\nYou can take over at any time. Move your pointer onto this desktop to pause me, then click Resume when you are ready.',
    updated: 'Just now',
    tint: '#FFD66B',
  },
  {
    id: 'launch',
    title: 'Launch checklist',
    body:
      '1. Freeze the demo script\n2. Record the 60 second walkthrough\n3. Publish the README and screenshots\n4. Share the release notes with the team',
    updated: 'Yesterday',
    tint: '#7DD3FC',
  },
  {
    id: 'gift',
    title: 'Gift ideas',
    body: 'A good notebook, a bright desk lamp, and a very long list of things to read.',
    updated: 'Dec 18',
    tint: '#F9A8D4',
  },
  {
    id: 'reading',
    title: 'Reading list',
    body: 'Designing for real-time agents\nA field guide to open source computer use\nSmall tools, sharp edges',
    updated: 'Dec 16',
    tint: '#86EFAC',
  },
];

export function NotesApp() {
  const [notes, setNotes] = useState<Note[]>(INITIAL_NOTES);
  const [selectedId, setSelectedId] = useState('welcome');
  const counter = useRef(1);
  const selected = notes.find((note) => note.id === selectedId) ?? notes[0];

  const updateSelected = (patch: Partial<Note>) => {
    setNotes((current) => current.map((note) => (note.id === selected.id ? { ...note, ...patch } : note)));
  };

  const createNote = () => {
    const id = `custom-${counter.current++}`;
    const palette = ['#FFD66B', '#7DD3FC', '#F9A8D4', '#86EFAC', '#C4B5FD'];
    const note: Note = {
      id,
      title: '',
      body: '',
      updated: 'Just now',
      tint: palette[counter.current % palette.length],
    };
    setNotes((current) => [note, ...current]);
    setSelectedId(id);
  };

  const deleteSelected = () => {
    setNotes((current) => {
      const remaining = current.filter((note) => note.id !== selected.id);
      if (remaining.length) {
        setSelectedId(remaining[0].id);
        return remaining;
      }
      const blank: Note = {
        id: `custom-${counter.current++}`,
        title: '',
        body: '',
        updated: 'Just now',
        tint: '#FFD66B',
      };
      setSelectedId(blank.id);
      return [blank];
    });
  };

  const words = selected.body.trim() ? selected.body.trim().split(/\s+/).length : 0;

  return (
    <div className="notes-app">
      <aside className="notes-sidebar">
        <div className="notes-side-head">
          <div>
            <p className="eyebrow">Workspace</p>
            <h2>Notes</h2>
          </div>
          <button
            type="button"
            className="icon-button warm"
            data-agent="notes.new"
            data-agent-name="New note"
            data-agent-role="button"
            data-agent-app="notes"
            aria-label="New note"
            title="New note"
            onClick={createNote}
          >
            <Plus size={18} strokeWidth={2.4} />
          </button>
        </div>
        <div className="notes-list">
          {notes.map((note) => (
            <button
              key={note.id}
              type="button"
              className={`note-row ${note.id === selected.id ? 'active' : ''}`}
              data-agent={`notes.list.${note.id}`}
              data-agent-name={note.title || 'Untitled note'}
              data-agent-role="button"
              data-agent-app="notes"
              onClick={() => setSelectedId(note.id)}
            >
              <span className="note-dot" style={{ background: note.tint }} />
              <span className="note-row-text">
                <strong>{note.title || 'Untitled note'}</strong>
                <span>{note.body.replace(/\s+/g, ' ').slice(0, 46) || 'No text yet'}</span>
              </span>
              <span className="note-date">{note.updated}</span>
            </button>
          ))}
        </div>
        <div className="notes-side-foot">
          <span>{notes.length} notes</span>
          <span className="local-dot">Local only</span>
        </div>
      </aside>

      <section className="notes-main">
        <div className="notes-toolbar">
          <span className="saved-chip">
            <Check size={13} strokeWidth={2.8} /> Saved locally
          </span>
          <button
            type="button"
            className="ghost-button danger"
            data-agent="notes.delete"
            data-agent-name="Delete note"
            data-agent-role="button"
            data-agent-app="notes"
            data-risk="true"
            onClick={deleteSelected}
          >
            <Trash2 size={14} /> Delete
          </button>
        </div>
        <input
          className="notes-title-input"
          data-agent="notes.title"
          data-agent-name="Note title"
          data-agent-role="textbox"
          data-agent-app="notes"
          value={selected.title}
          placeholder="Title"
          aria-label="Note title"
          onChange={(event) => updateSelected({ title: event.target.value, updated: 'Just now' })}
        />
        <textarea
          className="notes-body-input"
          data-agent="notes.body"
          data-agent-name="Note body"
          data-agent-role="textbox"
          data-agent-app="notes"
          value={selected.body}
          placeholder="Start writing…"
          aria-label="Note body"
          spellCheck={false}
          onChange={(event) => updateSelected({ body: event.target.value, updated: 'Just now' })}
        />
        <div className="notes-foot">
          <span>
            {words} {words === 1 ? 'word' : 'words'} · {selected.body.length} characters
          </span>
          <span>Edited {selected.updated.toLowerCase()}</span>
        </div>
      </section>
    </div>
  );
}
