import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, Film, Pause, Play, Radio, RotateCcw, StepBack, StepForward } from 'lucide-react';
import { getJson } from './api';
import { indexReplay, projectReplay, replayNeighbor } from './replay';

const clock = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 1,
});

function elapsed(ms) {
  const seconds = Math.floor(ms / 1_000);
  const hours = Math.floor(seconds / 3_600);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60].map((part) => String(part).padStart(2, '0'));
  if (hours) parts.unshift(String(hours));
  return parts.join(':');
}

export function useReplay(id, demoRecording, initialAt) {
  const [recording, setRecording] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setRecording(null);
    setCursor(null);
    setPlaying(false);
    setError('');
    if (!id) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const data = id === 'demo' ? demoRecording :
          await getJson('/api/sessions/' + id + '/replay', controller.signal);
        if (controller.signal.aborted) return;
        if (data.start === null) {
          setError('Session này chưa có sự kiện có thể phát lại.');
          return;
        }
        setRecording(indexReplay(data));
        setCursor(Math.min(data.end, Math.max(data.start, initialAt ?? data.start)));
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem.message);
      }
    };
    load();
    return () => controller.abort();
  }, [id, demoRecording, initialAt, attempt]);

  useEffect(() => {
    if (!playing || !recording) return;
    let lastTick = performance.now();
    const timer = setInterval(() => {
      const tick = performance.now();
      const step = Math.round(Math.min(300, tick - lastTick) * speed);
      lastTick = tick;
      setCursor((value) => Math.min(recording.end, value + step));
    }, 80);
    return () => clearInterval(timer);
  }, [playing, recording, speed]);

  useEffect(() => {
    if (playing && cursor >= recording?.end) setPlaying(false);
  }, [playing, cursor, recording]);

  const snapshot = useMemo(() => recording && cursor !== null && recording.id === id ? projectReplay(recording, cursor) : null,
    [recording, cursor, id]);
  return {
    recording: snapshot ? recording : null, cursor, snapshot, playing, speed, error,
    setSpeed, retry: () => setAttempt(attempt + 1),
    seek(time) { setPlaying(false); setCursor(time); },
    toggle() {
      if (!recording || recording.start === recording.end) return;
      if (cursor === recording.end) setCursor(recording.start);
      setPlaying(!playing);
    },
  };
}

export default function ReplayControls({ replay, close }) {
  const { recording, cursor, playing, speed, seek, toggle, setSpeed, snapshot, error, retry } = replay;
  const target = recording ? replayNeighbor(recording.times, cursor, 1) : null;
  const previous = recording ? replayNeighbor(recording.times, cursor, -1) : null;
  const progress = recording && recording.end > recording.start ? (cursor - recording.start) * 100 / (recording.end - recording.start) : 0;
  const event = snapshot?.events[0];
  const agent = event && snapshot.agents.find((item) => item.id === event.agentId);
  const replayEnded = recording?.end === cursor;
  const playLabel = playing ? 'Tạm dừng phát lại' : replayEnded ? 'Phát lại từ đầu' : 'Bắt đầu phát lại';
  const PlayIcon = playing ? Pause : replayEnded ? RotateCcw : Play;
  return <section className="panel replay-controls" aria-label="Timeline phát lại">
    <div className="replay-toolbar">
      <span className="section-icon"><Film size={17} /></span>
      <div className="replay-heading"><h2>Phát lại session</h2><p>Agent và hội thoại theo thời điểm bạn chọn</p></div>
      <button className="button secondary replay-live" type="button" onClick={close}><Radio size={15} />Về trực tiếp</button>
    </div>
    {recording ? <div className="replay-body">
      <div className="replay-track">
        <div className="replay-time"><span>{clock.format(cursor)}</span><span>{elapsed(cursor - recording.start)} / {elapsed(recording.end - recording.start)}</span></div>
        <input type="range" min={recording.start} max={recording.end} step={1} value={cursor} aria-label="Thời điểm phát lại"
          aria-valuetext={clock.format(cursor)} style={{ '--replay-progress': progress + '%' }}
          disabled={recording.start === recording.end} onChange={(event) => seek(Number(event.target.value))}
          onKeyDown={(event) => {
            const back = event.key === 'ArrowLeft' || event.key === 'ArrowDown';
            const forward = event.key === 'ArrowRight' || event.key === 'ArrowUp';
            if (!back && !forward) return;
            event.preventDefault();
            const time = back ? previous : target;
            if (time !== null) seek(time);
          }} />
      </div>
      <div className="replay-actions">
        <button className="icon-button" type="button" aria-label="Mốc trước" title="Mốc trước" disabled={previous === null} onClick={() => seek(previous)}><StepBack size={16} /></button>
        <button className="icon-button replay-play" type="button" aria-label={playLabel} title={playLabel}
          disabled={recording.start === recording.end} onClick={toggle}><PlayIcon size={16} /></button>
        <button className="icon-button" type="button" aria-label="Mốc sau" title="Mốc sau" disabled={target === null} onClick={() => seek(target)}><StepForward size={16} /></button>
        <label className="select-wrap replay-speed">
          <select value={speed} aria-label="Tốc độ phát lại" onChange={(event) => setSpeed(Number(event.target.value))}>
            {[1, 4, 16, 64].map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
          </select><ChevronDown size={14} />
        </label>
        {event && <span className="replay-event" title={event.detail || event.title}>{agent?.name || 'Claude'} · {event.title}</span>}
      </div>
    </div> : <div className="replay-loading" role="status">
      <span>{error || 'Đang đọc lịch sử của session…'}</span>
      {error && <button className="button secondary" type="button" onClick={retry}>Thử lại</button>}
    </div>}
  </section>;
}
