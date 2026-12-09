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

const Message = memo(function Message({ message, highlighted, assistantName }) {
  const claude = message.role === 'assistant';
  return <article className={'chat-message ' + message.role + (highlighted ? ' highlighted-message' : '')}
    data-message-id={message.id} tabIndex={highlighted ? -1 : undefined}>
    <div className="message-meta">
      <span className="message-avatar" aria-hidden="true">{claude ? 'C' : 'B'}</span>
      <strong>{claude ? assistantName : assistantName === 'Claude' ? 'Bạn' : 'Yêu cầu'}</strong>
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

export default function Conversation({ sessionId, demoMessages, replayMessages, focusMessage, onReplySeen, assistantName = 'Claude' }) {
  const [feed, setFeed] = useState({ messages: [], hasOlder: false, hasNewer: false });
  const [error, setError] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [latestMode, setLatestMode] = useState(false);
  const [targetMissing, setTargetMissing] = useState(false);
  const [following, setFollowing] = useState(!focusMessage);
  const [replayLimit, setReplayLimit] = useState(32);
  const scroller = useRef(null);
  const follow = useRef(!focusMessage);
  const focusDone = useRef(false);
  const olderRequest = useRef(null);
  const anchorHeight = useRef(null);
  const lastRecorded = useRef(null);
  const targetIndex = replayMessages && focusMessage && !latestMode ? replayMessages.findIndex((message) => message.id === focusMessage) : -1;
  const replayStart = replayMessages ? Math.min(Math.max(0, replayMessages.length - replayLimit),
    targetIndex < 0 ? Infinity : Math.max(0, targetIndex - Math.floor(replayLimit / 2))) : 0;
  const messages = replayMessages ? replayMessages.slice(replayStart, replayStart + replayLimit) : demoMessages || feed.messages;
  const sample = Boolean(demoMessages || replayMessages);
  const url = '/api/sessions/' + sessionId + '/conversation';

  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    let timer;
    let cursor;
    let firstPage = true;
    let historical = false;
    async function poll() {
      try {
        let more;
        do {
          const target = firstPage && !latestMode ? focusMessage : null;
          const tail = target ? '?around=' + encodeURIComponent(target) : cursor ? '?after=' + encodeURIComponent(cursor) : '';
          const page = await getJson(url + tail, controller.signal);
          if (controller.signal.aborted) return;
          const replace = firstPage || page.reset;
          firstPage = false;
          historical = Boolean(target && page.hasNewer && !page.reset);
          if (target && page.reset) {
            setTargetMissing(true);
            focusDone.current = true;
          }
          setFeed((previous) => {
            if (replace) return { messages: page.messages, hasOlder: page.hasOlder, hasNewer: historical };
            if (page.messages.length === 1 && previous.messages.at(-1)?.text === page.messages[0].text) return previous;
            return { ...previous, messages: mergeMessages(previous.messages, page.messages) };
          });
          cursor = page.messages.at(-1)?.id || (replace ? undefined : cursor);
          more = page.hasNewer && !historical;
        } while (more);
        setError('');
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem.message);
      } finally {
        if (!controller.signal.aborted && !historical) timer = setTimeout(poll, 2_000);
      }
    }
    poll();
    return () => {
      clearTimeout(timer);
      controller.abort();
      olderRequest.current?.abort();
    };
  }, [url, sample, focusMessage, latestMode]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (replayMessages) {
      const tail = replayMessages.at(-1);
      const previous = lastRecorded.current;
      if (previous?.id !== tail?.id || previous?.text !== tail?.text) {
        follow.current = true;
        setFollowing(true);
      }
      lastRecorded.current = tail;
    }
    if (focusMessage && !focusDone.current) {
      const target = element.querySelector('[data-message-id="' + CSS.escape(focusMessage) + '"]');
      if (target) {
        focusDone.current = true;
        element.scrollTop += target.getBoundingClientRect().top - element.getBoundingClientRect().top - 15;
        target.focus({ preventScroll: true });
        const reply = messages.find((item) => item.id === focusMessage && item.role === 'assistant');
        if (reply) onReplySeen?.(reply);
        return;
      }
    }
    if (anchorHeight.current !== null) {
      element.scrollTop += element.scrollHeight - anchorHeight.current;
      anchorHeight.current = null;
    } else if (follow.current && !feed.hasNewer) {
      element.scrollTop = element.scrollHeight;
      const reply = messages.findLast((item) => item.role === 'assistant');
      if (reply) onReplySeen?.(reply);
    }
  }, [messages, feed.hasNewer, focusMessage, onReplySeen, replayMessages]);

  async function olderMessages() {
    if (replayMessages) {
      if (scroller.current) anchorHeight.current = scroller.current.scrollHeight;
      setReplayLimit(replayLimit + 32);
      return;
    }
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
        hasNewer: !page.reset && previous.hasNewer,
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
    const nearEnd = !feed.hasNewer && scrollHeight - clientHeight - scrollTop < 28;
    follow.current = nearEnd;
    setFollowing(nearEnd);
    if (nearEnd) {
      const reply = messages.findLast((item) => item.role === 'assistant');
      if (reply) onReplySeen?.(reply);
    }
  }

  function jumpToLatest() {
    follow.current = true;
    setFollowing(true);
    focusDone.current = true;
    setTargetMissing(false);
    if (feed.hasNewer) {
      setLatestMode(true);
      return;
    }
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
    const reply = messages.findLast((item) => item.role === 'assistant');
    if (reply) onReplySeen?.(reply);
  }

  return <section className="conversation-view" aria-label="Hội thoại Claude Code">
    <div className="conversation-strip">
      <span><i className={'state-dot ' + (sample ? 'demo' : error ? 'error' : 'active')} />
        {replayMessages ? 'Hội thoại tại mốc phát lại' : demoMessages ? 'Hội thoại mẫu' : error ? 'Chưa đồng bộ' : 'Đồng bộ từ transcript'}
      </span>
      {!following && <button type="button" onClick={jumpToLatest}><ArrowDown size={13} />{replayMessages ? 'Tin cuối ở mốc này' : 'Đến mới nhất'}</button>}
    </div>
    {(error || targetMissing) && <p className="conversation-error" role="status">{error || 'Tin nhắn này không còn trong transcript.'}</p>}
    <div className="conversation-scroll" ref={scroller} onScroll={onScroll} tabIndex={0} aria-label="Tin nhắn trong session">
      {(feed.hasOlder || replayStart > 0) && <button type="button" className="conversation-older" disabled={loadingOlder} onClick={olderMessages}>
        {loadingOlder ? 'Đang tải…' : 'Tải tin nhắn cũ hơn'}
      </button>}
      {messages.length ? messages.map((message) => <Message key={message.id} message={message} assistantName={assistantName}
        highlighted={message.id === focusMessage && !latestMode} />) :
        <div className="conversation-empty"><MessagesSquare size={22} /><p>{replayMessages
          ? 'Chưa có tin nhắn tại thời điểm này.' : 'Tin nhắn và phản hồi sẽ hiện khi Claude ghi vào transcript.'}</p></div>}
    </div>
  </section>;
}
