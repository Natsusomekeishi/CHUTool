/**
 * 空闲教室查询（教务系统「公共服务 → 空闲教室查询」）。
 *
 * 实测要点（2026-10-28）：
 *  - 接口：`POST /eams/classroom/apply/free!search.action`（表单在 `/eams/classroom/apply/free.action`）
 *  - **必须先让 session 里有 project**：否则页面直接 500「project not selected」。
 *    表现就是「点一下旁边的菜单再点回来就好了」—— 因为别的页面把 project 写进了 session。
 *    这里用 `GET /eams/stdSyllabus.action` 预热，失败时自动补一次。
 *  - **按「天」查会 NPE**（FreeAction.buildApplyTimeByWeekState），只能用「周」模式：
 *    `cycleTime.cycleType=2` + `cycleTime.cycle=1`（连续周）+ `startWeek/endWeek` + `weekday`
 *  - 结果每页 20 条，翻页参数是 `pageNo`（1 起）；总条数在 `pageInfo(1,20,总数)` 里
 *  - 请求太密会返回「请不要过快点点击」（就是用户看到的「错误请重试」），所以要节流
 *
 * 注意：`free!getBuildingsByCampus.action` 在服务端是 **NoSuchMethodException**（页面 JS 调它必 500），
 * 所以楼栋列表只能从 `free.action` 的 `<select>` 里解析，拿不到「校区 → 楼栋」的对应关系。
 */

export type FreeRoom = {
  name: string;
  building: string;
  campus: string;
  type: string;
  capacity: number;
};

export type FreeRoomQuery = {
  /** 2 = 北校区（渭水），3 = 南校区北院 */
  campusId: number;
  /** 教学楼 id，空 = 全部 */
  buildingId: string;
  /** 容量下限，空 = 不限 */
  seats: string;
  /** 1 = 周一 … 7 = 周日 */
  weekday: number;
  /** 教学周（与所选星期同属一周） */
  week: number;
  /** 起始日期 yyyy-MM-dd（与 weekday 对应） */
  date: string;
  /** 起始小节 */
  timeBegin: number;
  /** 结束小节 */
  timeEnd: number;
  pageNo: number;
};

export type ClassroomOptions = {
  campuses: { id: string; label: string }[];
  buildings: { id: string; label: string }[];
  types: { id: string; label: string }[];
};

const BASE_PATH = '/eams';

/** 通用小工具：同源 fetch + postMessage 回传 */
function wrapScript(body: string) {
  return `(async function () {
  var BASE = 'http://bkjw.chd.edu.cn' + ${JSON.stringify(BASE_PATH)};
  function send(payload) { window.ReactNativeWebView.postMessage(JSON.stringify(payload)); }
  function get(path) { return fetch(BASE + path, { credentials: 'include' }).then(function (r) { return r.text(); }); }
  function post(path, body) {
    return fetch(BASE + path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: body
    }).then(function (r) { return r.text(); });
  }
  try {
${body}
  } catch (error) {
    send({ __webTask: true, ok: false, error: 'network:' + String(error) });
  }
})();`;
}

/** 拉「空闲教室查询」页（顺便把 project 预热），拿下拉选项 */
export function buildClassroomOptionsScript() {
  return wrapScript(`
    var html = await get('/classroom/apply/free.action');
    if (html.indexOf('classroom.building.id') < 0) {
      // project 没设置：先去「全校开课查询」把 project 写进 session，再重试
      await get('/stdSyllabus.action');
      html = await get('/classroom/apply/free.action');
    }
    var ok = html.indexOf('classroom.building.id') >= 0;
    send({ __webTask: true, ok: ok, data: ok ? html : '', error: ok ? '' : 'project' });`);
}

/** 查空闲教室（失败时自动预热重试一次） */
export function buildFreeRoomScript(query: FreeRoomQuery) {
  const body = new URLSearchParams({
    'classroom.type.id': '',
    'classroom.campus.id': String(query.campusId),
    'classroom.building.id': query.buildingId,
    seats: query.seats,
    'classroom.name': '',
    'cycleTime.cycleCount': '1',
    'cycleTime.cycleType': '2',
    'cycleTime.cycle': '1',
    'cycleTime.weekday': String(query.weekday),
    'cycleTime.startWeek': String(query.week),
    'cycleTime.endWeek': String(query.week),
    'cycleTime.dateBegin': query.date,
    'cycleTime.dateEnd': query.date,
    roomApplyTimeType: '0',
    timeBegin: String(query.timeBegin),
    timeEnd: String(query.timeEnd),
  }).toString();

  return wrapScript(`
    var form = ${JSON.stringify(body)};
    var html = await post('/classroom/apply/free!search.action', form);
    if (html.indexOf('gridtable') < 0 && html.indexOf('请不要过快点点击') < 0) {
      // 多半是 project 丢了：预热后重试一次
      await get('/stdSyllabus.action');
      html = await post('/classroom/apply/free!search.action', form);
    }
    if (html.indexOf('请不要过快点点击') >= 0) {
      send({ __webTask: true, ok: false, error: 'rate' });
    } else if (html.indexOf('project not selected') >= 0) {
      send({ __webTask: true, ok: false, error: 'project' });
    } else if (html.indexOf('ids.chd.edu.cn') >= 0 || html.indexOf('name="password"') >= 0) {
      // 会话过期：拿回来的是 CAS 登录页
      send({ __webTask: true, ok: false, error: 'login' });
    } else {
      send({ __webTask: true, ok: true, data: html });
    }`);
}

/** 解析 `free.action` 里的三个下拉框 */
export function parseClassroomOptions(html: string): ClassroomOptions {
  const pickSelect = (name: string) => {
    const re = new RegExp(`<select[^>]*name="${name}"[^>]*>([\\s\\S]*?)</select>`);
    const block = re.exec(html)?.[1] ?? '';
    return [...block.matchAll(/<option[^>]*value="([^"]*)"[^>]*>([^<]*)</g)]
      .map((m) => ({ id: m[1].trim(), label: m[2].trim() }))
      .filter((item) => item.id);
  };

  return {
    campuses: pickSelect('classroom.campus.id'),
    buildings: pickSelect('classroom.building.id'),
    types: pickSelect('classroom.type.id'),
  };
}

/** 解析结果表格：序号 / 名称 / 教学楼 / 校区 / 教室设备配置 / 容量 */
export function parseFreeRooms(html: string): FreeRoom[] {
  const tbody = /<tbody[^>]*>([\s\S]*?)<\/tbody>/.exec(html)?.[1];
  if (!tbody) return [];

  const cells = (row: string) =>
    [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) =>
      m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim()
    );

  return [...tbody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((m) => cells(m[1]))
    .filter((list) => list.length >= 6)
    .map((list) => ({
      name: list[1],
      building: list[2],
      campus: list[3],
      type: list[4],
      capacity: Number(list[5]) || 0,
    }));
}

/** 结果总数，来自页面里的 `pageInfo(1,20,750)` */
export function parseFreeTotal(html: string): number {
  const info = /pageInfo\(([^)]*)\)/.exec(html)?.[1] ?? '';
  const parts = info.split(',').map((item) => Number(item.trim()));
  return Number.isFinite(parts[2]) ? parts[2] : 0;
}
