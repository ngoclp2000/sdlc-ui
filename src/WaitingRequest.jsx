import React, { useEffect, useRef, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { getJson } from './api';
import { demoQuestion, finishDemoQuestion } from './demo-interaction';
import './waiting.css';

const outcomes = {
  answered: 'Đã gửi yêu cầu của bạn tới Claude Code.',
  denied: 'Đã gửi từ chối tới Claude Code.',
  terminal: 'Yêu cầu đã chuyển về Claude Code. Tiếp tục ở cửa sổ đang chạy session này.',
  closed: 'Claude Code đã đóng yêu cầu này.',
};

function Questions({ questions, answers, setAnswers }) {
  function update(index, value) {
    setAnswers((previous) => ({ ...previous, [index]: value }));
  }

  return questions.map((question, index) => {
    const choice = answers[index];
    const selected = Array.isArray(choice) ? choice : [];
    return <fieldset key={question.question} className="waiting-fields">
      <legend>{question.question}</legend>
      {question.options.map((option) => <label key={option.label} className="waiting-choice">
        <input type={question.multiSelect ? 'checkbox' : 'radio'} name={'question-' + index} checked={selected.includes(option.label)}
          onChange={(event) => {
            const next = question.multiSelect ? selected.filter((label) => label !== option.label) : [];
            update(index, event.target.checked ? [...next, option.label] : next);
          }} />
        <span>{option.label}{option.description && <small>{option.description}</small>}</span>
      </label>)}
      <label className="waiting-custom">Câu trả lời khác
        <input type="text" maxLength={8000} value={typeof choice === 'string' ? choice : ''} onChange={(event) => update(index, event.target.value)} />
      </label>
    </fieldset>;
  });
}

function FormFields({ fields, required, values, setValues }) {
  return fields.map(([key, schema], index) => {
    const value = values[key] ?? (schema.default ?? '');
    const select = schema.enum || (schema.type === 'boolean' ? [true, false] : null);
    const optionIndex = select?.findIndex((option) => option === value);
    const update = (next) => setValues((previous) => ({ ...previous, [key]: next }));
    const common = { id: 'waiting-form-' + index, required: required.includes(key), name: key };
    const numeric = ['integer', 'number'].includes(schema.type);
    const type = numeric ? 'number' : ({ email: 'email', uri: 'url', date: 'date' }[schema.format] || 'text');
    return <label className="waiting-custom" key={key}>{schema.title || key}
      {select ? <select {...common} value={optionIndex >= 0 ? optionIndex : ''} onChange={(event) => update(event.target.value === '' ? '' : select[Number(event.target.value)])}>
        <option value="">Chọn giá trị</option>
        {select.map((option, index) => <option key={index} value={index}>{typeof option === 'boolean' ? (option ? 'Có' : 'Không') : option}</option>)}
      </select> : <input {...common} type={type} min={schema.minimum} max={schema.maximum}
        minLength={schema.minLength} maxLength={Math.min(16000, schema.maxLength ?? 16000)}
        step={numeric ? (schema.type === 'integer' ? 1 : 'any') : undefined} value={value}
        onChange={(event) => update(numeric && event.target.value !== '' ? event.target.valueAsNumber : event.target.value)} />}
      {schema.description && <small>{schema.description}</small>}
    </label>;
  });
}

export default function WaitingRequest({ id, demo, close, changed }) {
  const dialog = useRef(null);
  const [request, setRequest] = useState(() => demo ? demoQuestion() : null);
  const [answers, setAnswers] = useState({});
  const [values, setValues] = useState({});
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const generation = useRef(0);
  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    let timer;
    async function poll() {
      const revision = generation.current;
      try {
        const entry = await getJson('/api/interaction/' + encodeURIComponent(id), controller.signal);
        if (!controller.signal.aborted && revision === generation.current) setRequest(entry);
      } catch (problem) {
        if (!controller.signal.aborted && revision === generation.current) setError(problem.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 1400);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, demo]);

  async function respond(action) {
    if (pending) return;
    generation.current++;
    setError('');
    setPending(true);
    try {
      const result = demo ? finishDemoQuestion(action.type) : await window.orbitClaude.respond(id, action);
      if (result.error) throw new Error(result.error);
      generation.current++;
      setRequest((previous) => ({ ...previous, ...result }));
      changed();
    } catch (problem) { setError(problem.message); }
    finally { setPending(false); }
  }

  const canAnswer = request?.waitKind === 'question' || request?.waitKind === 'form';
  const canDeny = request?.waitKind === 'permission' || request?.waitKind === 'plan' || request?.waitKind === 'form';
  const live = request?.state === 'waiting';
  const questionReady = request?.waitKind !== 'question' || request.questions.every((_, index) => answers[index]?.length && (Array.isArray(answers[index]) || answers[index].trim()));
  function submit(event) {
    event.preventDefault();
    if (!live || !canAnswer || !questionReady) return;
    const payload = request.waitKind === 'question' ? request.questions.map((question, index) => {
      const answer = answers[index];
      return Array.isArray(answer) && !question.multiSelect ? answer[0] : answer;
    }) : Object.fromEntries(request.fields.flatMap(([key, schema]) => {
      const value = Object.hasOwn(values, key) ? values[key] : schema.default;
      return value === undefined || value === '' ? [] : [[key, value]];
    }));
    void respond({ type: 'answer', values: payload });
  }

  return <dialog ref={dialog} className="dialog waiting-dialog" aria-labelledby="waiting-title" onClose={close}>
    <div className="dialog-inner">
      <div className="panel-heading">
        <span className="section-icon"><BellRing size={17} /></span>
        <div><h2 id="waiting-title">Đang chờ bạn</h2>{request && <p>{request.sessionTitle} · {request.agentName}</p>}</div>
        <button type="button" className="icon-button close" aria-label="Đóng yêu cầu" onClick={() => dialog.current.close()}><X size={16} /></button>
      </div>
      {error && <p className="waiting-error" role="alert">{error}</p>}
      {!request && !error && <p role="status">Đang mở yêu cầu…</p>}
      {request && <form onSubmit={submit} className="waiting-request">
        <div className="waiting-context"><strong>{request.label}</strong>{request.toolName && <code>{request.toolName}</code>}{request.server && <code>{request.server}</code>}</div>
        {request.waitKind !== 'question' && <p>{request.detail}</p>}
        {request.waitKind === 'permission' && <pre aria-label="Tham số tool">{JSON.stringify(request.input, null, 2)}</pre>}
        {request.waitKind === 'plan' && <pre aria-label="Kế hoạch của Claude">{request.input.plan}</pre>}
        {!live && <p className="waiting-outcome" role="status">{outcomes[request.state]}</p>}
        {live && request.waitKind === 'terminal' && <p>Trả lời trong cửa sổ Claude Code đang chạy session này.</p>}
        {live && request.waitKind === 'question' && <Questions questions={request.questions} answers={answers} setAnswers={setAnswers} />}
        {live && request.waitKind === 'form' && <FormFields fields={request.fields} required={request.required} values={values} setValues={setValues} />}
        {live && request.waitKind !== 'terminal' && <div className="waiting-actions">
          {canAnswer ? <button type="submit" className="button primary" disabled={pending || !questionReady}>Gửi câu trả lời</button> :
            <button type="button" className="button primary" disabled={pending} onClick={() => void respond({ type: 'allow' })}>
              {request.waitKind === 'plan' ? 'Duyệt kế hoạch' : 'Cho phép lần này'}
            </button>}
          {canDeny && <button type="button" className="button secondary" disabled={pending} onClick={() => void respond({ type: 'deny' })}>Từ chối</button>}
          <button type="button" className="button secondary" disabled={pending} onClick={() => void respond({ type: 'terminal' })}>Chuyển về Claude Code</button>
        </div>}
      </form>}
    </div>
  </dialog>;
}
