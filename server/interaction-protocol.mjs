export const requestKinds = {
  permission: 'Chờ duyệt quyền', question: 'Chờ trả lời', plan: 'Chờ duyệt kế hoạch', form: 'Chờ điền biểu mẫu',
  terminal: 'Cần thao tác trong Claude Code',
};

export const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const agentId = /^[\w.:-]{1,160}$/;
export const plainObject = (value) => Boolean(value && typeof value === 'object' && !Array.isArray(value));

function questionFields(input) {
  const fields = input.questions;
  if (!Array.isArray(fields) || !fields.length || fields.length > 4) return null;
  const unique = new Set();
  for (const field of fields) {
    if (!plainObject(field) || typeof field.question !== 'string' || !field.question.trim() || unique.has(field.question) ||
        !Array.isArray(field.options) || !field.options.length || field.options.length > 12 ||
        !field.options.every((item) => plainObject(item) && typeof item.label === 'string')) return null;
    unique.add(field.question);
  }
  return fields;
}

function formFields(schema) {
  if (schema?.type !== 'object' || !plainObject(schema.properties)) return null;
  const fields = Object.entries(schema.properties);
  if (!fields.length || fields.length > 30 ||
      Object.keys(schema).some((key) => !['type', 'properties', 'required', 'additionalProperties', 'title', 'description', '$schema'].includes(key)) ||
      (schema.required && (!Array.isArray(schema.required) || schema.required.some((key) => !Object.hasOwn(schema.properties, key))))) return null;
  return fields.every(([, field]) => plainObject(field) && ['string', 'boolean', 'integer', 'number'].includes(field.type) &&
    Object.keys(field).every((key) => ['type', 'title', 'description', 'enum', 'default', 'minLength', 'maxLength', 'minimum', 'maximum', 'format'].includes(key)) &&
    (!field.format || (field.type === 'string' && ['email', 'uri', 'date', 'date-time'].includes(field.format))) &&
    (!field.enum || Array.isArray(field.enum) && field.enum.length && field.enum.every((value) => typeof value === typeof ({ string: '', number: 1, integer: 1, boolean: true })[field.type]))) ? fields : null;
}

export function normalizeHook(payload) {
  if (!plainObject(payload) || typeof payload.session_id !== 'string' || !uuid.test(payload.session_id) ||
      typeof payload.hook_event_name !== 'string') return null;
  const path = typeof payload.transcript_path === 'string' ? payload.transcript_path.split(/[/\\]/).filter(Boolean) : [];
  const projectKey = path.at(-1)?.toLowerCase() === payload.session_id.toLowerCase() + '.jsonl' ? path.at(-2) : null;
  return {
    raw: payload, event: payload.hook_event_name, nativeSession: payload.session_id.toLowerCase(), projectKey,
    agentId: typeof payload.agent_id === 'string' && agentId.test(payload.agent_id) ? payload.agent_id : 'claude',
    agentName: (typeof payload.agent_type === 'string' && payload.agent_type.slice(0, 80)) || '',
    toolName: typeof payload.tool_name === 'string' ? payload.tool_name.slice(0, 160) : '',
    toolId: typeof payload.tool_use_id === 'string' ? payload.tool_use_id : '',
  };
}

const text = (value, fallback) => typeof value === 'string' && value.trim() ? value.trim() : fallback;

export function hookRequest(hook) {
  const { event, toolName, raw } = hook;
  const input = plainObject(raw.tool_input) ? raw.tool_input : {};
  if (event === 'PreToolUse' && toolName === 'AskUserQuestion') {
    const questions = questionFields(input);
    return questions ? { kind: 'question', input, questions, detail: questions[0].question } : null;
  }
  if (event === 'PermissionRequest' && toolName && toolName !== 'AskUserQuestion') {
    const plan = toolName === 'ExitPlanMode';
    if (plan && !text(input.plan, '')) return null;
    return { kind: plan ? 'plan' : 'permission', input,
      detail: plan ? 'Claude muốn thực hiện kế hoạch' : text(input.command || input.file_path || input.path || input.description, toolName) };
  }
  if (event === 'Elicitation') {
    const fields = raw.mode !== 'url' && formFields(raw.requested_schema);
    return fields ? { kind: 'form', fields, required: raw.requested_schema.required || [],
      detail: text(raw.message, 'MCP cần bạn điền biểu mẫu'), server: text(raw.mcp_server_name, 'MCP') } : null;
  }
  if (event === 'Notification' && ['permission_prompt', 'elicitation_dialog', 'elicitation_url_dialog'].includes(raw.notification_type)) {
    return { kind: 'terminal', detail: text(raw.message, 'Claude Code đang hiện hộp thoại'), notification: raw.notification_type };
  }
  return null;
}

function answerQuestions(questions, values) {
  if (!Array.isArray(values) || values.length !== questions.length) throw new Error('Hãy trả lời đủ các câu hỏi.');
  return Object.fromEntries(questions.map((question, index) => {
    const answer = values[index];
    if (typeof answer === 'string' && answer.trim() && answer.length <= 8000) return [question.question, answer.trim()];
    if (question.multiSelect && Array.isArray(answer) && answer.length &&
        answer.every((value) => question.options.some((option) => option.label === value))) {
      return [question.question, [...new Set(answer)].join(', ')];
    }
    throw new Error('Hãy trả lời câu hỏi ' + (index + 1) + '.');
  }));
}

function fieldValid(field, value) {
  if (field.type === 'integer' ? !Number.isSafeInteger(value) : typeof value !== field.type) return false;
  if (field.enum && !field.enum.includes(value)) return false;
  if (typeof value === 'number') return Number.isFinite(value) && !(value < field.minimum || value > field.maximum);
  if (typeof value !== 'string') return true;
  if (value.length < field.minLength || value.length > field.maxLength || value.length > 16_000) return false;
  if (field.format === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  if (field.format === 'uri') { try { return Boolean(new URL(value).protocol); } catch { return false; } }
  if (field.format === 'date') return /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value));
  if (field.format === 'date-time') return value.includes('T') && Number.isFinite(Date.parse(value));
  return true;
}

function answerForm(request, values) {
  if (!plainObject(values)) throw new Error('Dữ liệu biểu mẫu không hợp lệ.');
  return Object.fromEntries(request.fields.flatMap(([key, field]) => {
    if (!Object.hasOwn(values, key)) {
      if (request.required.includes(key)) throw new Error('Hãy điền ' + (field.title || key) + '.');
      return [];
    }
    if (!fieldValid(field, values[key])) throw new Error('Giá trị của ' + (field.title || key) + ' không hợp lệ.');
    return [[key, values[key]]];
  }));
}

export function hookResponse(request, action) {
  const send = (value) => ({ hookSpecificOutput: { hookEventName: request.event, ...value } });
  if (action?.type === 'terminal') return {};
  if (['permission', 'plan'].includes(request.kind)) {
    if (action?.type === 'deny') return send({ decision: { behavior: 'deny', message: 'Người dùng từ chối trong Orbit.' } });
    if (action?.type === 'allow') return send({ decision: { behavior: 'allow', ...(request.kind === 'plan' && { updatedInput: request.input }) } });
  }
  if (request.kind === 'question' && action?.type === 'answer') {
    return send({ permissionDecision: 'allow', updatedInput: { ...request.input, answers: answerQuestions(request.questions, action.values) } });
  }
  if (request.kind === 'form') {
    if (action?.type === 'answer') return send({ action: 'accept', content: answerForm(request, action.values) });
    if (action?.type === 'deny') return send({ action: 'decline' });
  }
  throw new Error('Thao tác không hợp lệ cho yêu cầu này.');
}
