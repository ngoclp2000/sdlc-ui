import { defaultStep } from '../server/sdlc-model.mjs';

export const initialFlow = {
  name: 'Review spec và testcase',
  steps: [
    { ...defaultStep, name: 'Rà soát spec', skill: 'review-spec' },
    { ...defaultStep, name: 'Đối chiếu testcase', skill: 'review-testcase', history: 'keep',
      prompt: 'Đối chiếu tiêu chí trong {{specPath}} với {{testcasePath}}. Chỉ ra kịch bản còn thiếu.', output: 'testcase-review.md' },
    { ...defaultStep, name: 'Tổng hợp báo cáo', skill: '', history: 'new', onSuccess: 'stop',
      prompt: 'Đọc các file trong {{reportDir}}. Viết bản bàn giao và liệt kê việc tiếp theo.', output: 'handoff.md' },
  ],
};

const items = [
  ['QLTruyenThong', 'RC5', '1301382', 'Rà soát luồng xuất bản'],
  ['QLTruyenThong', 'RC5', '1301409', 'Cập nhật thông báo'],
  ['QLTruyenThong', 'RC5', '1301417', 'Kiểm tra phân quyền'],
  ['QLTruyenThong', 'RC4', '1270124', 'Quản lý bản nháp'],
  ['CongViec', 'RC5', '1301655', 'Điều chỉnh bộ lọc'],
  ['Dashboard', 'RC5', '1301671', 'Cập nhật biểu đồ'],
].map(([module, release, id, title]) => ({ module, release, id, title, key: [module, release, id].join('/') }));
const specs = {
  'spec.md': '# Luồng xuất bản\n\nNgười dùng có quyền biên tập có thể lưu bản nháp và gửi nội dung đi duyệt.\n\n## Tiêu chí nghiệm thu\n\n- AC-01. Lưu bản nháp khi đủ trường bắt buộc.\n- AC-02. Hiển thị nhóm duyệt hiện tại.\n- AC-03. Giữ bản nháp khi thao tác gửi thất bại.',
  'testcase.md': '# Testcase\n\n| ID | Kịch bản | Kết quả mong đợi |\n| --- | --- | --- |\n| TC-01 | Lưu bản nháp hợp lệ | Hiện thông báo thành công |\n| TC-02 | Bỏ trống tiêu đề | Hiện lỗi ngay tại trường |\n| TC-03 | Gửi nội dung đi duyệt | Trạng thái chuyển sang Đang duyệt |',
  'plan.md': '# Kế hoạch\n\n1. Rà soát nhóm quyền.\n2. Hoàn thiện quy tắc hiển thị.\n3. Chạy bộ testcase xuất bản.',
  'tasks.md': '# Công việc\n\n- [x] Bổ sung kiểm thử lưu nháp\n- [ ] Kiểm thử gửi lại sau lỗi',
  'research.md': '# Nghiên cứu\n\nĐối chiếu luồng biên tập và trạng thái sau khi gửi.',
  'implement.report.md': '# Báo cáo triển khai\n\nĐã đối chiếu tiêu chí nghiệm thu với các testcase. Còn một kịch bản gửi lại cần chạy.',
};
const initial = { id: 'demo-review', ...initialFlow };
let data = {
  active: 'demo', workspaces: [{ id: 'demo', name: 'MISA.TaskGov.AI', root: 'MISA.TaskGov.AI', specs: '.specify/specs', testData: '.specify/tests/testdata', tfs: '' }],
  flows: [initial], jobs: [], runs: [], otherSchedules: 0,
};

function artifacts(key) {
  const folder = '.specify/specs/' + key;
  const item = items.find((row) => row.key === key);
  const documents = ['spec.md', 'testcase.md', 'plan.md', 'tasks.md', 'research.md'].map((name) => ({
    name, path: folder + '/' + name, kind: name === 'spec.md' ? 'spec' : name === 'testcase.md' ? 'testcase' : name === 'research.md' ? 'document' : 'plan',
  }));
  documents.push({ name: item.id + '.json', path: '.specify/tests/testdata/' + key + '.json', kind: 'data' });
  return { documents, reports: [
    { name: 'results.json', kind: 'report', group: '2026-12-04T17-02-55', path: folder + '/report/2026-12-04T17-02-55/results.json' },
    { name: 'implement.report.md', kind: 'report', path: folder + '/report/implement.report.md' },
  ] };
}

export async function demoSdlc(action, payload) {
  if (action === 'state') return structuredClone(data);
  if (action === 'items') return items;
  if (action === 'artifacts') return artifacts(payload);
  if (action === 'skills') return ['review-spec', 'review-testcase', 'specify.plan'];
  if (action === 'read') {
    const listing = artifacts(payload.item);
    const file = [...listing.documents, ...listing.reports].find((row) => row.path === payload.path);
    const results = file.name === 'results.json' ? { metrics: { passed: 21, failed: 1, flaky: 0, skipped: 2 },
      failures: [{ name: 'Xuất bản › Gửi khi tài khoản mất quyền', detail: 'Mong đợi thông báo từ chối quyền.' }] } : null;
    return { ...file, text: specs[file.name] || JSON.stringify(results?.metrics || { workItem: payload.item.split('/').at(-1), dataset: 'publish-fixture' }, null, 2), results };
  }
  if (action === 'save') {
    const flow = { ...payload, id: payload.id || crypto.randomUUID() };
    data.flows = [...data.flows.filter((row) => row.id !== flow.id), flow];
    return flow;
  }
  if (action === 'run' || action === 'schedule') {
    const flow = data.flows.find((row) => row.id === payload.flowId);
    const record = { id: crypto.randomUUID(), item: payload.item, flow };
    if (action === 'schedule') {
      data.jobs.unshift({ ...record, enabled: true, nextAt: payload.schedule.at, frequency: payload.schedule.frequency, zone: payload.schedule.zone });
    } else {
      const run = { ...record, status: 'running', createdAt: Date.now(), steps: [] };
      data.runs.unshift(run);
      setTimeout(() => {
        if (run.status !== 'running') return;
        run.steps = flow.steps.map((step) => ({ ...step, status: 'passed', result: 'Kết quả mẫu của bước ' + step.name + '.' }));
        run.status = 'passed';
      }, 1200);
    }
    return { id: record.id };
  }
  if (action === 'removeSchedule') data.jobs = data.jobs.filter((entry) => entry.id !== payload);
  if (action === 'stop') data.runs.find((entry) => entry.id === payload).status = 'stopped';
  return structuredClone(data);
}
