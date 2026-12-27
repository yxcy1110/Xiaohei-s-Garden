// One page with every key moment of the films: where it sits in the finished
// movie, what should happen there and what did. Pictures lie next to it.
const css = `body{margin:0 auto;max-width:1560px;padding:26px;font:14px/1.6 'Microsoft YaHei',system-ui,sans-serif;background:#fffdf4;color:#183b35}
h1{font-size:25px;margin:0}h2{font-size:20px;margin:30px 0 4px}section{border-top:1px solid #dfe5d7;padding:13px 0}
h3{margin:0;font-size:16px}h3 small{font-weight:400;color:#526d63;margin-left:12px}
.row{display:grid;grid-template-columns:repeat(auto-fill,minmax(236px,1fr));gap:9px;margin-top:9px}
figure{margin:0}img{display:block;width:100%;border-radius:9px}figcaption{font-size:12px;color:#526d63}
.off{color:#b3261e;font-weight:700}p{margin:4px 0}`
export const clock = seconds => Math.floor(seconds / 60) + ':' + (seconds % 60).toFixed(1).padStart(4, '0')
const escape = text => String(text).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

export function timetable(table, fps) {
  const body = table.map(({ film, rows }) => {
    const starts = new Map()
    let at = 0
    for (const c of film.chapters) {
      starts.set(c.id, at)
      at += c.count
    }
    const parts = rows.map(row => {
      const start = starts.get(row.id),
        when = n => clock((start + n) / fps)
      const beats = row.beats.map(q =>
        q.ok
          ? `${escape(q.fact)} ${q.at}`
          : `<span class="off">${escape(q.fact)} 应在 ${q.want}，实际 ${q.at ?? '没有发生'}</span>`
      )
      const shots = row.shots.map(
        s =>
          `<figure><img src="${encodeURI(s.file)}" alt="" loading="lazy"><figcaption>第 ${s.n} 帧 · ${when(s.n)} · ${escape(s.act)}</figcaption></figure>`
      )
      return `<section><h3>${escape(row.id)}<small>${when(0)} 起，${row.count} 帧，全片第 ${start} 帧</small></h3>
<p>${beats.join('　') || '没有登记时刻'}</p><div class="row">${shots.join('')}</div></section>`
    })
    return `<h2>${escape(film.title)}</h2><p>${film.count} 帧，${clock(film.count / fps)}，${film.chapters.length} 章，本次检查 ${rows.length} 章</p>${parts.join('')}`
  })
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>影片时间表</title><style>${css}</style><h1>影片时间表</h1>${body.join('')}</html>\n`
}
