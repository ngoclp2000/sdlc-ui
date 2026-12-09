const ink = '#161621';
export const employeeColors = ['#e3a05e', '#68a69d', '#ae80c6', '#d57674', '#7fa9ca', '#b1ae62', '#e1b6a0'];
const skin = ['#f2bb89', '#cc8b61', '#a96753', '#f7d1ab', '#bc865f'];
const hair = ['#292537', '#69433b', '#403038', '#b47653', '#493536'];
const statusColors = { active: '#b9ebaa', done: '#8bbcdf', idle: '#b5a6b4', error: '#ff9f8e' };
const gestures = [[0, 2], [3, 0], [1, 0], [0, 3]];

function drawing(context) {
  return (color, x, y, width, height) => {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
  };
}

export function drawEmployee(context, unit, phase, selected) {
  const { agent, x, y, route } = unit;
  const rect = drawing(context);
  const walking = route.length > 0;
  const focused = !walking && agent.status === 'active';
  const working = focused && agent.work.working;
  const stride = walking ? phase % 4 : 0;
  const gesture = phase % 4;
  const bob = walking ? stride % 2 : working && gesture === 2 ? 2 : 0;
  const body = Math.round(x) - 8;
  const top = Math.round(y) - 25 - bob;
  const coat = employeeColors[agent.index % employeeColors.length];
  const face = skin[agent.index % skin.length];
  const haircut = hair[(agent.index * 3) % hair.length];
  const status = statusColors[agent.status];
  rect('#302332', body - 3, top + 25 + bob, 22, 4);
  if (selected) {
    rect('#fee6ad', body - 5, top - 3, 8, 1);
    rect('#fee6ad', body - 5, top - 3, 1, 7);
    rect('#fee6ad', body + 13, top - 3, 8, 1);
    rect('#fee6ad', body + 20, top - 3, 1, 7);
    rect('#fee6ad', body - 5, top + 23, 1, 7);
    rect('#fee6ad', body - 5, top + 29, 8, 1);
    rect('#fee6ad', body + 13, top + 29, 8, 1);
    rect('#fee6ad', body + 20, top + 23, 1, 7);
  }
  if (focused) {
    const lit = Math.floor(phase / 2) % 3;
    for (let dot = 0; dot < 3; dot++) {
      rect(dot === lit ? status : '#6a716a', body + dot * 4, top - 7, 2, 2);
    }
  }
  rect(ink, body + 2, top, 12, 13);
  rect(ink, body + 4, top - 2, 8, 2);
  rect(haircut, body + 3, top, 10, 7);
  rect(face, body + 4, top + 5, 8, 7);
  rect(haircut, body + 3, top + 4, agent.index % 2 === 0 ? 4 : 2, 3);
  rect(haircut, body + 11, top + 4, 2, 3);
  const gaze = working && agent.work.zone === 'read' && gesture >= 2 ? 1 : 0;
  rect(ink, body + 6 + gaze, top + 8, 1, 1);
  rect(ink, body + 10 + gaze, top + 8, 1, 1);
  rect(ink, body, top + 12, 16, 9);
  rect(coat, body + 1, top + 13, 14, 7);
  rect('#f4d5b6', body + 6, top + 13, 4, 2);
  const hand = stride % 2;
  rect(face, body + 1, top + 18 - (working ? gestures[gesture][0] : hand), 3, 3);
  rect(face, body + 12, top + 19 - (working ? gestures[gesture][1] : hand), 3, 3);
  rect('#312838', body + 3, top + 20, 4, 5 + (stride === 2 ? 2 : 0));
  rect('#312838', body + 9, top + 20, 4, 5 + (stride === 0 ? 1 : 0));
  rect(ink, body + 2, top + 24 + (stride === 2 ? 2 : 0), 5, 2);
  rect(ink, body + 9, top + 24 + (stride === 0 ? 1 : 0), 5, 2);
  rect(ink, body + 14, top + 1, 7, 7);
  rect(status, body + 16, top + 3, 3, 3);
}
