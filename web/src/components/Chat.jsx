import { useLayoutEffect, useRef } from 'react';
import { PanelState } from './States.jsx';
import { MAX_LENGTH } from '../../../server/src/chat/rules.js';

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

export function Chat({ messages, failed, retry, draft, type, send, sending, error, loggedIn, myId }) {
  const list = useRef(null);
  const atBottom = useRef(true);

  // Follow new messages, unless the fan has scrolled up to read older ones.
  useLayoutEffect(() => {
    if (atBottom.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages]);

  function onScroll() {
    const { scrollHeight, scrollTop, clientHeight } = list.current;
    atBottom.current = scrollHeight - scrollTop - clientHeight < 40;
  }

  function onSubmit(event) {
    event.preventDefault();
    atBottom.current = true; // I want to see my own message
    send();
  }

  return (
    <div className="chat">
      {/* aria-live off: a busy chat would talk over the match for screen reader users. */}
      <div className="chat-list" ref={list} onScroll={onScroll} role="log" aria-live="off" aria-label="Chat messages" tabIndex={0}>
        {messages === null && <PanelState what="the chat" failed={failed} retry={retry} />}
        {messages?.length === 0 && <p className="chat-empty">No messages yet. Say something about the last ball.</p>}
        {messages?.map((m) => (
          <article key={m.id} className={m.userId === myId ? 'chat-message mine' : 'chat-message'}>
            <header><b>{m.name}</b><time dateTime={m.createdAt}>{clock.format(new Date(m.createdAt))}</time></header>
            <p dir="auto">{m.text}</p>
          </article>
        ))}
      </div>
      <form onSubmit={onSubmit}>
        <input
          value={draft}
          onChange={(e) => type(e.target.value)}
          maxLength={MAX_LENGTH}
          placeholder="Message other fans"
          aria-label="Message other fans"
          autoComplete="off"
          enterKeyHint="send"
        />
        <button className="button primary" disabled={sending || !draft.trim()}>
          {sending ? 'Sending…' : loggedIn ? 'Send' : 'Log in to send'}
        </button>
      </form>
      <p className="chat-status form-error" role="status">{error}</p>
    </div>
  );
}
