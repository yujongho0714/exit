/* 하원 체크리스트 + 부모님 신청 연결
   부모님이 차량·픽업 신청 화면(check/bus-apply.html)에서 '돌봄·늘봄 픽업'으로 신청한 아이를
   그날 요일 화면 맨 위에 '신청 픽업' 칸으로 보여 줘요. 그날 빠진다고 한 아이도 같이 보여요.
   기존 요일별 명단(DATA)은 건드리지 않아요. 12/21 v3: 도장 계정(출결 앱과 같은 계정)으로 한 번 로그인하면 계속 열려요. */
(function(){
  const CORE = 'https://yujongho0714.github.io/check/busreq-core.js?v=20261223a';
  const W = ['월', '화', '수', '목', '금'];
  let B = null, FB = null, all = [], ABS = [], weekOff = 0, state = 'loading', sig = '', fail = 0, failN = [], total = 0;
  const plain = n => String(n || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, '');
  const CK = 'jd2-busreq-chk';   // 신청 픽업 체크 표시 (날짜|이름) — 다시 그려도 유지
  const chk = { get: () => { try { return JSON.parse(ls.get(CK) || '{}'); } catch(e){ return {}; } }, set: o => ls.set(CK, JSON.stringify(o)) };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ls = { get: k => { try { return localStorage.getItem(k); } catch(e){ return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch(e){} } };

  const css = document.createElement('style');
  css.textContent = `
  .band.req .band-head{background:#fbe9ee;color:#b0244f;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .band.req .band-head .wk{margin-left:auto;display:flex;gap:4px}
  .band.req .band-head .wk button{border:1px solid #e7b9c6;background:#fff;color:#b0244f;border-radius:7px;font:inherit;font-size:12px;font-weight:700;padding:3px 8px;cursor:pointer}
  .band.req .req-meta{font-size:12px;color:#78716A;margin-top:3px}
  .band.req .req-miss{padding:8px 14px;font-size:13px;color:#7f1d1d;border-top:1px dashed #E7E0D4}
  .band.req .req-lock{padding:10px 14px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:13px}
  .band.req .req-lock input{flex:1;min-width:140px;font:inherit;padding:7px 9px;border:1px solid #E7E0D4;border-radius:8px}
  .band.req .req-lock button{font:inherit;font-weight:700;border:0;background:#2E2A24;color:#fff;border-radius:8px;padding:7px 12px;cursor:pointer}
  .band.req .photo-box img{width:100%;height:100%;object-fit:cover}`;
  document.head.appendChild(css);

  const s = document.createElement('script'); s.src = CORE; s.onload = start; s.onerror = () => { state = 'err'; inject(); };
  document.head.appendChild(s);

  async function fbInit(){
    if (FB) return FB;
    const C = await import('/movie/vault/common.js');
    const [{ initializeApp, getApps }, A, F] = await Promise.all([C.fb('app'), C.fb('auth'), C.fb('firestore')]);
    const app = getApps().find(x => x.name === 'buspick') || initializeApp(C.CFG, 'buspick');
    FB = { A, F, auth: A.getAuth(app), db: F.getFirestore(app) }; return FB;
  }
  let timer = 0;
  async function start(){
    B = window.BUSREQ; hook();
    try { await fbInit(); } catch(e){ state = 'err'; inject(); return; }
    FB.A.onAuthStateChanged(FB.auth, async u => {
      if (!u || /@jungdo\.parent$/.test(u.email || '')){ state = 'lock'; all = []; ABS = []; sig = ''; load.kids = null; load.gen = (load.gen || 0) + 1; inject(); return; }
      state = 'loading'; try { inject(); await load(); inject(); } catch(e){ console.log('pick', e); }
      if (!timer) timer = setInterval(async () => { try { if (state !== 'lock' && !document.hidden) await load(); } catch(e){ console.log('pick', e); } }, 30000);
    });
  }
  async function load(){
    const gen = load.gen = (load.gen || 0) + 1;
    try {
      const { F, db } = FB;
      const [rq, ab] = await Promise.all([F.getDocsFromServer(F.collection(db, 'busreq')), F.getDocsFromServer(F.collectionGroup(db, 'abs'))]);
      const o = rq.docs.map(d => [d.id, d.data()]), ax = ab.docs.filter(d => d.ref.parent.parent && d.ref.parent.parent.parent.id === 'absences').map(d => ({ ...d.data(), kid: d.ref.parent.parent.id, d: d.id })).filter(x => !x.cancel && (!B.okAbs || B.okAbs(x)));
      if (gen !== load.gen) return;
      const sg = JSON.stringify([o, ax]); if (sg === sig){ if (state !== 'ok'){ state = 'ok'; inject(); } return; }
      if (load.kids && o.some(([id]) => !load.kids[id]) && Date.now() - (load.kidsAt || 0) > 600000) load.kids = null;   // 새로 온 아이가 있으면 명단을 다시 받아요
      if (!load.kids){ load.kidsAt = Date.now(); try { const st = await F.getDocs(F.collection(db, 'students')); load.kids = {}; st.docs.forEach(d => { const x = d.data(); if (x.vidKey) load.kids[x.vidKey] = plain(x.name); }); } catch(e){} }
      if (gen !== load.gen) return;
      const out = []; let n = 0; const f = [], K = load.kids || {};
      for (const [id, e] of o){ n++; try { const v = JSON.parse(JSON.stringify(e)); if (v.v !== 2 || (B.isKid && !B.isKid(id)) || (B.okReq && !B.okReq(v))) throw 0; v.id = id; v.ph = id.slice(0, 4); if (v.cancel) continue;
          v.sure = !!K[id]; v.n = K[id] || String(v.n || '') + '(명단 확인)'; out.push(v); } catch(err){ f.push(K[id] || '이름 확인 필요'); } }
      const names = K;
      ax.forEach(x => x.n = names[x.kid] || '');
      all = out; ABS = ax; sig = sg; fail = f.length; failN = f; total = n; state = 'ok';
      const c = chk.get(), cut = B.ymd(new Date(Date.now() - 14 * 864e5)); Object.keys(c).forEach(k => { if (k.split('|')[0] < cut) delete c[k]; }); chk.set(c);
      inject();
    } catch(e){ if (gen !== load.gen) return; state = e && e.code === 'permission-denied' ? 'lock' : 'neterr'; inject(); }
  }
  /* 등록된 결석(병결·여행·기타)도 그날 '안 옴'으로 */
  const ATYPE = { sick: '병결', travel: '여행', etc: '결석' };
  const noonOf = d => { const t = B.parse(d); t.setHours(B.DEADLINE_H, 0, 0, 0); return +t; };
  const absLate = x => (x.first || x.at) >= noonOf(x.d);   // 정오 뒤 결석은 차량·픽업 명단에서 빼지 않음 (원장 PC와 같음)
  const absOn = (id, date) => ABS.find(x => x.kid === id && x.d === date && !absLate(x));
  function hook(){
    if (hook.done || typeof window.renderDay !== 'function') return; hook.done = 1;
    const orig = window.renderDay;
    window.renderDay = function(){ const r = orig.apply(this, arguments); try { inject(); } catch(e){} return r; };
  }
  /* 체크리스트 요일 → 그 주의 날짜 (주말에 열면 다음 주) */
  function dateOf(day){
    const t = new Date(); t.setHours(0, 0, 0, 0); const w = t.getDay();
    const mon = new Date(t); mon.setDate(t.getDate() - ((w + 6) % 7) + (w === 0 || w === 6 ? 7 : 0) + weekOff * 7);
    const d = new Date(mon); d.setDate(mon.getDate() + W.indexOf(day)); return B.ymd(d);
  }
  function inject(){
    if (typeof rosterMode !== 'undefined' && rosterMode) return;
    if (typeof editMode !== 'undefined' && editMode) return;
    const sec = document.querySelector('#dayContainer .day-section'); if (!sec) return;
    const old = sec.querySelector('.band.req'); if (old) old.remove();
    if (!B){ if (state !== 'err') return; }
    const day = sec.dataset.day; if (!W.includes(day)) return;
    const band = document.createElement('div'); band.className = 'band req';
    const date = B ? dateOf(day) : '';
    band.innerHTML = `<div class="band-head"><span class="time">신청 픽업</span><span class="label">${B ? B.md(date) : ''} · 부모님이 신청한 돌봄·늘봄 픽업</span>
      <span class="wk"><button type="button" data-w="-1">지난주</button><button type="button" data-w="0">이번 주</button><button type="button" data-w="1">다음 주</button></span></div>`;
    band.querySelector('.wk').onclick = e => { const w = e.target.dataset.w; if (w == null) return; weekOff = w === '0' ? 0 : weekOff + +w; inject(); };
    if (state === 'err'){ band.insertAdjacentHTML('beforeend', '<div class="empty-note">신청 목록을 불러오지 못했어요 (인터넷 확인)</div>'); }
    else if (state === 'lock'){
      band.insertAdjacentHTML('beforeend', '<div class="req-lock">신청 픽업을 보려면 도장 계정으로 한 번 로그인해 주세요 <input type="email" placeholder="도장 계정 이메일" autocomplete="username"><input type="password" placeholder="비밀번호" autocomplete="current-password"><button type="button">열기</button></div>');
      const [em, inp] = band.querySelectorAll('input'), go = async () => { try { await FB.A.signInWithEmailAndPassword(FB.auth, em.value.trim(), inp.value); } catch(e){ inp.value = ''; inp.placeholder = '로그인 실패 — 다시 넣어 주세요'; } };
      band.querySelector('.req-lock button').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
    } else {
      const picks = all.filter(v => (v.dates || []).includes(date) && !absOn(v.id, date)).map(v => ({ v, p: B.planOf(v, date) })).filter(x => x.p && x.p.k === 'pick')
        .sort((a, b) => a.p.pk.t.localeCompare(b.p.pk.t) || a.v.n.localeCompare(b.v.n));
      const miss = all.filter(v => v.miss && v.miss[date] && !absOn(v.id, date));
      const absd = ABS.filter(x => x.d === date && !absLate(x)), absLateD = ABS.filter(x => x.d === date && absLate(x));
      if (state === 'loading'){ band.insertAdjacentHTML('beforeend', '<div class="empty-note">신청 목록 불러오는 중</div>'); const f = sec.querySelector('.band'); f ? sec.insertBefore(band, f) : sec.appendChild(band); return; }
      if (state === 'neterr') band.insertAdjacentHTML('beforeend', '<div class="req-miss">인터넷이 끊겨 마지막으로 받은 목록을 보여 줘요. 빠진 아이가 있을 수 있어요</div>');
      if (fail) band.insertAdjacentHTML('beforeend', `<div class="req-miss"><b>신청 ${total}건 중 ${fail}건을 열지 못했어요.</b> ${esc(failN.join(', '))} — 데리러 가기 전에 확인하세요</div>`);
      if (!picks.length && !fail && state !== 'neterr') band.insertAdjacentHTML('beforeend', '<div class="empty-note">이날 신청 픽업 없음</div>');
      else {
        const ul = document.createElement('ul'); ul.className = 'child-list';
        picks.forEach(({ v, p }, i) => {
          const P = B.PARTS.find(x => x.id === p.p), id = `req-${date}-${i}`;
          const grade = typeof getGrade === 'function' ? getGrade({ n: v.n }) : '';
          const d = B.pickText(p.pk);
          const photo = typeof PHOTOS !== 'undefined' ? PHOTOS[v.n] : '';
          const ride = p.o >= 0 ? `하원 차량 ${P.rows[p.o][2]} ${P.rows[p.o][3]}` : '하원 차량 안 탐';
          const ck = `${date}|${v.n}|${v.ph}|${p.pk.t}|${d}`, done = !!chk.get()[ck];
          const fixed = typeof DATA !== 'undefined' && DATA[day] && ['230', '330', '430'].some(b => (DATA[day][b] || []).some(k => k.n === v.n));
          const li = document.createElement('li'); li.className = 'child-row' + (done ? ' checked' : '');
          li.innerHTML = `<input type="checkbox" id="${id}" ${done ? 'checked' : ''}><label for="${id}" class="child-label"><div class="child-info">
            <div class="name-line"><span class="child-time">${esc(p.pk.t)}</span><span class="child-name">${esc(v.n)}</span><span class="grade-badge${grade ? '' : ' none'}">${esc(grade || '학년?')}</span></div>
            <div class="chips">${typeof buildChips === 'function' ? buildChips(d) : esc(d)}</div>
            <div class="req-meta">${esc(P.name)} 수업 · ${esc(ride)}${v.memo ? ` · 메모: ${esc(v.memo)}` : ''}</div>${fixed ? '<div class="req-meta" style="color:#b0244f;font-weight:700">아래 요일 명단에도 있어요 — 한 번만 데리러 가세요</div>' : ''}</div></label>
            <div class="photo-box${photo ? ' has' : ''}">${photo ? `<img src="${photo}" alt="">` : '<span>사진 없음</span>'}</div>`;
          li.querySelector('input').addEventListener('change', e => { li.classList.toggle('checked', e.target.checked); const c = chk.get(); if (e.target.checked) c[ck] = Date.now(); else delete c[ck]; chk.set(c); if (typeof updateProgress === 'function') updateProgress(); });
          ul.appendChild(li);
        });
        band.appendChild(ul);
      }
      if (miss.length){
        const why = m => m.r === 'etc' ? m.t : (B.MISS.find(x => x[0] === m.r) || [, ''])[1].replace(' 다녀요', '');
        band.insertAdjacentHTML('beforeend', `<div class="req-miss">이날 안 온다고 한 아이: ${miss.map(v => `<b>${esc(v.n)}</b>(${esc(why(v.miss[date]))})`).join(', ')}</div>`);
      }
      if (absd.length) band.insertAdjacentHTML('beforeend', `<div class="req-miss">결석 등록: ${absd.map(x => `<b>${esc(x.n || '이름 확인 필요')}</b>(결석)`).join(', ')}</div>`);
      if (absLateD.length) band.insertAdjacentHTML('beforeend', `<div class="req-miss">정오 뒤 결석 접수(명단엔 그대로, 전화 확인): ${absLateD.map(x => `<b>${esc(x.n || '이름 확인 필요')}</b>`).join(', ')}</div>`);
    }
    const first = sec.querySelector('.band');
    first ? sec.insertBefore(band, first) : sec.appendChild(band);
    sec.querySelectorAll('.req-out').forEach(x => x.remove());
    if (state === 'ok' || state === 'neterr'){
      const missMap = {}; all.forEach(v => { if (v.sure && v.miss && v.miss[date]) missMap[v.n] = v.miss[date]; }); ABS.forEach(x => { if (x.d === date && x.n && !absLate(x)) missMap[x.n] = { r: 'etc', t: '결석' }; });
      sec.querySelectorAll('.band:not(.req) .child-row').forEach(li => { const nm = li.querySelector('.child-name'); const m = nm && missMap[nm.textContent.trim()];
        if (m && !li.querySelector('.req-out')){ const t = document.createElement('div'); t.className = 'req-meta req-out'; t.style.cssText = 'color:#b91c1c;font-weight:700';
          t.textContent = `${B.md(date)} 안 온다고 신청함 (${m.r === 'etc' ? m.t : (B.MISS.find(x => x[0] === m.r) || [, ''])[1].replace(' 다녀요', '')})`; nm.closest('.child-info').appendChild(t); } });
    }
    if (typeof updateProgress === 'function') updateProgress();
  }
})();
