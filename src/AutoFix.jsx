import React from 'react';
import { ArrowRight, Check, ChevronRight, FlaskConical, RefreshCw, Search, Wrench } from 'lucide-react';
import { defaultFix, phases } from '../server/auto-fix.mjs';
import { caseStatuses } from '../server/sdlc-test-results.mjs';
import './auto-fix.css';

const icons = { analyze: Search, fix: Wrench, verify: FlaskConical };
const count = new Intl.NumberFormat('vi-VN');

export function FixEditor({ config, change }) {
  const patch = (key, value) => change({ ...config, [key]: value });
  const limit = (key, name, max) => <label>{name}<input type="number" min="1" step="1" max={max}
    value={config[key]} onChange={(event) => patch(key, event.target.value)} /></label>;
  return <section className="fix-editor" data-enabled={!!config}>
    <label className="gate-toggle"><RefreshCw size={15} /> Auto Fix &amp; Verify
      <input type="checkbox" checked={!!config} onChange={(event) => change(event.target.checked ? { ...defaultFix } : null)} />
    </label>
    {config && <>
      <small>Chỉ sửa khi báo cáo Playwright hợp lệ có ca lỗi và kết quả dưới ngưỡng. Để trống skill để dùng prompt mặc định.</small>
      {Object.entries(phases).map(([key, name], i) => <label className="fix-skill" key={key}>
        <span>{i + 1} · {name}</span>
        <input aria-label={'Skill ' + name} list="orbit-sdlc-skills" maxLength={120} placeholder="Chỉ prompt"
          value={config[key]} onChange={(event) => patch(key, event.target.value)} />
      </label>)}
      <label>Phạm vi kiểm thử lại<select value={config.scope} onChange={(event) => patch('scope', event.target.value)}>
        <option value="all">Toàn bộ testcase</option><option value="failed">Chỉ các ca lỗi</option>
      </select></label>
      {config.scope === 'failed' && <small>Kết quả của ca chưa chạy lại được giữ nguyên. Những ca này có thể phát sinh lỗi mới mà bạn chưa thấy.</small>}
      <label>Session khi sửa<select value={config.history} onChange={(event) => patch('history', event.target.value)}>
        <option value="new">Session mới cho từng pha</option><option value="keep">Tiếp tục session kiểm thử</option>
      </select></label>
      <div className="gate-fields">{limit('rounds', 'Số vòng tối đa', 10)}{limit('minutes', 'Tổng phút', 1440)}</div>
      {limit('tokens', 'Tổng token cho các vòng sửa')}
      <small>Không tính thời gian chờ duyệt. Token gồm cả cache, kiểm tra sau mỗi lần Claude trả lời nên có thể vượt mức trong lần gọi cuối.</small>
      <label className="gate-toggle">Duyệt trước mỗi vòng sửa
        <input type="checkbox" checked={config.approval} onChange={(event) => patch('approval', event.target.checked)} />
      </label>
      {!config.approval && <strong>Claude có thể sửa mã trong checkout mà không chờ duyệt vòng, kể cả khi chạy theo lịch.</strong>}
      <small>Tự dừng khi số lỗi không giảm, thiếu bằng chứng hoặc chạm giới hạn. Quyền công cụ vẫn theo Claude Code.</small>
    </>}
  </section>;
}

function Round({ row, report }) {
  return <details className="fix-round">
    <summary><ChevronRight size={14} /><strong>Vòng {row.number}</strong>
      {row.after ? <><span>{row.before.failed} → {row.after.failed} lỗi</span>
        <span className="fix-positive">{row.fixed} hết lỗi</span><span>{row.regression} mới lỗi</span></> :
        <span>{row.phases.at(-1)?.status === 'running' ? phases[row.phases.at(-1).key] : 'Chưa xác minh'}</span>}
    </summary>
    <div>
      {row.decision && <small>Đã duyệt · {new Date(row.decision.at).toLocaleString('vi-VN')} {row.decision.note}</small>}
      {row.changes?.map((change, i) => <p className="fix-change" key={i}><span>{change.name}</span>
        <b data-count={change.to}>{caseStatuses[change.from]} → {caseStatuses[change.to]}</b></p>)}
      {row.changes?.length === 50 && <small>Hiện tối đa 50 thay đổi. Xem báo cáo để đối chiếu đầy đủ.</small>}
      <div className="fix-links">
        <button type="button" className="sdlc-link-button" onClick={() => report(row.beforeFile)}>Báo cáo trước</button>
        {row.reportFile && <button type="button" className="sdlc-link-button" onClick={() => report(row.reportFile)}>Báo cáo sau</button>}
        {row.reportFile && row.rawFile && row.rawFile !== row.reportFile &&
          <button type="button" className="sdlc-link-button" onClick={() => report(row.rawFile)}>Các ca đã chạy lại</button>}
      </div>
      {row.phases.map((part) => <details key={part.key}>
        <summary><ChevronRight size={13} />{phases[part.key]} {part.skill && ' · /' + part.skill}
          {part.tokens != null && <small>{count.format(part.tokens)} token</small>}</summary>
        {part.sessionId && <small>Session · {part.sessionId}</small>}
        {part.result && <pre>{part.result}</pre>}
      </details>)}
    </div>
  </details>;
}

export function FixProgress({ gate, config, report }) {
  const { repair, fixPending } = gate;
  const current = repair.rounds.at(-1);
  const pending = fixPending && gate.status === 'waiting';
  const number = repair.rounds.length + Number(pending);
  return <div className="fix-progress">
    <div className="fix-title"><RefreshCw size={15} /> Auto Fix &amp; Verify
      <span>Vòng {number} / {config.rounds}</span></div>
    <div className="fix-phases">
      {Object.entries(phases).map(([key, name], i) => {
        const part = !pending && current?.phases[i];
        const Icon = part?.status === 'passed' ? Check : icons[key];
        return <React.Fragment key={key}>
          {i > 0 && <ArrowRight size={13} />}
          <div data-state={part?.status}><Icon size={16} /><b>{name}</b>
            <small>{config[key] ? '/' + config[key] : 'Prompt'}</small></div>
        </React.Fragment>;
      })}
    </div>
    <div className="fix-stats">
      <span>{config.scope === 'all' ? 'Toàn bộ testcase' : 'Chỉ ca lỗi · ghép với kết quả cũ'}</span>
      <span>{config.history === 'keep' ? 'Giữ session' : 'Session mới mỗi pha'}</span>
      <span>{count.format(repair.tokens)} / {count.format(config.tokens)} token</span>
      <span>{Math.floor(repair.elapsed / 60000)}p {Math.floor(repair.elapsed / 1000) % 60}s / {config.minutes}p</span>
    </div>
    {pending && <p>Duyệt sẽ cho phép Claude phân tích, sửa mã trong checkout và chạy lại kiểm thử cho vòng này.</p>}
    {repair.stop && !gate.reasons.includes(repair.stop) && <p>{repair.stop}</p>}
    {current?.phases.some((part) => part.key === 'fix') && !current.after && !['running', 'queued'].includes(gate.status) &&
      <p>Vòng này có thể đã thay đổi mã nhưng chưa xác minh xong. Hãy kiểm tra diff và chạy lại kiểm thử.</p>}
    {repair.rounds.map((row) => <Round key={row.number} {...{ row, report }} />)}
  </div>;
}
