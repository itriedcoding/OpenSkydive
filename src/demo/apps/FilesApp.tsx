import { useEffect, useRef, useState } from 'react';
import { ChevronRight, FilePlus2, FileText, Folder, FolderPlus, HardDrive, Save, Trash2 } from 'lucide-react';

type FsKind = 'file' | 'folder';

interface FsItem {
  id: string;
  name: string;
  kind: FsKind;
  folder: string;
  content?: string;
  modified: string;
  size?: string;
}

const INITIAL_ITEMS: FsItem[] = [
  {
    id: 'projects',
    name: 'Projects',
    kind: 'folder',
    folder: 'root',
    modified: 'Today',
  },
  {
    id: 'photos',
    name: 'Photos',
    kind: 'folder',
    folder: 'root',
    modified: 'Dec 12',
  },
  {
    id: 'trip-plan',
    name: 'Trip plan.txt',
    kind: 'file',
    folder: 'root',
    modified: 'Dec 18',
    size: '1.2 KB',
    content:
      'Friday\n- 08:10 train to the coast\n- Check in at the harbour hotel\n- Walk to the lighthouse before sunset\n\nSaturday\n- Breakfast at the market\n- Rent bikes for the cliff path\n- Book dinner at the small place near the pier\n\nPack: rain jacket, notebook, camera, chargers.',
  },
  {
    id: 'welcome-doc',
    name: 'Welcome.md',
    kind: 'file',
    folder: 'root',
    modified: 'Today',
    size: '860 B',
    content:
      '# Welcome to the OpenSkydive demo\n\nThis folder is a small, safe file system.\n\nTry:\n- "Open Trip plan.txt"\n- "Create a note called Demo ideas"\n- "Delete Welcome.md" (you will be asked to approve it first)\n\nNothing here touches your real computer.',
  },
  {
    id: 'budget-csv',
    name: 'Budget.csv',
    kind: 'file',
    folder: 'root',
    modified: 'Dec 17',
    size: '420 B',
    content: 'Category,Planned,Actual\nVenue,4500,4200\nCatering,1800,1950\nDesign,2500,2300\nSpeakers,1500,1500\nMarketing,2200,1800',
  },
  {
    id: 'brand-notes',
    name: 'Brand notes.md',
    kind: 'file',
    folder: 'root',
    modified: 'Dec 15',
    size: '710 B',
    content:
      '# Brand notes\n\nVoice: clear, warm, direct.\nPalette: midnight navy, sky cyan, soft mint, sunrise amber.\nRule: one idea per sentence.',
  },
  {
    id: 'launch-brief',
    name: 'Launch brief.md',
    kind: 'file',
    folder: 'projects',
    modified: 'Today',
    size: '1.8 KB',
    content:
      '# Launch brief\n\nGoal: show a complete computer-use task in under two minutes.\n\nDemo flow\n1. Ask for a note\n2. Search the browser\n3. Draft an email and review it\n4. Add an event to the calendar\n\nOpen questions\n- Which tasks should the open source planner cover by default?\n- How should we explain the review gate?',
  },
  {
    id: 'roadmap',
    name: 'Roadmap.txt',
    kind: 'file',
    folder: 'projects',
    modified: 'Dec 14',
    size: '640 B',
    content:
      'Now\n- Demo workspace and voice mode\n- Local desktop bridge\n\nNext\n- More demo apps\n- Community task packs\n\nLater\n- Multi-monitor support\n- Shared team instructions',
  },
  {
    id: 'shot-01',
    name: 'Moodboard.txt',
    kind: 'file',
    folder: 'photos',
    modified: 'Dec 12',
    size: '280 B',
    content: 'Sky at 7:40 pm, deep navy above a thin peach horizon. Glass panels, soft light, clear edges.',
  },
];

const fileIconFor = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'md') return { label: 'MD', tone: 'violet' };
  if (ext === 'csv') return { label: 'CSV', tone: 'green' };
  if (ext === 'txt') return { label: 'TXT', tone: 'blue' };
  return { label: 'FILE', tone: 'gray' };
};

export function FilesApp() {
  const [items, setItems] = useState<FsItem[]>(INITIAL_ITEMS);
  const [folder, setFolder] = useState('root');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('Ready');
  const counter = useRef(1);

  const visible = items.filter((item) => item.folder === folder);
  const selected = items.find((item) => item.id === selectedId && item.folder === folder) ?? null;
  const folderName = folder === 'root' ? 'Home' : items.find((item) => item.id === folder)?.name ?? 'Folder';

  useEffect(() => {
    if (selected?.kind === 'file') setDraft(selected.content ?? '');
    else setDraft('');
    // Only reset the draft when the selection or folder changes, not on every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, folder]);

  const choose = (item: FsItem) => {
    if (item.kind === 'folder') {
      setSelectedId(null);
      return;
    }
    setSelectedId(item.id);
    setDraft(item.content ?? '');
    setStatus(`Opened ${item.name}`);
  };

  const open = (item: FsItem) => {
    if (item.kind === 'folder') {
      setFolder(item.id);
      setSelectedId(null);
      setStatus(`Opened folder ${item.name}`);
      return;
    }
    choose(item);
  };

  const goHome = () => {
    setFolder('root');
    setSelectedId(null);
    setStatus('Ready');
  };

  const newFile = () => {
    const n = counter.current++;
    const id = `file-${n}`;
    const item: FsItem = {
      id,
      name: `Untitled-${n}.txt`,
      kind: 'file',
      folder,
      content: '',
      modified: 'Just now',
      size: '0 B',
    };
    setItems((current) => [item, ...current]);
    setSelectedId(id);
    setDraft('');
    setStatus('New file created');
  };

  const newFolder = () => {
    const n = counter.current++;
    const id = `folder-${n}`;
    const item: FsItem = {
      id,
      name: `New folder ${n}`,
      kind: 'folder',
      folder,
      modified: 'Just now',
    };
    setItems((current) => [item, ...current]);
    setSelectedId(id);
    setStatus('New folder created');
  };

  const save = () => {
    if (!selected || selected.kind !== 'file') return;
    setItems((current) =>
      current.map((item) =>
        item.id === selected.id
          ? { ...item, content: draft, modified: 'Just now', size: `${Math.max(1, Math.round(new Blob([draft]).size / 100) / 10)} KB` }
          : item,
      ),
    );
    setStatus(`Saved ${selected.name}`);
  };

  const removeSelected = () => {
    if (!selected) return;
    setItems((current) => current.filter((item) => item.id !== selected.id && item.folder !== selected.id));
    setSelectedId(null);
    setDraft('');
    setStatus(`Moved ${selected.name} to trash`);
  };

  return (
    <div className="files-app">
      <aside className="files-side">
        <div className="files-side-title">
          <span className="mini-folder-mark">
            <Folder size={15} strokeWidth={2.4} />
          </span>
          <strong>Files</strong>
        </div>
        <p className="files-side-label">Locations</p>
        <button
          type="button"
          className="files-location active"
          data-agent="files.crumb.root"
          data-agent-name="Home folder"
          data-agent-role="button"
          data-agent-app="files"
          onClick={goHome}
        >
          <HardDrive size={15} /> Home
        </button>
        <div className="files-storage">
          <div className="files-storage-bar">
            <span style={{ width: '34%' }} />
          </div>
          <p>Demo disk</p>
          <span>34 MB of 100 MB used</span>
        </div>
        <p className="files-tip">Tip: double-click a file or folder to open it.</p>
      </aside>

      <section className="files-main">
        <div className="files-toolbar">
          <div className="files-crumbs" aria-label="Current folder">
            <button type="button" onClick={goHome}>
              Home
            </button>
            {folder !== 'root' && (
              <>
                <ChevronRight size={14} />
                <span>{folderName}</span>
              </>
            )}
          </div>
          <div className="files-actions">
            <button
              type="button"
              className="ghost-button"
              data-agent="files.newFile"
              data-agent-name="New file"
              data-agent-role="button"
              data-agent-app="files"
              onClick={newFile}
            >
              <FilePlus2 size={15} /> New file
            </button>
            <button
              type="button"
              className="ghost-button"
              data-agent="files.newFolder"
              data-agent-name="New folder"
              data-agent-role="button"
              data-agent-app="files"
              onClick={newFolder}
            >
              <FolderPlus size={15} /> New folder
            </button>
            <button
              type="button"
              className="ghost-button danger"
              data-agent="files.delete"
              data-agent-name="Delete selected item"
              data-agent-role="button"
              data-agent-app="files"
              data-risk="true"
              disabled={!selected}
              onClick={removeSelected}
            >
              <Trash2 size={15} /> Delete
            </button>
          </div>
        </div>

        <div className="files-body">
          <div className="files-list" role="list">
            <div className="files-list-head">
              <span>Name</span>
              <span>Modified</span>
              <span>Size</span>
            </div>
            {visible.length === 0 && (
              <div className="files-empty">
                <Folder size={30} strokeWidth={1.5} />
                <p>This folder is empty</p>
                <span>Create a file to get started.</span>
              </div>
            )}
            {visible.map((item) => {
              const ext = fileIconFor(item.name);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className={`files-row ${selectedId === item.id ? 'selected' : ''}`}
                  data-agent={`files.item.${item.id}`}
                  data-agent-name={item.name}
                  data-agent-role={item.kind === 'folder' ? 'button' : 'file'}
                  data-agent-app="files"
                  title={item.kind === 'folder' ? 'Double-click to open folder' : 'Double-click to open file'}
                  onClick={() => choose(item)}
                  onDoubleClick={() => open(item)}
                >
                  <span className="files-name">
                    {item.kind === 'folder' ? (
                      <span className="file-icon folder">
                        <Folder size={20} strokeWidth={2} />
                      </span>
                    ) : (
                      <span className={`file-icon ${ext.tone}`}>
                        <FileText size={19} strokeWidth={2} />
                      </span>
                    )}
                    <span>
                      <strong>{item.name}</strong>
                      <em>{item.kind === 'folder' ? 'Folder' : ext.label}</em>
                    </span>
                  </span>
                  <span className="files-modified">{item.modified}</span>
                  <span className="files-size">{item.kind === 'folder' ? '—' : item.size || '1 KB'}</span>
                </button>
              );
            })}
          </div>

          <div className="files-editor">
            {selected?.kind === 'file' ? (
              <>
                <div className="files-editor-head">
                  <div>
                    <span className={`file-icon small ${fileIconFor(selected.name).tone}`}>
                      <FileText size={15} strokeWidth={2.2} />
                    </span>
                    <strong>{selected.name}</strong>
                  </div>
                  <button
                    type="button"
                    className="solid-button small"
                    data-agent="files.save"
                    data-agent-name="Save file"
                    data-agent-role="button"
                    data-agent-app="files"
                    onClick={save}
                  >
                    <Save size={14} /> Save
                  </button>
                </div>
                <textarea
                  className="files-textarea"
                  data-agent="files.editor"
                  data-agent-name={`Editor for ${selected.name}`}
                  data-agent-role="textbox"
                  data-agent-app="files"
                  value={draft}
                  spellCheck={false}
                  aria-label={`Editor for ${selected.name}`}
                  onChange={(event) => setDraft(event.target.value)}
                />
              </>
            ) : (
              <div className="files-preview-empty">
                <div className="files-preview-art">
                  <FileText size={34} strokeWidth={1.4} />
                </div>
                <strong>Select a file to preview and edit</strong>
                <span>Or double-click a folder to open it.</span>
              </div>
            )}
            <div className="files-status">{status}</div>
          </div>
        </div>
      </section>
    </div>
  );
}
