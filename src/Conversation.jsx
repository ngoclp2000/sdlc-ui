import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowDown, Check, Copy, MessagesSquare } from 'lucide-react';
import { getJson } from './api';

const clock = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const markdownPlugins = [remarkGfm];

function CodeBlock({ children }) {
  const [copied, setCopied] = useState('');
  const code = React.Children.toArray(children)[0];
  const text = typeof code?.props?.children === 'string' ? code.props.children : '';
  const language = /language-([^\s]+)/.exec(code?.props?.className || '')?.[1];
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
    } catch {
      setCopied('failed');
    }
  }
  return <div className="conversation-code">
    <div className="code-heading">
      <span>{language || 'Mã'}</span>
      {text && <button type="button" onClick={copy} aria-label="Sao chép mã">
        {copied === text ? <Check size={12} /> : <Copy size={12} />}
        {copied === text ? 'Đã sao chép' : copied === 'failed' ? 'Thử sao chép lại' : 'Sao chép'}
      </button>}
    </div>
    <pre>{children}</pre>
  </div>;
}

const components = {
  pre: CodeBlock,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>,
  img: ({ alt }) => <span>{alt ? '[Ảnh] ' + alt : '[Ảnh]'}</span>,
};

const Message = memo(function Message({ message }) {
  const claude = message.role === 'assistant';
  return <article className={'chat-message ' + message.role}>
    <div className="message-meta">
      <span className="message-avatar" aria-hidden="true">{claude ? 'C' : 'B'}</span>
      <strong>{claude ? 'Claude' : 'Bạn'}</strong>
      <time dateTime={new Date(message.time).toISOString()}>{clock.format(message.time)}</time>
    </div>
    <div className="message-body"><Markdown remarkPlugins={markdownPlugins} components={components}>{message.text}</Markdown></div>
  </article>;
});

function mergeMessages(older, newer) {
  const result = new Map(older.map((item) => [item.id, item]));
  for (const item of newer) {
    if (result.get(item.id)?.text !== item.text) result.set(item.id, item);
  }
  return [...result.values()];
}

export default function Conversation({ sessionId, demoMessages }) {
  const [feed, setFeed] = useState({ messages: [], hasOlder: false });
  const [error, setError] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [following, setFollowing] = useState(true);
  const scroller = useRef(null);
  const follow = useRef(true);
  const olderRequest = useRef(null);
  const anchorHeight = useRef(null);
  const messages = demoMessages || feed.messages;
  const sample = Boolean(demoMessages);
  const url = '/api/sessions/' + sessionId + '/conversation';

  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    let timer;
    let cursor;
    async function poll() {
      try {
        let more;
        do {
          const tail = cursor ? '?after=' + encodeURIComponent(cursor) : '';
          const page = await getJson(url + tail, controller.signal);
          if (controller.signal.aborted) return;
          const replace = !cursor || page.reset;
          setFeed((previous) => {
            if (replace) return { messages: page.messages, hasOlder: page.hasOlder };
            if (page.messages.length === 1 && previous.messages.at(-1)?.text === page.messages[0].text) return previous;
            return { ...previous, messages: mergeMessages(previous.messages, page.messages) };
          });
          cursor = page.messages.at(-1)?.id || (replace ? undefined : cursor);
          more = page.hasNewer;
        } while (more);
        setError('');
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 2_000);
      }
    }
    poll();
    return () => {
      clearTimeout(timer);
      controller.abort();
      olderRequest.current?.abort();
    };
  }, [url, sample]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (anchorHeight.current !== null) {
      element.scrollTop += element.scrollHeight - anchorHeight.current;
      anchorHeight.current = null;
    } else if (follow.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [messages]);

  async function olderMessages() {
    if (!feed.messages.length || olderRequest.current) return;
    const controller = new AbortController();
    olderRequest.current = controller;
    setLoadingOlder(true);
    try {
      const page = await getJson(url + '?before=' + encodeURIComponent(feed.messages[0].id), controller.signal);
      if (controller.signal.aborted) return;
      if (!page.reset && scroller.current) anchorHeight.current = scroller.current.scrollHeight;
      setFeed((previous) => ({
        hasOlder: page.hasOlder,
        messages: page.reset ? page.messages : mergeMessages(page.messages, previous.messages),
      }));
      setError('');
    } catch (problem) {
      if (!controller.signal.aborted) setError(problem.message);
    } finally {
      olderRequest.current = null;
      if (!controller.signal.aborted) setLoadingOlder(false);
    }
  }

  function onScroll(event) {
    const { scrollHeight, clientHeight, scrollTop } = event.currentTarget;
    const nearEnd = scrollHeight - clientHeight - scrollTop < 28;
    follow.current = nearEnd;
    setFollowing(nearEnd);
  }

  function jumpToLatest() {
    follow.current = true;
    setFollowing(true);
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }

  return <section className="conversation-view" aria-label="Hội thoại Claude Code">
    <div className="conversation-strip">
      <span><i className={'state-dot ' + (demoMessages ? 'demo' : error ? 'error' : 'active')} />
        {demoMessages ? 'Hội thoại mẫu' : error ? 'Chưa đồng bộ' : 'Đồng bộ từ transcript'}
      </span>
      {!following && <button type="button" onClick={jumpToLatest}><ArrowDown size={13} />Đến mới nhất</button>}
    </div>
    {error && <p className="conversation-error" role="status">{error}</p>}
    <div className="conversation-scroll" ref={scroller} onScroll={onScroll} tabIndex={0} aria-label="Tin nhắn trong session">
      {feed.hasOlder && <button type="button" className="conversation-older" disabled={loadingOlder} onClick={olderMessages}>
        {loadingOlder ? 'Đang tải…' : 'Tải tin nhắn cũ hơn'}
      </button>}
      {messages.length ? messages.map((message) => <Message key={message.id} message={message} />) :
        <div className="conversation-empty"><MessagesSquare size={22} /><p>Tin nhắn và phản hồi sẽ hiện khi Claude ghi vào transcript.</p></div>}
    </div>
  </section>;
}
