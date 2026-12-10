(() => {
  'use strict';

  const STORAGE_KEY = 'MY_DAILY_PLAN_V2';

  const INITIAL_STATE = {
    profile: {
      fullName: '',
      regNo: '',
      institution: '',
      course: '',
      semester: '',
      academicYear: '',
      avatar: ''
    },
    subjects: [],
    sessions: [],
    settings: {
      theme: 'light',
      studyDuration: 45,
      shortBreak: 10,
      longBreak: 30,
      dailyHours: 4,
      wakeTime: '06:00',
      sleepTime: '22:30'
    }
  };

  let state = loadData();
  let viewMode = 'today';
  let refDate = todayISO();

  // Timer state
  let timerId = null;
  let timerMode = 'study';
  let secondsLeft = (state.settings.studyDuration || 45) * 60;
  let secondsTotal = secondsLeft;
  let isRunning = false;

  /* ---------------- Storage & Date Helpers ---------------- */
  function cloneObj(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return cloneObj(INITIAL_STATE);
      const parsed = JSON.parse(raw);
      return {
        profile: { ...INITIAL_STATE.profile, ...(parsed.profile || {}) },
        subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        settings: { ...INITIAL_STATE.settings, ...(parsed.settings || {}) }
      };
    } catch (_) {
      return cloneObj(INITIAL_STATE);
    }
  }

  function saveData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      toast('Unable to save data to LocalStorage.', 'error');
    }
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function esc(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayISO() {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  }

  function toDate(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(y || 2026, (m || 1) - 1, d || 1);
  }

  function toISO(dt) {
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function dayName(iso) {
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return names[toDate(iso).getDay()] || 'Monday';
  }

  function mondayOf(iso) {
    const dt = toDate(iso);
    const day = dt.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    dt.setDate(dt.getDate() + diff);
    return dt;
  }

  function minsOf(t) {
    if (!t || !t.includes(':')) return 0;
    const [h, m] = t.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function timeFromMins(total) {
    const c = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)));
    return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
  }

  function durationMins(start, end) {
    return Math.max(0, minsOf(end) - minsOf(start));
  }

  function fmtDate(iso) {
    if (!iso) return '';
    return toDate(iso).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  function overlaps(dateStr, startStr, endStr, ignoreId = null) {
    const s1 = minsOf(startStr);
    const e1 = minsOf(endStr);
    return state.sessions.some((item) => {
      if (item.date !== dateStr) return false;
      if (ignoreId && item.id === ignoreId) return false;
      const s2 = minsOf(item.startTime);
      const e2 = minsOf(item.endTime);
      return s1 < e2 && e1 > s2;
    });
  }

  function findSubject(id) {
    return state.subjects.find((s) => s.id === id) || null;
  }

  function sortedSessions(list) {
    return [...list].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return minsOf(a.startTime) - minsOf(b.startTime);
    });
  }

  /* ---------------- Toast & Confirm ---------------- */
  function toast(msg, type = 'info') {
    const box = document.getElementById('toast-container');
    if (!box) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  function confirmAction(title, message) {
    return new Promise((resolve) => {
      const modal = document.getElementById('confirm-modal');
      const okBtn = document.getElementById('confirm-ok');
      const cancelBtn = document.getElementById('confirm-cancel');
      const closeBtn = document.getElementById('confirm-close');

      document.getElementById('confirm-title').textContent = title;
      document.getElementById('confirm-message').textContent = message;
      modal.classList.remove('hidden');

      const done = (val) => {
        modal.classList.add('hidden');
        okBtn.removeEventListener('click', onOk);
        cancelBtn.removeEventListener('click', onNo);
        closeBtn.removeEventListener('click', onNo);
        resolve(val);
      };

      const onOk = () => done(true);
      const onNo = () => done(false);

      okBtn.addEventListener('click', onOk);
      cancelBtn.addEventListener('click', onNo);
      closeBtn.addEventListener('click', onNo);
    });
  }

  /* ---------------- Navigation & Theme ---------------- */
  const TITLES = {
    dashboard: 'Dashboard',
    subjects: 'My Subjects',
    'create-timetable': 'Create Timetable',
    'my-timetable': 'My Timetable',
    progress: 'Study Progress',
    timer: 'Study Timer',
    'export-pdf': 'Export PDF',
    profile: 'My Profile',
    settings: 'Settings',
    about: 'About'
  };

  function closeSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.add('hidden');
  }

  function goSection(secId) {
    document.querySelectorAll('.view-section').forEach((s) => s.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));

    const sec = document.getElementById(`section-${secId}`);
    const nav = document.querySelector(`.nav-item[data-section="${secId}"]`);
    if (sec) sec.classList.add('active');
    if (nav) nav.classList.add('active');

    document.getElementById('page-title').textContent = TITLES[secId] || 'MY DAILY PLAN';
    closeSidebar();

    if (secId === 'dashboard') renderDashboard();
    if (secId === 'subjects') renderSubjects();
    if (secId === 'create-timetable') syncGeneratorForms();
    if (secId === 'my-timetable') renderTimetable();
    if (secId === 'progress') renderProgress();
    if (secId === 'timer') renderTimerDropdown();
    if (secId === 'export-pdf') renderPDF();
  }

  function applyTheme(t) {
    const mode = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    state.settings.theme = mode;
    saveData();
    const btn = document.getElementById('theme-toggle-btn');
    if (btn) btn.textContent = mode === 'dark' ? '☀️' : '🌙';
  }

  /* ---------------- Profile ---------------- */
  function renderProfile() {
    const p = state.profile;
    const name = p.fullName && p.fullName.trim() ? p.fullName.trim() : 'User';
    const pic = p.avatar || 'assets/logo.webp';

    document.getElementById('topbar-username').textContent = name;
    document.getElementById('topbar-avatar').src = pic;
    document.getElementById('profile-pic-preview').src = pic;
    document.getElementById('dashboard-welcome').textContent =
      p.fullName && p.fullName.trim() ? `Welcome, ${p.fullName.trim()}!` : 'Welcome to MY DAILY PLAN!';

    document.getElementById('p-fullname').value = p.fullName || '';
    document.getElementById('p-regno').value = p.regNo || '';
    document.getElementById('p-institution').value = p.institution || '';
    document.getElementById('p-course').value = p.course || '';
    document.getElementById('p-semester').value = p.semester || '';
    document.getElementById('p-year').value = p.academicYear || '';
  }

  function bindProfile() {
    document.getElementById('profile-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fullName = document.getElementById('p-fullname').value.trim();
      if (!fullName) {
        toast('Full Name is required.', 'error');
        return;
      }
      state.profile.fullName = fullName;
      state.profile.regNo = document.getElementById('p-regno').value.trim();
      state.profile.institution = document.getElementById('p-institution').value.trim();
      state.profile.course = document.getElementById('p-course').value.trim();
      state.profile.semester = document.getElementById('p-semester').value.trim();
      state.profile.academicYear = document.getElementById('p-year').value.trim();
      saveData();
      renderProfile();
      toast('Profile saved!', 'success');
    });

    document.getElementById('profile-pic-file').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file || !file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const max = 200;
          let w = img.width;
          let h = img.height;
          if (w > h && w > max) {
            h = Math.round((h * max) / w);
            w = max;
          } else if (h > max) {
            w = Math.round((w * max) / h);
            h = max;
          }
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          state.profile.avatar = canvas.toDataURL('image/png');
          saveData();
          renderProfile();
          toast('Profile picture updated.', 'success');
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('profile-pic-remove').addEventListener('click', () => {
      state.profile.avatar = '';
      document.getElementById('profile-pic-file').value = '';
      saveData();
      renderProfile();
      toast('Profile picture removed.');
    });
  }

  /* ---------------- Subjects ---------------- */
  function resetSubjectForm() {
    document.getElementById('subject-edit-id').value = '';
    document.getElementById('subject-form').reset();
    document.getElementById('subject-difficulty').value = 'Medium';
    document.getElementById('subject-form-title').textContent = 'Add New Subject';
    document.getElementById('subject-submit-btn').textContent = 'Save Subject';
    document.getElementById('subject-cancel-btn').classList.add('hidden');
  }

  function renderSubjects() {
    const listEl = document.getElementById('subjects-list');
    const q = (document.getElementById('subject-search').value || '').toLowerCase().trim();
    document.getElementById('subjects-count').textContent = state.subjects.length;

    const filtered = state.subjects.filter(
      (s) => s.name.toLowerCase().includes(q) || (s.code && s.code.toLowerCase().includes(q))
    );

    if (state.subjects.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <h4>No Subjects Added Yet</h4>
          <p>Add your own subjects or modules using the form.</p>
        </div>`;
      return;
    }

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>No matching subjects found.</p></div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map(
        (s) => `
        <div class="subject-card">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
              <span class="small-muted" style="font-weight:700;">${esc(s.code || 'NO CODE')}</span>
              <span class="badge badge-${s.difficulty.toLowerCase()}">${esc(s.difficulty)}</span>
            </div>
            <h4 style="margin:0.35rem 0;">${esc(s.name)}</h4>
            <p class="small-muted">${esc(s.notes || 'No personal notes.')}</p>
          </div>
          <div style="display:flex; gap:0.5rem;">
            <button type="button" class="btn btn-sm btn-secondary" data-edit-sub="${s.id}">Edit</button>
            <button type="button" class="btn btn-sm btn-danger" data-del-sub="${s.id}">Delete</button>
          </div>
        </div>`
      )
      .join('');
  }

  function bindSubjects() {
    document.getElementById('subject-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const editId = document.getElementById('subject-edit-id').value;
      const code = document.getElementById('subject-code').value.trim();
      const name = document.getElementById('subject-name').value.trim();
      const difficulty = document.getElementById('subject-difficulty').value;
      const notes = document.getElementById('subject-notes').value.trim();

      if (!name) {
        toast('Subject name is required.', 'error');
        return;
      }

      if (editId) {
        const idx = state.subjects.findIndex((s) => s.id === editId);
        if (idx !== -1) {
          state.subjects[idx] = { ...state.subjects[idx], code, name, difficulty, notes };
          toast('Subject updated!', 'success');
        }
      } else {
        state.subjects.push({ id: uid('sub'), code, name, difficulty, notes });
        toast('Subject added!', 'success');
      }

      saveData();
      resetSubjectForm();
      renderSubjects();
      renderDashboard();
    });

    document.getElementById('subject-cancel-btn').addEventListener('click', resetSubjectForm);
    document.getElementById('subject-search').addEventListener('input', renderSubjects);

    document.getElementById('subjects-list').addEventListener('click', async (e) => {
      const editBtn = e.target.closest('[data-edit-sub]');
      const delBtn = e.target.closest('[data-del-sub]');

      if (editBtn) {
        const s = findSubject(editBtn.dataset.editSub);
        if (!s) return;
        document.getElementById('subject-edit-id').value = s.id;
        document.getElementById('subject-code').value = s.code || '';
        document.getElementById('subject-name').value = s.name;
        document.getElementById('subject-difficulty').value = s.difficulty;
        document.getElementById('subject-notes').value = s.notes || '';
        document.getElementById('subject-form-title').textContent = 'Edit Subject';
        document.getElementById('subject-submit-btn').textContent = 'Update Subject';
        document.getElementById('subject-cancel-btn').classList.remove('hidden');
      }

      if (delBtn) {
        const id = delBtn.dataset.delSub;
        const s = findSubject(id);
        if (!s) return;
        const ok = await confirmAction(
          'Delete Subject',
          `Delete "${s.name}" and any study sessions scheduled for it?`
        );
        if (!ok) return;
        state.subjects = state.subjects.filter((x) => x.id !== id);
        state.sessions = state.sessions.filter((x) => x.subjectId !== id);
        saveData();
        renderSubjects();
        renderDashboard();
        toast('Subject deleted.');
      }
    });
  }

  /* ---------------- Timetable Generator ---------------- */
  function fillSubjectSelect(sel, selectedId = '') {
    if (!sel) return;
    if (state.subjects.length === 0) {
      sel.innerHTML = '<option value="">-- Add a subject first --</option>';
      return;
    }
    sel.innerHTML = state.subjects
      .map((s) => {
        const label = s.code ? `${s.code} – ${s.name}` : s.name;
        return `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${esc(label)} (${s.difficulty})</option>`;
      })
      .join('');
  }

  function syncGeneratorForms() {
    const has = state.subjects.length > 0;
    document.getElementById('manual-no-subjects').classList.toggle('hidden', has);
    document.getElementById('auto-no-subjects').classList.toggle('hidden', has);
    fillSubjectSelect(document.getElementById('manual-subject'));

    const mDate = document.getElementById('manual-date');
    if (!mDate.value) mDate.value = todayISO();
    document.getElementById('manual-day').value = dayName(mDate.value);

    const aWeek = document.getElementById('auto-week-start');
    if (!aWeek.value) aWeek.value = toISO(mondayOf(todayISO()));
  }

  function bindGenerator() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(btn.dataset.tab).classList.add('active');
      });
    });

    document.getElementById('manual-date').addEventListener('change', (e) => {
      document.getElementById('manual-day').value = dayName(e.target.value);
    });

    document.getElementById('manual-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (state.subjects.length === 0) {
        toast('Please add a subject first.', 'error');
        return;
      }
      const subjectId = document.getElementById('manual-subject').value;
      const date = document.getElementById('manual-date').value;
      const startTime = document.getElementById('manual-start').value;
      const endTime = document.getElementById('manual-end').value;
      const studyType = document.getElementById('manual-type').value;
      const location = document.getElementById('manual-location').value.trim();
      const notes = document.getElementById('manual-notes').value.trim();

      if (!subjectId || !date || !startTime || !endTime) {
        toast('Fill in all required fields.', 'error');
        return;
      }
      if (minsOf(endTime) <= minsOf(startTime)) {
        toast('End time must be after start time.', 'error');
        return;
      }
      if (overlaps(date, startTime, endTime)) {
        toast('Session overlaps with an existing time slot!', 'error');
        return;
      }

      state.sessions.push({
        id: uid('ses'),
        subjectId,
        date,
        day: dayName(date),
        startTime,
        endTime,
        studyType,
        location,
        notes,
        status: 'pending',
        actualMinutes: 0
      });
      saveData();
      toast('Session added to timetable!', 'success');
      document.getElementById('manual-location').value = '';
      document.getElementById('manual-notes').value = '';
      renderDashboard();
    });

    document.getElementById('auto-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.subjects.length === 0) {
        toast('Add your own subjects first.', 'error');
        return;
      }

      const weekStart = document.getElementById('auto-week-start').value;
      const dStart = minsOf(document.getElementById('auto-start-time').value);
      const dEnd = minsOf(document.getElementById('auto-end-time').value);
      const maxDayMins = Math.round(parseFloat(document.getElementById('auto-daily-hours').value) * 60);
      const sesMins = parseInt(document.getElementById('auto-session-mins').value, 10);
      const brkMins = parseInt(document.getElementById('auto-break-mins').value, 10);
      const loc = document.getElementById('auto-location').value.trim();
      const conflictMode = document.getElementById('auto-conflict-mode').value;
      const days = Array.from(document.querySelectorAll('input[name="auto-day"]:checked')).map((c) => c.value);

      if (days.length === 0) {
        toast('Select at least one day.', 'error');
        return;
      }
      if (dEnd - dStart < sesMins) {
        toast('Daily time window is too short for a session.', 'error');
        return;
      }

      const mon = mondayOf(weekStart);
      const week = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(mon);
        d.setDate(mon.getDate() + i);
        const iso = toISO(d);
        week.push({ iso, dName: dayName(iso) });
      }

      if (conflictMode === 'replace') {
        const ok = await confirmAction(
          'Replace Week Sessions',
          'Existing sessions in this selected week will be replaced. Continue?'
        );
        if (!ok) return;
        const setIso = new Set(week.map((w) => w.iso));
        state.sessions = state.sessions.filter((s) => !setIso.has(s.date));
      }

      const pool = [];
      state.subjects.forEach((sub) => {
        const weight = sub.difficulty === 'Difficult' ? 3 : sub.difficulty === 'Medium' ? 2 : 1;
        for (let k = 0; k < weight; k++) pool.push(sub);
      });

      const types = ['Self Study', 'Revision', 'Practice', 'Reading', 'Assignment', 'Research'];
      let idx = 0;
      let added = 0;

      week.forEach(({ iso, dName }) => {
        if (!days.includes(dName)) return;
        let cur = dStart;
        let used = 0;
        let prevSubId = null;

        while (cur + sesMins <= dEnd && used + sesMins <= maxDayMins) {
          const st = timeFromMins(cur);
          const en = timeFromMins(cur + sesMins);
          if (!overlaps(iso, st, en)) {
            let sub = pool[idx % pool.length];
            if (state.subjects.length > 1 && sub.id === prevSubId) {
              idx++;
              sub = pool[idx % pool.length];
            }
            idx++;
            prevSubId = sub.id;

            state.sessions.push({
              id: uid('ses'),
              subjectId: sub.id,
              date: iso,
              day: dName,
              startTime: st,
              endTime: en,
              studyType: types[added % types.length],
              location: loc,
              notes: `Break: ${brkMins} mins`,
              status: 'pending',
              actualMinutes: 0
            });
            added++;
            used += sesMins;
            cur += sesMins + brkMins;
          } else {
            cur += 15;
          }
        }
      });

      if (added === 0) {
        toast('No free slots available in that window.', 'error');
        return;
      }

      saveData();
      refDate = toISO(mon);
      viewMode = 'weekly';
      toast(`Created ${added} study sessions!`, 'success');
      goSection('my-timetable');
    });
  }

  /* ---------------- Timetable Views & Edit ---------------- */
  function sessionCardHTML(ses) {
    const sub = findSubject(ses.subjectId);
    const title = sub ? (sub.code ? `[${esc(sub.code)}] ${esc(sub.name)}` : esc(sub.name)) : 'Subject';
    const done = ses.status === 'completed';

    return `
      <div class="session-card ${done ? 'completed' : ''}">
        <div>
          <h4>${title} ${sub ? `<span class="badge badge-${sub.difficulty.toLowerCase()}">${sub.difficulty}</span>` : ''}</h4>
          <div class="session-meta">
            <span>📅 ${esc(ses.day)} (${fmtDate(ses.date)})</span>
            <span>⏰ ${esc(ses.startTime)} – ${esc(ses.endTime)}</span>
            <span>📖 ${esc(ses.studyType)}</span>
            ${ses.location ? `<span>📍 ${esc(ses.location)}</span>` : ''}
            <span>${done ? '✅ Completed' : '⏳ Pending'}</span>
          </div>
          ${ses.notes ? `<p class="small-muted" style="margin-top:0.25rem;">${esc(ses.notes)}</p>` : ''}
        </div>
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          <button type="button" class="btn btn-sm ${done ? 'btn-secondary' : 'btn-primary'}" data-toggle-ses="${ses.id}">
            ${done ? 'Pending' : 'Complete'}
          </button>
          <button type="button" class="btn btn-sm btn-secondary" data-edit-ses="${ses.id}">Edit</button>
          <button type="button" class="btn btn-sm btn-danger" data-del-ses="${ses.id}">Delete</button>
        </div>
      </div>`;
  }

  function renderTimetable() {
    document.querySelectorAll('.view-pill').forEach((p) => {
      p.classList.toggle('active', p.dataset.viewMode === viewMode);
    });
    document.getElementById('tt-date').value = refDate;

    const head = document.getElementById('tt-heading');
    const out = document.getElementById('tt-container');

    if (viewMode === 'today' || viewMode === 'daily') {
      const target = viewMode === 'today' ? todayISO() : refDate;
      if (viewMode === 'today') {
        refDate = target;
        document.getElementById('tt-date').value = target;
      }
      head.textContent = `${viewMode === 'today' ? "Today's Study Plan" : 'Daily Timetable'} — ${dayName(target)}, ${fmtDate(target)}`;
      const items = sortedSessions(state.sessions.filter((s) => s.date === target));
      out.innerHTML = items.length
        ? items.map(sessionCardHTML).join('')
        : '<div class="empty-state"><p>No study sessions for this date.</p></div>';
    } else if (viewMode === 'weekly') {
      const mon = mondayOf(refDate);
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      head.textContent = `Weekly Timetable — ${fmtDate(toISO(mon))} to ${fmtDate(toISO(sun))}`;

      let html = '<div class="weekly-grid">';
      for (let i = 0; i < 7; i++) {
        const d = new Date(mon);
        d.setDate(mon.getDate() + i);
        const iso = toISO(d);
        const items = sortedSessions(state.sessions.filter((s) => s.date === iso));
        html += `<div class="week-col"><div class="week-col-title">${dayName(iso)} (${d.getDate()}/${d.getMonth() + 1})</div>`;
        html += items.length
          ? items
              .map((s) => {
                const sub = findSubject(s.subjectId);
                return `
                  <div class="session-card ${s.status === 'completed' ? 'completed' : ''}" style="padding:0.6rem; margin-bottom:0.45rem;">
                    <div>
                      <strong style="font-size:0.85rem;">${esc(sub ? sub.name : 'Subject')}</strong>
                      <div class="small-muted">${s.startTime}–${s.endTime} • ${esc(s.studyType)}</div>
                      <div style="margin-top:0.35rem; display:flex; gap:0.3rem;">
                        <button type="button" class="btn btn-sm btn-secondary" data-toggle-ses="${s.id}">✓</button>
                        <button type="button" class="btn btn-sm btn-secondary" data-edit-ses="${s.id}">Edit</button>
                        <button type="button" class="btn btn-sm btn-danger" data-del-ses="${s.id}">×</button>
                      </div>
                    </div>
                  </div>`;
              })
              .join('')
          : '<p class="small-muted">No sessions</p>';
        html += '</div>';
      }
      html += '</div>';
      out.innerHTML = html;
    } else if (viewMode === 'monthly') {
      const dt = toDate(refDate);
      const y = dt.getFullYear();
      const m = dt.getMonth();
      head.textContent = `Monthly Timetable — ${dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;

      const first = new Date(y, m, 1);
      const last = new Date(y, m + 1, 0);
      const pad = (first.getDay() + 6) % 7;
      const tISO = todayISO();

      let html = '<div class="month-grid">';
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((d) => {
        html += `<div class="month-head">${d}</div>`;
      });
      for (let i = 0; i < pad; i++) html += '<div class="month-cell"></div>';
      for (let day = 1; day <= last.getDate(); day++) {
        const cellISO = toISO(new Date(y, m, day));
        const items = sortedSessions(state.sessions.filter((s) => s.date === cellISO));
        html += `<div class="month-cell ${cellISO === tISO ? 'today' : ''}"><strong>${day}</strong>`;
        html += items
          .map((s) => {
            const sub = findSubject(s.subjectId);
            return `<div class="month-pill">${s.startTime} ${esc(sub ? sub.code || sub.name : 'Study')}</div>`;
          })
          .join('');
        html += '</div>';
      }
      html += '</div>';
      out.innerHTML = html;
    }
  }

  function openEditModal(id) {
    const s = state.sessions.find((x) => x.id === id);
    if (!s) return;
    fillSubjectSelect(document.getElementById('edit-session-subject'), s.subjectId);
    document.getElementById('edit-session-id').value = s.id;
    document.getElementById('edit-session-date').value = s.date;
    document.getElementById('edit-session-start').value = s.startTime;
    document.getElementById('edit-session-end').value = s.endTime;
    document.getElementById('edit-session-type').value = s.studyType;
    document.getElementById('edit-session-status').value = s.status;
    document.getElementById('edit-session-actual').value = s.actualMinutes || durationMins(s.startTime, s.endTime);
    document.getElementById('edit-session-location').value = s.location || '';
    document.getElementById('edit-session-notes').value = s.notes || '';
    document.getElementById('session-modal').classList.remove('hidden');
  }

  function bindTimetableViews() {
    document.querySelectorAll('.view-pill').forEach((p) => {
      p.addEventListener('click', () => {
        viewMode = p.dataset.viewMode;
        renderTimetable();
      });
    });

    document.getElementById('tt-date').addEventListener('change', (e) => {
      if (e.target.value) {
        refDate = e.target.value;
        if (viewMode === 'today') viewMode = 'daily';
        renderTimetable();
      }
    });

    document.getElementById('tt-today').addEventListener('click', () => {
      refDate = todayISO();
      renderTimetable();
    });

    document.getElementById('tt-prev').addEventListener('click', () => {
      const dt = toDate(refDate);
      if (viewMode === 'weekly') dt.setDate(dt.getDate() - 7);
      else if (viewMode === 'monthly') dt.setMonth(dt.getMonth() - 1);
      else {
        dt.setDate(dt.getDate() - 1);
        if (viewMode === 'today') viewMode = 'daily';
      }
      refDate = toISO(dt);
      renderTimetable();
    });

    document.getElementById('tt-next').addEventListener('click', () => {
      const dt = toDate(refDate);
      if (viewMode === 'weekly') dt.setDate(dt.getDate() + 7);
      else if (viewMode === 'monthly') dt.setMonth(dt.getMonth() + 1);
      else {
        dt.setDate(dt.getDate() + 1);
        if (viewMode === 'today') viewMode = 'daily';
      }
      refDate = toISO(dt);
      renderTimetable();
    });

    document.body.addEventListener('click', async (e) => {
      const tBtn = e.target.closest('[data-toggle-ses]');
      const eBtn = e.target.closest('[data-edit-ses]');
      const dBtn = e.target.closest('[data-del-ses]');

      if (tBtn) {
        const s = state.sessions.find((x) => x.id === tBtn.dataset.toggleSes);
        if (!s) return;
        s.status = s.status === 'completed' ? 'pending' : 'completed';
        if (s.status === 'completed' && !s.actualMinutes) {
          s.actualMinutes = durationMins(s.startTime, s.endTime);
        }
        saveData();
        renderTimetable();
        renderDashboard();
        renderProgress();
        toast('Session status updated.', 'success');
      }

      if (eBtn) openEditModal(eBtn.dataset.editSes);

      if (dBtn) {
        const ok = await confirmAction('Delete Session', 'Remove this study session?');
        if (!ok) return;
        state.sessions = state.sessions.filter((x) => x.id !== dBtn.dataset.delSes);
        saveData();
        renderTimetable();
        renderDashboard();
        renderProgress();
        toast('Session removed.');
      }
    });

    const closeEdit = () => document.getElementById('session-modal').classList.add('hidden');
    document.getElementById('session-modal-close').addEventListener('click', closeEdit);
    document.getElementById('session-modal-cancel').addEventListener('click', closeEdit);

    document.getElementById('edit-session-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('edit-session-id').value;
      const subjectId = document.getElementById('edit-session-subject').value;
      const date = document.getElementById('edit-session-date').value;
      const startTime = document.getElementById('edit-session-start').value;
      const endTime = document.getElementById('edit-session-end').value;
      const studyType = document.getElementById('edit-session-type').value;
      const status = document.getElementById('edit-session-status').value;
      const actualMinutes = parseInt(document.getElementById('edit-session-actual').value, 10) || 0;
      const location = document.getElementById('edit-session-location').value.trim();
      const notes = document.getElementById('edit-session-notes').value.trim();

      if (minsOf(endTime) <= minsOf(startTime)) {
        toast('End time must be after start time.', 'error');
        return;
      }
      if (overlaps(date, startTime, endTime, id)) {
        toast('Time conflict with another session.', 'error');
        return;
      }

      const idx = state.sessions.findIndex((x) => x.id === id);
      if (idx !== -1) {
        state.sessions[idx] = {
          ...state.sessions[idx],
          subjectId,
          date,
          day: dayName(date),
          startTime,
          endTime,
          studyType,
          status,
          actualMinutes,
          location,
          notes
        };
        saveData();
        closeEdit();
        renderTimetable();
        renderDashboard();
        renderProgress();
        toast('Session saved!', 'success');
      }
    });
  }

  /* ---------------- Dashboard & Progress ---------------- */
  function renderDashboard() {
    const tISO = todayISO();
    const mon = mondayOf(tISO);
    const weekSet = new Set();
    const dayHrs = { Monday: 0, Tuesday: 0, Wednesday: 0, Thursday: 0, Friday: 0, Saturday: 0, Sunday: 0 };

    for (let i = 0; i < 7; i++) {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      weekSet.add(toISO(d));
    }

    const done = state.sessions.filter((s) => s.status === 'completed');
    const pending = state.sessions.filter((s) => s.status !== 'completed');
    const todayCount = state.sessions.filter((s) => s.date === tISO).length;

    let weekMins = 0;
    state.sessions.forEach((s) => {
      if (weekSet.has(s.date)) {
        const m = durationMins(s.startTime, s.endTime);
        weekMins += m;
        const dn = dayName(s.date);
        if (dayHrs[dn] !== undefined) dayHrs[dn] += m / 60;
      }
    });

    const pct = state.sessions.length ? Math.round((done.length / state.sessions.length) * 100) : 0;

    document.getElementById('stat-subjects').textContent = state.subjects.length;
    document.getElementById('stat-today').textContent = todayCount;
    document.getElementById('stat-completed').textContent = done.length;
    document.getElementById('stat-pending').textContent = pending.length;
    document.getElementById('stat-weekly-hours').textContent = `${(weekMins / 60).toFixed(1)} hrs`;
    document.getElementById('stat-progress').textContent = `${pct}%`;

    const maxH = Math.max(4, ...Object.values(dayHrs));
    const days = [
      ['Monday', 'Mon'],
      ['Tuesday', 'Tue'],
      ['Wednesday', 'Wed'],
      ['Thursday', 'Thu'],
      ['Friday', 'Fri'],
      ['Saturday', 'Sat'],
      ['Sunday', 'Sun']
    ];

    document.getElementById('weekly-overview-bars').innerHTML = days
      .map(([full, short]) => {
        const h = Math.round((dayHrs[full] / maxH) * 100);
        return `
          <div class="bar-col">
            <span class="small-muted" style="font-weight:700;">${dayHrs[full].toFixed(1)}h</span>
            <div class="bar-track"><div class="bar-fill" style="height:${h}%"></div></div>
            <span style="font-size:0.78rem; font-weight:700;">${short}</span>
          </div>`;
      })
      .join('');

    const upcoming = sortedSessions(state.sessions.filter((s) => s.status !== 'completed' && s.date >= tISO)).slice(0, 4);
    document.getElementById('dashboard-upcoming').innerHTML = upcoming.length
      ? upcoming.map(sessionCardHTML).join('')
      : '<div class="empty-state"><p>No upcoming pending sessions.</p></div>';
  }

  function renderProgress() {
    const tISO = todayISO();
    const mon = mondayOf(tISO);
    const weekSet = new Set();
    for (let i = 0; i < 7; i++) {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      weekSet.add(toISO(d));
    }

    const tAll = state.sessions.filter((s) => s.date === tISO);
    const tDone = tAll.filter((s) => s.status === 'completed');
    const tPct = tAll.length ? Math.round((tDone.length / tAll.length) * 100) : 0;

    const wAll = state.sessions.filter((s) => weekSet.has(s.date));
    const wDone = wAll.filter((s) => s.status === 'completed');
    const wPct = wAll.length ? Math.round((wDone.length / wAll.length) * 100) : 0;

    let actualMins = 0;
    state.sessions.forEach((s) => {
      if (s.actualMinutes > 0) actualMins += s.actualMinutes;
      else if (s.status === 'completed') actualMins += durationMins(s.startTime, s.endTime);
    });

    document.getElementById('bar-today').style.width = `${tPct}%`;
    document.getElementById('text-today').textContent = `${tDone.length} of ${tAll.length} completed (${tPct}%)`;
    document.getElementById('bar-week').style.width = `${wPct}%`;
    document.getElementById('text-week').textContent = `${wDone.length} of ${wAll.length} completed (${wPct}%)`;
    document.getElementById('actual-studied-hours').textContent = `${(actualMins / 60).toFixed(1)} hrs`;

    const subBars = document.getElementById('subject-progress-bars');
    if (state.subjects.length === 0) {
      subBars.innerHTML = '<p class="small-muted">No subjects registered yet.</p>';
    } else {
      subBars.innerHTML = state.subjects
        .map((sub) => {
          const all = state.sessions.filter((s) => s.subjectId === sub.id);
          const dn = all.filter((s) => s.status === 'completed');
          const p = all.length ? Math.round((dn.length / all.length) * 100) : 0;
          return `
            <div style="margin-bottom:0.85rem;">
              <div style="display:flex; justify-content:space-between; font-size:0.86rem; font-weight:600;">
                <span>${esc(sub.name)}</span>
                <span>${dn.length}/${all.length} (${p}%)</span>
              </div>
              <div class="progress-track"><div class="progress-bar blue" style="width:${p}%"></div></div>
            </div>`;
        })
        .join('');
    }

    const filter = document.getElementById('progress-status-filter').value;
    const rows = sortedSessions(state.sessions).filter((s) => (filter === 'all' ? true : s.status === filter));
    const tableBox = document.getElementById('progress-log-table');

    if (rows.length === 0) {
      tableBox.innerHTML = '<div class="empty-state"><p>No sessions to display.</p></div>';
      return;
    }

    tableBox.innerHTML = `
      <table class="data-table">
        <thead>
          <tr><th>Date</th><th>Subject</th><th>Time</th><th>Actual (m)</th><th>Status</th><th>Action</th></tr>
        </thead>
        <tbody>
          ${rows
            .map((s) => {
              const sub = findSubject(s.subjectId);
              return `
                <tr>
                  <td>${fmtDate(s.date)}</td>
                  <td>${esc(sub ? sub.name : 'Subject')}</td>
                  <td>${s.startTime}–${s.endTime}</td>
                  <td>${s.actualMinutes || 0}</td>
                  <td><span class="badge ${s.status === 'completed' ? 'badge-easy' : 'badge-medium'}">${s.status}</span></td>
                  <td><button type="button" class="btn btn-sm btn-secondary" data-edit-ses="${s.id}">Update</button></td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>`;
  }

  /* ---------------- Timer & Preferences ---------------- */
  function showTimer() {
    const m = Math.floor(secondsLeft / 60);
    const s = secondsLeft % 60;
    document.getElementById('timer-display').textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function stopTimer() {
    isRunning = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function chooseTimerMode(mode) {
    stopTimer();
    timerMode = mode;
    document.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    const st = state.settings;
    const mins = mode === 'short' ? st.shortBreak : mode === 'long' ? st.longBreak : st.studyDuration;
    document.getElementById('timer-mode-label').textContent =
      mode === 'short' ? 'Short Break' : mode === 'long' ? 'Long Break' : 'Study';
    secondsLeft = (mins || 25) * 60;
    secondsTotal = secondsLeft;
    showTimer();
  }

  function renderTimerDropdown() {
    const sel = document.getElementById('timer-link-session');
    const pending = sortedSessions(state.sessions.filter((s) => s.status !== 'completed'));
    sel.innerHTML =
      '<option value="">-- Unlinked Focus Session --</option>' +
      pending
        .map((s) => {
          const sub = findSubject(s.subjectId);
          return `<option value="${s.id}">${fmtDate(s.date)} ${s.startTime} – ${esc(sub ? sub.name : 'Study')}</option>`;
        })
        .join('');
  }

  function bindTimer() {
    document.getElementById('pref-study-mins').value = state.settings.studyDuration;
    document.getElementById('pref-short-break').value = state.settings.shortBreak;
    document.getElementById('pref-long-break').value = state.settings.longBreak;
    document.getElementById('pref-avail-hours').value = state.settings.dailyHours;
    document.getElementById('pref-wake').value = state.settings.wakeTime;
    document.getElementById('pref-sleep').value = state.settings.sleepTime;
    chooseTimerMode('study');

    document.querySelectorAll('.preset-btn').forEach((b) => {
      b.addEventListener('click', () => chooseTimerMode(b.dataset.mode));
    });

    document.getElementById('timer-start').addEventListener('click', () => {
      if (isRunning) return;
      isRunning = true;
      timerId = setInterval(() => {
        if (secondsLeft > 0) {
          secondsLeft--;
          showTimer();
        } else {
          stopTimer();
          toast('Timer completed!', 'success');
          const linkedId = document.getElementById('timer-link-session').value;
          if (timerMode === 'study' && linkedId) {
            const ses = state.sessions.find((x) => x.id === linkedId);
            if (ses) {
              ses.actualMinutes = (ses.actualMinutes || 0) + Math.round(secondsTotal / 60);
              ses.status = 'completed';
              saveData();
              renderDashboard();
              renderProgress();
            }
          }
        }
      }, 1000);
    });

    document.getElementById('timer-pause').addEventListener('click', stopTimer);
    document.getElementById('timer-reset').addEventListener('click', () => {
      stopTimer();
      secondsLeft = secondsTotal;
      showTimer();
    });

    document.getElementById('time-prefs-form').addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.studyDuration = parseInt(document.getElementById('pref-study-mins').value, 10) || 45;
      state.settings.shortBreak = parseInt(document.getElementById('pref-short-break').value, 10) || 10;
      state.settings.longBreak = parseInt(document.getElementById('pref-long-break').value, 10) || 30;
      state.settings.dailyHours = parseFloat(document.getElementById('pref-avail-hours').value) || 4;
      state.settings.wakeTime = document.getElementById('pref-wake').value;
      state.settings.sleepTime = document.getElementById('pref-sleep').value;
      saveData();
      chooseTimerMode(timerMode);
      toast('Preferences saved!', 'success');
    });
  }


/* ---------------- PDF Export ---------------- */
  function buildPDFHtml() {
    const period = document.getElementById('pdf-period-type').value;
    const refInput = document.getElementById('pdf-ref-date');
    if (!refInput.value) refInput.value = todayISO();
    const rISO = refInput.value;

    let rows = [];
    let periodText = '';

    if (period === 'daily') {
      rows = state.sessions.filter((s) => s.date === rISO);
      periodText = `Period: Daily (${dayName(rISO)}, ${fmtDate(rISO)})`;
    } else if (period === 'monthly') {
      const dt = toDate(rISO);
      const prefix = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      rows = state.sessions.filter((s) => s.date.startsWith(prefix));
      periodText = `Period: Monthly (${dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })})`;
    } else {
      const mon = mondayOf(rISO);
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      rows = state.sessions.filter((s) => s.date >= toISO(mon) && s.date <= toISO(sun));
      periodText = `Period: Weekly (${fmtDate(toISO(mon))} – ${fmtDate(toISO(sun))})`;
    }

    rows = sortedSessions(rows);
    const p = state.profile;

    const topInstitutionLine =
      p.institution && p.institution.trim()
        ? `<div class="pdf-main-heading">${esc(p.institution.trim())}</div>`
        : '';

    const metaLines = [];
    metaLines.push(`<div class="pdf-meta-line">Student Name: ${esc(p.fullName || 'Not Provided')}</div>`);
    if (p.regNo) metaLines.push(`<div class="pdf-meta-line">Registration No: ${esc(p.regNo)}</div>`);
    if (p.course) metaLines.push(`<div class="pdf-meta-line">Course: ${esc(p.course)}</div>`);
    if (p.semester) metaLines.push(`<div class="pdf-meta-line">Semester: ${esc(p.semester)}</div>`);
    if (p.academicYear) metaLines.push(`<div class="pdf-meta-line">Academic Year: ${esc(p.academicYear)}</div>`);

    let bodyHtml = '';
    if (rows.length === 0) {
      bodyHtml =
        '<tr><td colspan="6" style="text-align:center; padding:16px;">No study sessions in this selected period.</td></tr>';
    } else {
      // Group sessions by date so Day appears ONCE per day (rowspan)
      const dayGroups = new Map();
      rows.forEach((s) => {
        if (!dayGroups.has(s.date)) dayGroups.set(s.date, []);
        dayGroups.get(s.date).push(s);
      });

      dayGroups.forEach((daySessions, dateKey) => {
        const span = daySessions.length;
        const dayLabel =
          period === 'monthly'
            ? `${esc(dayName(dateKey))}<br><small style="font-weight:400;">${fmtDate(dateKey)}</small>`
            : esc(dayName(dateKey));

        daySessions.forEach((s, index) => {
          const sub = findSubject(s.subjectId);
          bodyHtml += '<tr>';
          if (index === 0) {
            bodyHtml += `<td rowspan="${span}" class="day-group-cell">${dayLabel}</td>`;
          }
          bodyHtml += `
            <td class="time-cell">${esc(s.startTime)} - ${esc(s.endTime)}</td>
            <td class="code-cell">${esc(sub && sub.code ? sub.code : '—')}</td>
            <td class="module-cell">${esc(sub ? sub.name : 'Subject')}</td>
            <td class="diff-cell">${esc(sub ? sub.difficulty : '—')}</td>
            <td class="type-cell">${esc(s.studyType)}</td>
          </tr>`;
        });
      });
    }

    return `
      <div class="pdf-head-centered">
        <img src="aaaaaa.jpg" alt="MY DAILY PLAN Logo" class="pdf-logo" />
        <div class="pdf-main-heading">MY DAILY PLAN</div>
        ${topInstitutionLine}
        <div class="pdf-sub-heading">PERSONAL STUDY TIMETABLE</div>
        ${metaLines.join('')}
        <div class="pdf-period-line">${esc(periodText)}</div>
      </div>

      <table class="pdf-grid-table">
        <thead>
          <tr>
            <th>Day</th>
            <th>Time</th>
            <th>Code</th>
            <th>Module Name</th>
            <th>Difficulty</th>
            <th>Type</th>
          </tr>
        </thead>
        <tbody>${bodyHtml}</tbody>
      </table>

      <div class="pdf-footer">
        <span>Powered by SON OF ISRAEL SOFTWARE DEVELOPER</span>
        <span>Total Sessions: ${rows.length}</span>
      </div>`;
  }

  function renderPDF() {
    const html = buildPDFHtml();
    document.getElementById('pdf-preview-content').innerHTML = html;
    document.getElementById('print-root').innerHTML = `<div class="pdf-sheet">${html}</div>`;
  }

  function bindPDF() {
    document.getElementById('pdf-ref-date').value = todayISO();
    document.getElementById('pdf-period-type').addEventListener('change', renderPDF);
    document.getElementById('pdf-ref-date').addEventListener('change', renderPDF);
    document.getElementById('btn-refresh-pdf').addEventListener('click', () => {
      renderPDF();
      toast('Preview updated.');
    });
    document.getElementById('btn-print-pdf').addEventListener('click', () => {
      renderPDF();
      window.print();
    });
  }


  /* ---------------- Settings & JSON Backup ---------------- */
  function bindSettings() {
    document.getElementById('settings-toggle-theme').addEventListener('click', () => {
      applyTheme(state.settings.theme === 'dark' ? 'light' : 'dark');
      toast('Theme changed.');
    });

    document.getElementById('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `my-daily-plan-backup-${todayISO()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('JSON backup exported!', 'success');
    });

    document.getElementById('input-import-json').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          const imp = JSON.parse(ev.target.result);
          if (!imp || !Array.isArray(imp.subjects)) throw new Error('Invalid');
          const ok = await confirmAction('Import JSON Backup', 'Overwrite current local data with this backup?');
          if (!ok) return;
          state = {
            profile: { ...INITIAL_STATE.profile, ...(imp.profile || {}) },
            subjects: imp.subjects,
            sessions: Array.isArray(imp.sessions) ? imp.sessions : [],
            settings: { ...INITIAL_STATE.settings, ...(imp.settings || {}) }
          };
          saveData();
          applyTheme(state.settings.theme);
          renderProfile();
          renderSubjects();
          renderDashboard();
          renderTimetable();
          renderProgress();
          renderPDF();
          toast('Backup imported!', 'success');
        } catch (_) {
          toast('Invalid JSON file.', 'error');
        } finally {
          e.target.value = '';
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('btn-clear-all').addEventListener('click', async () => {
      const ok = await confirmAction('Clear All Data', 'Delete all profile, subject, and timetable data on this device?');
      if (!ok) return;
      localStorage.removeItem(STORAGE_KEY);
      state = cloneObj(INITIAL_STATE);
      applyTheme('light');
      renderProfile();
      renderSubjects();
      renderDashboard();
      renderTimetable();
      renderProgress();
      renderPDF();
      toast('All data cleared.');
    });
  }

  /* ---------------- Init ---------------- */
  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(state.settings.theme);

    document.querySelectorAll('.nav-item').forEach((b) => {
      b.addEventListener('click', () => goSection(b.dataset.section));
    });

    document.body.addEventListener('click', (e) => {
      const target = e.target.closest('[data-nav-target]');
      if (target) goSection(target.dataset.navTarget);
    });

    document.getElementById('mobile-menu-btn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebar-overlay').classList.remove('hidden');
    });
    document.getElementById('sidebar-close-btn').addEventListener('click', closeSidebar);
    document.getElementById('sidebar-overlay').addEventListener('click', closeSidebar);
    document.getElementById('theme-toggle-btn').addEventListener('click', () => {
      applyTheme(state.settings.theme === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('progress-status-filter').addEventListener('change', renderProgress);

    const syncOnline = () => {
      document.getElementById('offline-banner').classList.toggle('hidden', navigator.onLine);
    };
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline); 
    syncOnline();

    bindProfile();
    bindSubjects();
    bindGenerator();
    bindTimetableViews();
    bindTimer();
    bindPDF();
    bindSettings();

    renderProfile();
    renderSubjects();
    renderDashboard();
  });
})();