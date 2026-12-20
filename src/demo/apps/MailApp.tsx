import { useEffect, useRef, useState } from 'react';
import { Archive, Inbox, Mail, PenLine, Send, Star, Trash2, X } from 'lucide-react';

type MailFolder = 'inbox' | 'sent' | 'trash';

interface MailMessage {
  id: string;
  folder: MailFolder;
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  preview: string;
  body: string;
  time: string;
  read: boolean;
  starred?: boolean;
  tint: string;
}

const INITIAL_MESSAGES: MailMessage[] = [
  {
    id: 'maya-launch',
    folder: 'inbox',
    fromName: 'Maya Chen',
    fromEmail: 'maya@example.com',
    to: 'me@openskydive.local',
    subject: 'Launch review on Tuesday?',
    preview: 'The demo is looking sharp. Could we walk through the launch flow before we share it?',
    body:
      'Hi,\n\nThe demo is looking sharp. Could we walk through the launch flow before we share it with everyone?\n\nTuesday morning works well for me. If you send me a short summary before then, I will bring notes.\n\nTalk soon,\nMaya',
    time: '9:42 AM',
    read: false,
    starred: true,
    tint: '#F59E0B',
  },
  {
    id: 'alex-notes',
    folder: 'inbox',
    fromName: 'Alex Rivera',
    fromEmail: 'alex@example.com',
    to: 'me@openskydive.local',
    subject: 'Voice mode notes from the test run',
    preview: 'Typing and voice should share one input path. That made steering feel much simpler.',
    body:
      'Hey,\n\nI tested voice mode for an hour this morning. A few notes:\n\n1. Typing and voice should share one input path. That made steering feel much simpler.\n2. Pause the agent the moment the pointer touches the workspace.\n3. The review step for sending mail is clear. Keep it.\n\nAlex',
    time: '8:15 AM',
    read: false,
    tint: '#38BDF8',
  },
  {
    id: 'signal-digest',
    folder: 'inbox',
    fromName: 'The Signal',
    fromEmail: 'digest@signal.example',
    to: 'me@openskydive.local',
    subject: 'The Sunday Brief: small tools, sharp edges',
    preview: 'Three ideas on open source agents, overlay design, and keeping users in control.',
    body:
      'The Sunday Brief\n\nThis week: why small, readable tools are winning on the desktop, how overlays change the way people steer agents, and a field guide to review gates.\n\nRead time: 4 minutes.',
    time: 'Yesterday',
    read: true,
    tint: '#34D399',
  },
  {
    id: 'jordan-design',
    folder: 'inbox',
    fromName: 'Jordan Lee',
    fromEmail: 'jordan@example.com',
    to: 'me@openskydive.local',
    subject: 'Overlay colors and the new pointer',
    preview: 'The cyan pointer reads well on both the light notes window and the dark calendar.',
    body:
      'The cyan pointer reads well on both the light notes window and the dark calendar.\n\nOne small idea: when the agent draws a circle, add a short label at the bottom so people know what it points to.\n\nJordan',
    time: 'Dec 18',
    read: true,
    tint: '#A78BFA',
  },
  {
    id: 'sam-welcome',
    folder: 'inbox',
    fromName: 'Sam Patel',
    fromEmail: 'sam@example.com',
    to: 'me@openskydive.local',
    subject: 'Welcome to the demo workspace',
    preview: 'Everything in here is a simulation. Try asking OpenSkydive to draft an email to Maya.',
    body:
      'Welcome!\n\nEverything in here is a simulation. Try asking OpenSkydive to draft an email to Maya, add a note, or point to a button.\n\nNothing in this workspace touches your real computer.\n\nSam',
    time: 'Dec 16',
    read: true,
    tint: '#FB7185',
  },
  {
    id: 'sent-maya-summary',
    folder: 'sent',
    fromName: 'Me',
    fromEmail: 'me@openskydive.local',
    to: 'maya@example.com',
    subject: 'Demo checklist for Tuesday',
    preview: 'Here is the short version of the walkthrough we agreed on.',
    body: 'Hi Maya,\n\nHere is the short version of the walkthrough we agreed on: notes, browser search, email review, and calendar.\n\nSee you Tuesday,\nMe',
    time: 'Dec 18',
    read: true,
    tint: '#38BDF8',
  },
  {
    id: 'trash-old',
    folder: 'trash',
    fromName: 'Calendar Bot',
    fromEmail: 'calendar@example.com',
    to: 'me@openskydive.local',
    subject: 'Old reminder: submit receipts',
    preview: 'This reminder was moved to trash.',
    body: 'This is an old reminder. It was moved to trash during the demo cleanup.',
    time: 'Dec 10',
    read: true,
    tint: '#94A3B8',
  },
];

const FOLDERS: { id: MailFolder; label: string; icon: typeof Inbox }[] = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'sent', label: 'Sent', icon: Send },
  { id: 'trash', label: 'Trash', icon: Trash2 },
];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function MailApp() {
  const [messages, setMessages] = useState<MailMessage[]>(INITIAL_MESSAGES);
  const [folder, setFolder] = useState<MailFolder>('inbox');
  const [selectedId, setSelectedId] = useState<string | null>('maya-launch');
  const [composeOpen, setComposeOpen] = useState(false);
  const [draft, setDraft] = useState({ to: '', subject: '', body: '' });
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const showToast = (text: string) => {
    setToast(text);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2800);
  };

  const visible = messages.filter((message) => message.folder === folder);
  const selected = messages.find((message) => message.id === selectedId && message.folder === folder) ?? null;
  const unread = messages.filter((message) => message.folder === 'inbox' && !message.read).length;

  const selectFolder = (next: MailFolder) => {
    setFolder(next);
    const first = messages.find((message) => message.folder === next);
    setSelectedId(first?.id ?? null);
  };

  const selectMessage = (id: string) => {
    setSelectedId(id);
    setMessages((current) => current.map((message) => (message.id === id ? { ...message, read: true } : message)));
  };

  const openCompose = () => {
    setComposeOpen(true);
  };

  const closeCompose = () => {
    setComposeOpen(false);
    setDraft({ to: '', subject: '', body: '' });
  };

  const sendDraft = () => {
    const to = draft.to.trim();
    if (!to) {
      showToast('Add a recipient first');
      return;
    }
    const subject = draft.subject.trim() || '(no subject)';
    const body = draft.body.trim();
    const message: MailMessage = {
      id: `sent-${Date.now()}`,
      folder: 'sent',
      fromName: 'Me',
      fromEmail: 'me@openskydive.local',
      to,
      subject,
      preview: body.replace(/\s+/g, ' ').slice(0, 96) || 'No message body',
      body: body || '(No message body)',
      time: 'Just now',
      read: true,
      tint: '#38BDF8',
    };
    setMessages((current) => [message, ...current]);
    setComposeOpen(false);
    setDraft({ to: '', subject: '', body: '' });
    showToast(`Message sent to ${to}`);
  };

  return (
    <div className="mail-app">
      <aside className="mail-rail">
        <div className="mail-brand">
          <span className="mail-brand-mark">
            <Mail size={17} strokeWidth={2.2} />
          </span>
          <strong>Mail</strong>
        </div>
        <button
          type="button"
          className="mail-compose-btn"
          data-agent="mail.compose"
          data-agent-name="Compose new email"
          data-agent-role="button"
          data-agent-app="mail"
          onClick={openCompose}
        >
          <PenLine size={16} /> Compose
        </button>
        <nav className="mail-folders" aria-label="Mail folders">
          {FOLDERS.map((item) => {
            const Icon = item.icon;
            const count = item.id === 'inbox' ? unread : 0;
            return (
              <button
                key={item.id}
                type="button"
                className={`mail-folder ${folder === item.id ? 'active' : ''}`}
                data-agent={`mail.folder.${item.id}`}
                data-agent-name={`${item.label} folder${count ? `, ${count} unread` : ''}`}
                data-agent-role="button"
                data-agent-app="mail"
                onClick={() => selectFolder(item.id)}
              >
                <Icon size={15} />
                <span>{item.label}</span>
                {count > 0 && <em>{count}</em>}
              </button>
            );
          })}
        </nav>
        <div className="mail-rail-foot">
          <span className="mail-avatar me">ME</span>
          <div>
            <strong>Demo account</strong>
            <span>me@openskydive.local</span>
          </div>
        </div>
      </aside>

      <section className="mail-list">
        <header className="mail-list-head">
          <div>
            <h3>{FOLDERS.find((f) => f.id === folder)?.label}</h3>
            <span>{visible.length} messages</span>
          </div>
          <Archive size={15} className="mail-head-icon" />
        </header>
        <div className="mail-items">
          {visible.length === 0 && <p className="mail-empty">No messages here.</p>}
          {visible.map((message) => (
            <button
              key={message.id}
              type="button"
              className={`mail-item ${selected?.id === message.id ? 'active' : ''} ${!message.read ? 'unread' : ''}`}
              data-agent={`mail.message.${message.id}`}
              data-agent-name={`${message.fromName}: ${message.subject}`}
              data-agent-role="button"
              data-agent-app="mail"
              onClick={() => selectMessage(message.id)}
            >
              <span className="mail-avatar" style={{ background: message.tint }}>
                {initials(folder === 'sent' ? message.to.split('@')[0] : message.fromName)}
              </span>
              <span className="mail-item-body">
                <span className="mail-item-top">
                  <strong>{folder === 'sent' ? `To: ${message.to}` : message.fromName}</strong>
                  <em>{message.time}</em>
                </span>
                <span className="mail-item-subject">{message.subject}</span>
                <span className="mail-item-preview">{message.preview}</span>
              </span>
              {message.starred && <Star size={13} className="mail-star" fill="currentColor" />}
            </button>
          ))}
        </div>
      </section>

      <section className="mail-read">
        {selected ? (
          <>
            <header className="mail-read-head">
              <div>
                <span className="eyebrow">{folder === 'sent' ? 'Sent message' : folder === 'trash' ? 'Trash' : 'Inbox'}</span>
                <h2>{selected.subject}</h2>
              </div>
              <button
                type="button"
                className={`icon-button ${selected.starred ? 'starred' : ''}`}
                aria-label="Star message"
                title="Star message"
                onClick={() =>
                  setMessages((current) =>
                    current.map((message) => (message.id === selected.id ? { ...message, starred: !message.starred } : message)),
                  )
                }
              >
                <Star size={16} fill={selected.starred ? 'currentColor' : 'none'} />
              </button>
            </header>
            <div className="mail-sender-row">
              <span className="mail-avatar" style={{ background: selected.tint }}>
                {initials(folder === 'sent' ? selected.to.split('@')[0] : selected.fromName)}
              </span>
              <div>
                <strong>{folder === 'sent' ? `To: ${selected.to}` : selected.fromName}</strong>
                <span>
                  {folder === 'sent' ? 'me@openskydive.local' : selected.fromEmail} · {selected.time}
                </span>
              </div>
            </div>
            <div className="mail-body">{selected.body}</div>
            <div className="mail-reply-row">
              <button type="button" className="ghost-button" onClick={openCompose}>
                <PenLine size={14} /> Reply
              </button>
              <span>Demo mail stays in this tab.</span>
            </div>
          </>
        ) : (
          <div className="mail-read-empty">
            <Mail size={34} strokeWidth={1.4} />
            <strong>Select a message to read</strong>
            <span>Your demo mail is private to this browser tab.</span>
          </div>
        )}
      </section>

      {composeOpen && (
        <div
          className="mail-compose-backdrop"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) closeCompose();
          }}
        >
          <div className="mail-compose" role="dialog" aria-modal="true" aria-label="New message">
            <div className="mail-compose-head">
              <div>
                <span className="eyebrow">New message</span>
                <strong>Compose email</strong>
              </div>
              <button
                type="button"
                className="icon-button"
                data-agent="mail.compose.close"
                data-agent-name="Close composer"
                data-agent-role="button"
                data-agent-app="mail"
                aria-label="Close composer"
                title="Close composer"
                onClick={closeCompose}
              >
                <X size={16} />
              </button>
            </div>
            <div className="mail-compose-fields">
              <label className="mail-field">
                <span>To</span>
                <input
                  data-agent="mail.compose.to"
                  data-agent-name="Recipient"
                  data-agent-role="textbox"
                  data-agent-app="mail"
                  value={draft.to}
                  placeholder="name@example.com"
                  autoFocus
                  spellCheck={false}
                  onChange={(event) => setDraft({ ...draft, to: event.target.value })}
                />
              </label>
              <label className="mail-field">
                <span>Subject</span>
                <input
                  data-agent="mail.compose.subject"
                  data-agent-name="Subject"
                  data-agent-role="textbox"
                  data-agent-app="mail"
                  value={draft.subject}
                  placeholder="What is this about?"
                  onChange={(event) => setDraft({ ...draft, subject: event.target.value })}
                />
              </label>
              <label className="mail-field body">
                <span>Message</span>
                <textarea
                  data-agent="mail.compose.body"
                  data-agent-name="Message body"
                  data-agent-role="textbox"
                  data-agent-app="mail"
                  value={draft.body}
                  placeholder="Write your message…"
                  spellCheck={false}
                  onChange={(event) => setDraft({ ...draft, body: event.target.value })}
                />
              </label>
            </div>
            <div className="mail-compose-foot">
              <span className="mail-review-note">Sending asks you to review first.</span>
              <button
                type="button"
                className="solid-button send"
                data-agent="mail.compose.send"
                data-agent-name="Send email"
                data-agent-role="button"
                data-agent-app="mail"
                data-risk="true"
                onClick={sendDraft}
              >
                <Send size={15} /> Send
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="mail-toast" role="status">
          <Send size={14} /> {toast}
        </div>
      )}
    </div>
  );
}
