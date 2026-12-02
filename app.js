(() => {
  "use strict";

  const STORAGE_KEY = "banke.schedule.v1";
  const WEEKDAY = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  const WEEKDAY_SHORT = ["日", "一", "二", "三", "四", "五", "六"];
  const WEEK_START_MONDAY = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  const SHIFT_CATEGORIES = [
    { id: "early", label: "早班", helper: "上午至下午的班次", color: "#ed6a4a" },
    { id: "late", label: "晚班", helper: "下午至午夜的班次", color: "#6574cd" },
    { id: "overnight", label: "通宵班", helper: "跨越午夜的班次", color: "#196f74" }
  ];
  const MINUTES_PER_DAY = 24 * 60;
  const TIMELINE_HEIGHT = 960;

  const appContent = document.getElementById("app-content");
  const dayDialog = document.getElementById("day-dialog");
  const dayDialogContent = document.getElementById("day-dialog-content");
  const settingsDialog = document.getElementById("settings-dialog");
  const settingsContent = document.getElementById("settings-content");
  const shiftDialog = document.getElementById("shift-dialog");
  const shiftForm = document.getElementById("shift-form");
  const shiftFormError = document.getElementById("shift-form-error");
  const shiftCategoryInput = document.getElementById("shift-category");
  const breakList = document.getElementById("break-list");
  const deleteShiftButton = document.getElementById("delete-shift-button");
  const toastElement = document.getElementById("toast");

  let toastTimer;
  let dialogShiftIds = [];
  let timelineScrollPending = true;
  let state = loadState();

  function createDefaultState() {
    const today = toISO(new Date());
    const month = today.slice(0, 7);

    return {
      version: 2,
      shifts: [
        {
          id: "early-1",
          name: "早一",
          category: "early",
          color: "#ed6a4a",
          start: "08:00",
          end: "16:00",
          breaks: [{ start: "12:00", end: "13:00" }]
        },
        {
          id: "early-2",
          name: "早二",
          category: "early",
          color: "#d77a38",
          start: "09:00",
          end: "17:00",
          breaks: [{ start: "12:30", end: "13:30" }]
        },
        {
          id: "early-3",
          name: "早三",
          category: "early",
          color: "#b98447",
          start: "10:00",
          end: "18:00",
          breaks: [{ start: "14:00", end: "15:00" }]
        },
        {
          id: "late-1",
          name: "晚一",
          category: "late",
          color: "#6574cd",
          start: "14:00",
          end: "22:00",
          breaks: [{ start: "18:00", end: "19:00" }]
        },
        {
          id: "late-2",
          name: "晚二",
          category: "late",
          color: "#507aa6",
          start: "16:00",
          end: "00:00",
          breaks: [{ start: "20:00", end: "21:00" }]
        },
        {
          id: "late-3",
          name: "晚三",
          category: "late",
          color: "#7a6aa8",
          start: "18:00",
          end: "02:00",
          breaks: [
            { start: "21:00", end: "21:30" },
            { start: "00:00", end: "00:30" }
          ]
        },
        {
          id: "overnight-1",
          name: "通宵",
          category: "overnight",
          color: "#196f74",
          start: "22:00",
          end: "06:00",
          breaks: [{ start: "01:30", end: "02:30" }]
        }
      ],
      plans: {
        [today]: ["early-2"],
        [addDays(today, 1)]: ["early-1", "late-1"],
        [addDays(today, 2)]: ["overnight-1"]
      },
      presets: [
        { id: "preset-early-late", name: "早 + 晚", shiftIds: ["early-1", "late-1"] },
        { id: "preset-double-early", name: "双早", shiftIds: ["early-1", "early-2"] },
        { id: "preset-late-night", name: "晚 + 通宵", shiftIds: ["late-1", "overnight-1"] }
      ],
      dailyRest: {
        enabled: true,
        start: "23:20",
        end: "07:10"
      },
      ui: {
        view: "calendar",
        selectedDate: today,
        calendarMonth: month
      }
    };
  }

  function loadState() {
    const fallback = createDefaultState();

    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || typeof saved !== "object") return fallback;

      const shifts = Array.isArray(saved.shifts)
        ? saved.shifts
            .filter((shift) => shift && typeof shift.id === "string")
            .map((shift) => ({
              id: shift.id,
              name: typeof shift.name === "string" ? shift.name : "未命名班次",
              color: sanitizeColor(shift.color),
              category: normalizeCategory(shift.category, shift.start),
              start: isTime(shift.start) ? shift.start : "08:00",
              end: isTime(shift.end) ? shift.end : "16:00",
              breaks: normalizeBreaks(shift)
            }))
        : fallback.shifts;

      const shiftIds = new Set(shifts.map((shift) => shift.id));
      const selectedDate = isDateString(saved.ui?.selectedDate)
        ? saved.ui.selectedDate
        : fallback.ui.selectedDate;
      const calendarMonth = /^\d{4}-\d{2}$/.test(saved.ui?.calendarMonth || "")
        ? saved.ui.calendarMonth
        : selectedDate.slice(0, 7);
      const plans = migratePlans(saved, shiftIds, selectedDate);
      const savedPresets = Array.isArray(saved.presets)
        ? saved.presets
            .filter((preset) => preset && typeof preset.name === "string")
            .map((preset, index) => ({
              id: typeof preset.id === "string" ? preset.id : `preset-${index}-${Date.now()}`,
              name: preset.name.slice(0, 12),
              shiftIds: Array.isArray(preset.shiftIds)
                ? [...new Set(preset.shiftIds.filter((id) => shiftIds.has(id)))]
                : []
            }))
            .filter((preset) => preset.shiftIds.length > 0)
        : fallback.presets;

      return {
        version: 2,
        shifts,
        plans,
        presets: savedPresets,
        dailyRest: {
          enabled: saved.dailyRest?.enabled !== false,
          start: isTime(saved.dailyRest?.start) ? saved.dailyRest.start : "23:20",
          end: isTime(saved.dailyRest?.end) ? saved.dailyRest.end : "07:10"
        },
        ui: {
          view: saved.ui?.view === "timeline" ? "timeline" : "calendar",
          selectedDate,
          calendarMonth
        }
      };
    } catch {
      return fallback;
    }
  }

  function normalizeCategory(category, start) {
    if (category === "early" || category === "late" || category === "overnight") {
      return category;
    }
    const hour = isTime(start) ? Number(start.slice(0, 2)) : 8;
    if (hour >= 21) return "overnight";
    if (hour >= 12) return "late";
    return "early";
  }

  function normalizeBreaks(shift) {
    if (Array.isArray(shift.breaks)) {
      return shift.breaks
        .filter((item) => isTime(item?.start) && isTime(item?.end) && item.start !== item.end)
        .map((item) => ({ start: item.start, end: item.end }));
    }

    if (shift.hasBreak && isTime(shift.breakStart) && isTime(shift.breakEnd)) {
      return [{ start: shift.breakStart, end: shift.breakEnd }];
    }

    return [];
  }

  function migratePlans(saved, shiftIds, selectedDate) {
    const plans = {};

    if (saved.plans && typeof saved.plans === "object") {
      Object.entries(saved.plans).forEach(([date, ids]) => {
        if (!isDateString(date) || !Array.isArray(ids)) return;
        const validIds = [...new Set(ids.filter((id) => shiftIds.has(id)))];
        if (validIds.length) plans[date] = validIds;
      });
      return plans;
    }

    if (saved.overrides && typeof saved.overrides === "object") {
      Object.entries(saved.overrides).forEach(([date, id]) => {
        if (isDateString(date) && shiftIds.has(id)) plans[date] = [id];
      });
      return plans;
    }

    if (Array.isArray(saved.weekly)) {
      const center = parseISO(selectedDate);
      for (let delta = -45; delta <= 45; delta += 1) {
        const date = new Date(center);
        date.setDate(center.getDate() + delta);
        const index = (date.getDay() + 6) % 7;
        const id = saved.weekly[index];
        if (shiftIds.has(id)) plans[toISO(date)] = [id];
      }
      return plans;
    }

    return createDefaultState().plans;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("浏览器未能保存数据");
    }
  }

  function isDateString(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  function isTime(value) {
    return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  function sanitizeColor(value) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "#ed6a4a";
  }

  function toISO(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function parseISO(value) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day, 12, 0, 0, 0);
  }

  function addDays(value, amount) {
    const date = parseISO(value);
    date.setDate(date.getDate() + amount);
    return toISO(date);
  }

  function todayISO() {
    return toISO(new Date());
  }

  function mondayIndex(value) {
    return (parseISO(value).getDay() + 6) % 7;
  }

  function startOfWeek(value) {
    return addDays(value, -mondayIndex(value));
  }

  function daysInMonth(monthKey) {
    const [year, month] = monthKey.split("-").map(Number);
    return new Date(year, month, 0).getDate();
  }

  function monthLabel(monthKey) {
    const [year, month] = monthKey.split("-").map(Number);
    return `${year}年 ${month}月`;
  }

  function dateLabel(value, withWeekday = true) {
    const date = parseISO(value);
    const base = `${date.getMonth() + 1}月${date.getDate()}日`;
    return withWeekday ? `${base} · ${WEEKDAY[date.getDay()]}` : base;
  }

  function isSameMonth(dateValue, monthKey) {
    return dateValue.slice(0, 7) === monthKey;
  }

  function escapeHTML(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function timeToMinutes(value) {
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
  }

  function durationMinutes(start, end) {
    const startMinutes = timeToMinutes(start);
    let endMinutes = timeToMinutes(end);
    if (endMinutes <= startMinutes) endMinutes += MINUTES_PER_DAY;
    return endMinutes - startMinutes;
  }

  function crossesMidnight(start, end) {
    return timeToMinutes(end) <= timeToMinutes(start);
  }

  function formatDuration(minutes) {
    const safeMinutes = Math.max(0, Math.round(minutes));
    const hours = Math.floor(safeMinutes / 60);
    const rest = safeMinutes % 60;
    if (!hours) return `${rest}分钟`;
    if (!rest) return `${hours}小时`;
    return `${hours}小时${rest}分`;
  }

  function formatCompactHours(minutes) {
    const hours = minutes / 60;
    return Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
  }

  function formatRange(start, end) {
    return `${start} – ${crossesMidnight(start, end) ? "次日 " : ""}${end}`;
  }

  function formatBreakSummary(shift) {
    if (!shift.breaks?.length) return "无中休";
    return shift.breaks
      .map((item) => `${item.start}–${item.end}`)
      .join(" / ");
  }

  function getShiftById(id) {
    return state.shifts.find((shift) => shift.id === id) || null;
  }

  function getShiftIdsForDate(dateValue) {
    const ids = state.plans[dateValue];
    return Array.isArray(ids) ? ids.filter((id) => getShiftById(id)) : [];
  }

  function getShiftsForDate(dateValue) {
    return getShiftIdsForDate(dateValue)
      .map((id) => getShiftById(id))
      .filter(Boolean)
      .sort((a, b) => {
        const startDifference = timeToMinutes(a.start) - timeToMinutes(b.start);
        return startDifference || a.name.localeCompare(b.name, "zh-CN");
      });
  }

  function shiftBreakMinutes(shift) {
    if (!shift?.breaks?.length) return 0;
    const totalBreak = shift.breaks.reduce(
      (total, item) => total + durationMinutes(item.start, item.end),
      0
    );
    return Math.min(totalBreak, durationMinutes(shift.start, shift.end));
  }

  function shiftNetMinutes(shift) {
    if (!shift) return 0;
    return Math.max(0, durationMinutes(shift.start, shift.end) - shiftBreakMinutes(shift));
  }

  function getMonthStats(monthKey) {
    let workDays = 0;
    let restDays = 0;
    let workMinutes = 0;
    const totalDays = daysInMonth(monthKey);

    for (let day = 1; day <= totalDays; day += 1) {
      const dateValue = `${monthKey}-${String(day).padStart(2, "0")}`;
      const shifts = getShiftsForDate(dateValue);
      if (shifts.length) {
        workDays += 1;
        workMinutes += shifts.reduce((total, shift) => total + shiftNetMinutes(shift), 0);
      } else {
        restDays += 1;
      }
    }

    return { workDays, restDays, workMinutes };
  }

  function currentGreeting() {
    const hour = new Date().getHours();
    if (hour < 6) return "夜深了";
    if (hour < 11) return "早上好";
    if (hour < 14) return "中午好";
    if (hour < 18) return "下午好";
    return "晚上好";
  }

  function getTodayStatus(shifts) {
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    for (const shift of shifts) {
      const start = timeToMinutes(shift.start);
      let end = timeToMinutes(shift.end);
      if (end <= start) end += MINUTES_PER_DAY;

      if (currentMinutes >= start && currentMinutes < end) {
        const activeBreak = shift.breaks.find((item) => {
          const breakStart = timeToMinutes(item.start);
          let breakEnd = timeToMinutes(item.end);
          if (breakEnd <= breakStart) breakEnd += MINUTES_PER_DAY;
          return currentMinutes >= breakStart && currentMinutes < breakEnd;
        });
        if (activeBreak) return `${shift.name} · 正在中休`;
        return `${shift.name} · 还有 ${formatDuration(end - currentMinutes)} 下班`;
      }
    }

    const nextShift = shifts
      .filter((shift) => timeToMinutes(shift.start) > currentMinutes)
      .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))[0];
    if (nextShift) {
      return `下一班 ${nextShift.name} · 还有 ${formatDuration(
        timeToMinutes(nextShift.start) - currentMinutes
      )}`;
    }

    return "今天的班次已结束";
  }

  function getShiftsNetMinutes(shifts) {
    return shifts.reduce((total, shift) => total + shiftNetMinutes(shift), 0);
  }

  function getShiftTitle(shifts) {
    if (shifts.length === 1) return shifts[0].name;
    if (shifts.length === 2) return `${shifts[0].name} + ${shifts[1].name}`;
    return `${shifts[0].name} + ${shifts[1].name} +${shifts.length - 2}`;
  }

  function renderApp() {
    const view = state.ui.view;
    const stats = getMonthStats(state.ui.calendarMonth);
    const shifts = getShiftsForDate(state.ui.selectedDate);
    const isToday = state.ui.selectedDate === todayISO();
    const totalNetMinutes = getShiftsNetMinutes(shifts);
    const title = shifts.length
      ? `${isToday ? "今天，" : ""}${escapeHTML(getShiftTitle(shifts))}`
      : isToday
        ? "今天，留给自己"
        : "这天，留给自己";
    const dateMeta = dateLabel(state.ui.selectedDate);
    let secondaryMeta;

    if (shifts.length === 1) {
      secondaryMeta = `${formatRange(shifts[0].start, shifts[0].end)} · 净在岗 ${formatDuration(totalNetMinutes)}`;
    } else if (shifts.length) {
      secondaryMeta = `${shifts.length} 个班次 · 合计净在岗 ${formatDuration(totalNetMinutes)}`;
    } else {
      secondaryMeta = state.dailyRest.enabled
        ? `日常休息 ${formatRange(state.dailyRest.start, state.dailyRest.end)}`
        : "这一天没有安排班次";
    }

    const status = shifts.length && isToday ? getTodayStatus(shifts) : shifts.length ? "按计划上班" : "自由安排";
    const orbitValue = shifts.length ? formatCompactHours(totalNetMinutes) : "休";
    const orbitUnit = shifts.length ? "小时在岗" : "无班次";
    const orbitColor = shifts[0]?.color || "#c9cfca";

    appContent.innerHTML = `
      <div class="dashboard">
        <section class="hero-card" aria-label="所选日期的班次概览" style="--orbit-color: ${orbitColor}">
          <div class="hero-content">
            <p class="eyebrow">${isToday ? "Today" : "Schedule"} · 我的时间安排</p>
            <h1>${title}</h1>
            <div class="hero-meta">
              <span>${dateMeta}</span>
              <span>${secondaryMeta}</span>
            </div>
            <div class="hero-actions">
              <button type="button" data-action="open-day" data-date="${state.ui.selectedDate}">调整这一天</button>
              <button type="button" data-action="open-settings">管理班次库</button>
            </div>
          </div>
          <div class="hero-orbit" aria-label="${orbitValue} ${orbitUnit}">
            <span class="orbit-dot"></span>
            <div class="orbit-core">
              <div>
                <strong>${orbitValue}</strong>
                <small>${orbitUnit}</small>
              </div>
            </div>
          </div>
        </section>

        <div class="view-switcher" role="tablist" aria-label="时间展示方式">
          <button
            type="button"
            role="tab"
            aria-selected="${view === "calendar"}"
            class="${view === "calendar" ? "is-active" : ""}"
            data-action="set-view"
            data-view="calendar"
          >月历平面</button>
          <button
            type="button"
            role="tab"
            aria-selected="${view === "timeline"}"
            class="${view === "timeline" ? "is-active" : ""}"
            data-action="set-view"
            data-view="timeline"
          >线性时间</button>
        </div>

        <section class="summary-grid" aria-label="本月概览">
          <article class="summary-card">
            <small>本月出勤</small>
            <strong>${stats.workDays}<em>天</em></strong>
            <span>按当前排班计算</span>
          </article>
          <article class="summary-card">
            <small>本月净在岗</small>
            <strong>${formatCompactHours(stats.workMinutes)}<em>小时</em></strong>
            <span>已扣除中休</span>
          </article>
          <article class="summary-card">
            <small>本月休息</small>
            <strong>${stats.restDays}<em>天</em></strong>
            <span>${status}</span>
          </article>
        </section>

        ${view === "calendar" ? renderCalendarView() : renderTimelineView()}
      </div>
    `;

    if (view === "timeline" && timelineScrollPending) {
      timelineScrollPending = false;
      window.requestAnimationFrame(scrollTimelineToRelevantTime);
    }
  }

  function renderCalendarView() {
    const monthKey = state.ui.calendarMonth;
    const [year, month] = monthKey.split("-").map(Number);
    const firstOfMonth = new Date(year, month - 1, 1, 12);
    const offset = (firstOfMonth.getDay() + 6) % 7;
    const gridStart = addDays(toISO(firstOfMonth), -offset);
    const cells = [];

    for (let index = 0; index < 42; index += 1) {
      const dateValue = addDays(gridStart, index);
      const shifts = getShiftsForDate(dateValue);
      const date = parseISO(dateValue);
      const outside = !isSameMonth(dateValue, monthKey);
      const isToday = dateValue === todayISO();
      const isSelected = dateValue === state.ui.selectedDate;
      const visibleShifts = shifts.slice(0, 3);
      const shiftTags = visibleShifts.length
        ? visibleShifts
            .map(
              (shift) => `
                <span class="day-shift-tag" style="--shift-color: ${shift.color}">
                  ${escapeHTML(shift.name)}
                </span>
              `
            )
            .join("") +
          (shifts.length > 3 ? `<span class="day-shift-more">+${shifts.length - 3}</span>` : "")
        : '<span class="day-shift is-off">休息</span>';
      const classes = [
        "day-cell",
        outside ? "is-outside" : "",
        isToday ? "is-today" : "",
        isSelected ? "is-selected" : ""
      ]
        .filter(Boolean)
        .join(" ");

      cells.push(`
        <button
          type="button"
          class="${classes}"
          data-action="select-date"
          data-date="${dateValue}"
          aria-label="${dateLabel(dateValue)}，${shifts.length ? shifts.map((shift) => shift.name).join("、") : "休息"}"
        >
          <span class="day-number">${date.getDate()}</span>
          <span class="day-shift-group">${shiftTags}</span>
        </button>
      `);
    }

    const selectedShifts = getShiftsForDate(state.ui.selectedDate);

    return `
      <section class="content-grid">
        <article class="panel calendar-panel">
          <div class="panel-head">
            <div>
              <h2>${monthLabel(monthKey)}</h2>
              <p>轻点任意日期，可单独调整当天班次</p>
            </div>
            <div class="month-actions">
              <button class="round-arrow" type="button" data-action="change-month" data-delta="-1" aria-label="上个月">‹</button>
              <button class="round-arrow" type="button" data-action="change-month" data-delta="1" aria-label="下个月">›</button>
            </div>
          </div>

          <div class="calendar-weekdays" aria-hidden="true">
            ${WEEK_START_MONDAY.map((day) => `<span>${day}</span>`).join("")}
          </div>
          <div class="calendar-grid" role="grid" aria-label="${monthLabel(monthKey)}班表">
            ${cells.join("")}
          </div>
          <div class="calendar-legend">
            <span class="legend-item"><i style="--legend-color: #ed6a4a"></i>早班</span>
            <span class="legend-item"><i style="--legend-color: #6574cd"></i>晚班</span>
            <span class="legend-item"><i style="--legend-color: #196f74"></i>通宵班</span>
            <span>点按日期可组合多个班次</span>
          </div>
        </article>

        <aside class="panel day-summary" aria-label="所选日期详情">
          <div class="panel-head">
            <div>
              <p class="eyebrow">Selected day</p>
              <h3>${dateLabel(state.ui.selectedDate, false)}</h3>
              <p class="selected-date">${WEEKDAY[parseISO(state.ui.selectedDate).getDay()]} · 手动排班</p>
            </div>
          </div>
          ${renderScheduleStack(selectedShifts)}
          <button class="text-button" type="button" data-action="open-day" data-date="${state.ui.selectedDate}">
            调整这一天的安排
          </button>
        </aside>
      </section>
    `;
  }

  function renderScheduleStack(shifts) {
    const rows = [];

    shifts.forEach((shift) => {
      rows.push(`
        <div class="schedule-row" style="--row-color: ${shift.color}">
          <span class="schedule-accent"></span>
          <div>
            <strong>${escapeHTML(shift.name)}</strong>
            <small>工作 · ${formatDuration(shiftNetMinutes(shift))}净在岗</small>
          </div>
          <span class="schedule-time">${formatRange(shift.start, shift.end)}</span>
        </div>
      `);

      shift.breaks.forEach((breakItem, index) => {
        rows.push(`
          <div class="schedule-row" style="--row-color: #c47a24">
            <span class="schedule-accent"></span>
            <div>
              <strong>中休 ${shift.breaks.length > 1 ? index + 1 : ""}</strong>
              <small>${formatDuration(durationMinutes(breakItem.start, breakItem.end))}</small>
            </div>
            <span class="schedule-time">${formatRange(breakItem.start, breakItem.end)}</span>
          </div>
        `);
      });
    });

    if (!shifts.length) {
      rows.push(`
        <div class="empty-day">
          <span>休</span>
          <small>没有安排班次</small>
        </div>
      `);
    }

    if (state.dailyRest.enabled) {
      rows.push(`
        <div class="schedule-row" style="--row-color: #c9cfca">
          <span class="schedule-accent"></span>
          <div>
            <strong>日常休息</strong>
            <small>每天重复 · ${formatDuration(durationMinutes(state.dailyRest.start, state.dailyRest.end))}</small>
          </div>
          <span class="schedule-time">${formatRange(state.dailyRest.start, state.dailyRest.end)}</span>
        </div>
      `);
    }

    return `<div class="schedule-stack">${rows.join("")}</div>`;
  }

  function renderTimelineView() {
    const selectedDate = state.ui.selectedDate;
    const selectedShifts = getShiftsForDate(selectedDate);
    const weekStart = startOfWeek(selectedDate);
    const dateChips = [];

    for (let index = 0; index < 7; index += 1) {
      const dateValue = addDays(weekStart, index);
      const date = parseISO(dateValue);
      const shifts = getShiftsForDate(dateValue);
      const isSelected = dateValue === selectedDate;
      dateChips.push(`
        <button
          type="button"
          class="date-chip ${isSelected ? "is-selected" : ""} ${dateValue === todayISO() ? "is-today" : ""}"
          style="--chip-color: ${shifts[0]?.color || "#9da39d"}"
          data-action="select-date-view"
          data-date="${dateValue}"
          aria-label="${dateLabel(dateValue)}，${shifts.length ? shifts.map((shift) => shift.name).join("、") : "休息"}"
        >
          <small>${WEEKDAY_SHORT[date.getDay()]}</small>
          <strong>${date.getDate()}</strong>
          <i></i>
        </button>
      `);
    }

    const netMinutes = getShiftsNetMinutes(selectedShifts);
    const breakMinutes = selectedShifts.reduce(
      (total, shift) => total + shiftBreakMinutes(shift),
      0
    );
    const restMinutes = state.dailyRest.enabled
      ? durationMinutes(state.dailyRest.start, state.dailyRest.end)
      : 0;

    return `
      <section class="panel timeline-panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">Linear day</p>
            <h2>${dateLabel(selectedDate)}</h2>
            <p>${selectedShifts.length ? selectedShifts.map((shift) => escapeHTML(shift.name)).join(" · ") : "休息日 · 时间由你安排"}</p>
          </div>
          <div class="date-actions">
            <button class="round-arrow small" type="button" data-action="change-day" data-delta="-1" aria-label="前一天">‹</button>
            <button class="round-arrow small" type="button" data-action="change-day" data-delta="1" aria-label="后一天">›</button>
          </div>
        </div>

        <div class="date-strip" aria-label="本周日期">
          ${dateChips.join("")}
        </div>

        <div class="allocation-card">
          <div class="allocation-head">
            <strong>一天的时间分配</strong>
            <span>${selectedShifts.length ? `净在岗 ${formatDuration(netMinutes)} · 中休 ${formatDuration(breakMinutes)}` : `日常休息 ${formatDuration(restMinutes)}`}</span>
          </div>
          ${renderAllocationBar(selectedDate)}
        </div>

        <div class="timeline-scroller" id="timeline-scroller">
          <div class="timeline-track">
            ${renderHourTicks()}
            ${renderTimelineBlocks(selectedDate)}
            ${selectedDate === todayISO() ? renderNowLine() : ""}
          </div>
        </div>

        <div class="timeline-note">
          时间轴按 24 小时等比例展开。班次跨过午夜时会在 24:00 截断并标为次日；中休已从在岗工时中扣除。
        </div>
      </section>
    `;
  }

  function renderAllocationBar(dateValue) {
    const blocks = getDayBlocks(dateValue);
    const segments = blocks
      .map((block) => {
        const left = (block.start / MINUTES_PER_DAY) * 100;
        const width = ((block.end - block.start) / MINUTES_PER_DAY) * 100;
        const color =
          block.type === "rest"
            ? "rgba(32, 38, 35, 0.18)"
            : block.type === "break"
              ? "#c47a24"
              : block.color;
        return `
          <span
            class="allocation-segment ${block.type === "break" ? "is-break" : ""}"
            style="left: ${left}%; width: ${width}%; --segment-color: ${color}"
          ></span>
        `;
      })
      .join("");
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const nowPin =
      dateValue === todayISO()
        ? `<span class="now-pin" style="left: ${(nowMinutes / MINUTES_PER_DAY) * 100}%"></span>`
        : "";

    return `
      <div class="allocation-bar" role="img" aria-label="24小时工作、中休与日常休息分配">
        ${segments}
        ${nowPin}
      </div>
      <div class="allocation-axis" aria-hidden="true">
        <span>00</span><span>06</span><span>12</span><span>18</span><span>24</span>
      </div>
    `;
  }

  function renderHourTicks() {
    return Array.from({ length: 25 }, (_, hour) => {
      const top = (hour / 24) * 100;
      const major = hour % 3 === 0 ? "major" : "";
      return `
        <div class="timeline-hour ${major}" style="top: ${top}%">
          <span>${String(hour).padStart(2, "0")}:00</span>
        </div>
      `;
    }).join("");
  }

  function renderTimelineBlocks(dateValue) {
    return prepareTimelineLanes(getDayBlocks(dateValue))
      .map((block) => {
        const top = (block.start / MINUTES_PER_DAY) * 100;
        const height = ((block.end - block.start) / MINUTES_PER_DAY) * 100;
        const label = escapeHTML(block.label);
        const timeLabel = block.startLabel || block.timeLabel;
        const isBreak = block.type === "break";
        const isRest = block.type === "rest";
        const laneWidth = 100 / (block.laneCount || 1);
        const laneLeft = (block.lane || 0) * laneWidth;
        const horizontalStyle = isRest
          ? "left:0;right:0"
          : isBreak
            ? `left:${laneLeft + Math.min(1.5, laneWidth * 0.08)}%;width:${laneWidth - Math.min(3, laneWidth * 0.16)}%`
            : `left:${laneLeft}%;width:${laneWidth}%`;
        const inlineStyle = `top:${top}%;height:${height}%;${horizontalStyle};--block-color:${isBreak ? "#c47a24" : isRest ? "rgba(32, 38, 35, 0.075)" : block.color};--block-ink:${isRest ? "var(--ink-soft)" : "#fff"}`;
        return `
          <div
            class="time-block ${isRest ? "is-rest" : ""} ${isBreak ? "is-break" : ""}"
            style="${inlineStyle}"
            title="${label} ${timeLabel}"
          >
            <strong>${label}</strong>
            <small>${timeLabel}</small>
          </div>
        `;
      })
      .join("");
  }

  function prepareTimelineLanes(blocks) {
    const laneEnds = [];
    const shiftLanes = new Map();
    const workBlocks = blocks
      .filter((block) => block.type === "work")
      .sort((a, b) => a.start - b.start || a.end - b.end);

    workBlocks.forEach((block) => {
      let lane = laneEnds.findIndex((end) => end <= block.start);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(block.end);
      } else {
        laneEnds[lane] = block.end;
      }
      block.lane = lane;
      shiftLanes.set(block.shiftId, lane);
    });

    const laneCount = Math.max(1, laneEnds.length);
    blocks.forEach((block) => {
      block.laneCount = block.type === "rest" ? 1 : laneCount;
      if (block.type === "break") {
        block.lane = shiftLanes.get(block.shiftId) || 0;
      }
    });
    return blocks;
  }

  function getDayBlocks(dateValue) {
    const blocks = [];
    const shifts = getShiftsForDate(dateValue);
    const previousDate = addDays(dateValue, -1);
    const previousShifts = getShiftsForDate(previousDate);

    if (state.dailyRest.enabled && state.dailyRest.start !== state.dailyRest.end) {
      const restStart = timeToMinutes(state.dailyRest.start);
      const restEnd = timeToMinutes(state.dailyRest.end);

      if (restEnd < restStart) {
        if (restEnd > 0) {
          blocks.push({
            type: "rest",
            start: 0,
            end: restEnd,
            label: "日常休息",
            timeLabel: `00:00 – ${state.dailyRest.end}`,
            color: "#c9cfca"
          });
        }
        blocks.push({
          type: "rest",
          start: restStart,
          end: MINUTES_PER_DAY,
          label: "日常休息",
          timeLabel: `${state.dailyRest.start} – 24:00`,
          color: "#c9cfca"
        });
      } else {
        blocks.push({
          type: "rest",
          start: restStart,
          end: restEnd,
          label: "日常休息",
          timeLabel: `${state.dailyRest.start} – ${state.dailyRest.end}`,
          color: "#c9cfca"
        });
      }
    }

    previousShifts
      .filter((shift) => crossesMidnight(shift.start, shift.end))
      .forEach((previousShift) => {
        const tailEnd = timeToMinutes(previousShift.end);
        if (tailEnd > 0) {
          blocks.push({
            type: "work",
            start: 0,
            end: tailEnd,
            label: `${previousShift.name} · 续`,
            timeLabel: `00:00 – ${previousShift.end}`,
            color: previousShift.color,
            shiftId: `${previousShift.id}-continued`
          });
        }

        previousShift.breaks
          .filter((item) => timeToMinutes(item.start) < timeToMinutes(previousShift.start))
          .forEach((item) => {
            const breakStart = timeToMinutes(item.start);
            let breakEnd = timeToMinutes(item.end);
            if (breakEnd <= breakStart) breakEnd += MINUTES_PER_DAY;
            blocks.push({
              type: "break",
              start: breakStart,
              end: Math.min(breakEnd, tailEnd, MINUTES_PER_DAY),
              label: `${previousShift.name} · 中休`,
              timeLabel: `${item.start} – ${item.end}`,
              color: "#c47a24",
              shiftId: `${previousShift.id}-continued`
            });
          });
      });

    shifts.forEach((shift) => {
      const start = timeToMinutes(shift.start);
      const crosses = crossesMidnight(shift.start, shift.end);
      const end = crosses
        ? MINUTES_PER_DAY
        : timeToMinutes(shift.end);
      blocks.push({
        type: "work",
        start,
        end,
        label: shift.name,
        timeLabel: `${shift.start} – ${crosses ? "次日 " : ""}${shift.end}`,
        color: shift.color,
        shiftId: shift.id
      });

      shift.breaks.forEach((item, index) => {
        const breakStart = timeToMinutes(item.start);
        const breakEndRaw = timeToMinutes(item.end);
        const breakEnd = breakEndRaw <= breakStart ? breakEndRaw + MINUTES_PER_DAY : breakEndRaw;
        const belongsToNextDay = crosses && breakStart < start;
        if (!belongsToNextDay && breakStart < MINUTES_PER_DAY) {
          blocks.push({
            type: "break",
            start: breakStart,
            end: Math.min(breakEnd, MINUTES_PER_DAY),
            label: `${shift.name} · 中休${shift.breaks.length > 1 ? index + 1 : ""}`,
            timeLabel: `${item.start} – ${item.end}`,
            color: "#c47a24",
            shiftId: shift.id
          });
        }
      });
    });

    return blocks.sort((a, b) => a.start - b.start || blockOrder(a) - blockOrder(b));
  }

  function blockOrder(block) {
    if (block.type === "rest") return 0;
    if (block.type === "work") return 1;
    return 2;
  }

  function renderNowLine() {
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const top = (minutes / MINUTES_PER_DAY) * 100;
    const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    return `
      <div class="timeline-now" style="top: ${top}%">
        <span>现在 ${time}</span>
      </div>
    `;
  }

  function scrollTimelineToRelevantTime() {
    const scroller = document.getElementById("timeline-scroller");
    if (!scroller) return;

    const selectedDate = state.ui.selectedDate;
    const shifts = getShiftsForDate(selectedDate);
    let focusMinutes = shifts.length
      ? Math.min(...shifts.map((shift) => timeToMinutes(shift.start)))
      : 8 * 60;

    if (selectedDate === todayISO()) {
      const now = new Date();
      focusMinutes = now.getHours() * 60 + now.getMinutes();
    }

    const top = (focusMinutes / MINUTES_PER_DAY) * TIMELINE_HEIGHT;
    scroller.scrollTop = Math.max(0, top - 180);
  }

  function openDayDialog(dateValue) {
    state.ui.selectedDate = dateValue;
    state.ui.calendarMonth = dateValue.slice(0, 7);
    saveState();
    renderApp();

    dialogShiftIds = [...getShiftIdsForDate(dateValue)];
    renderDayDialog();

    if (!dayDialog.open) dayDialog.showModal();
  }

  function renderDayDialog() {
    const dateValue = state.ui.selectedDate;
    const selectedShifts = dialogShiftIds.map((id) => getShiftById(id)).filter(Boolean);
    const selectedNames = selectedShifts.map((shift) => shift.name).join(" + ");
    const presetMarkup = state.presets
      .map(
        (preset) => `
          <span class="preset-chip">
            <button type="button" data-action="apply-day-preset" data-preset="${preset.id}">
              ${escapeHTML(preset.name)}
            </button>
            <button type="button" class="preset-delete" data-action="delete-preset" data-preset="${preset.id}" aria-label="删除组合 ${escapeHTML(preset.name)}">×</button>
          </span>
        `
      )
      .join("");

    const categoryMarkup = SHIFT_CATEGORIES.map((category) => {
      const categoryShifts = state.shifts.filter((shift) => shift.category === category.id);
      return `
        <section class="day-shift-category" style="--category-color: ${category.color}">
          <div class="day-shift-category-head">
            <strong>${category.label}</strong>
            <span>${categoryShifts.length} 种</span>
          </div>
          <div class="day-shift-buttons">
            ${
              categoryShifts.length
                ? categoryShifts
                    .map((shift) => {
                      const selected = dialogShiftIds.includes(shift.id);
                      return `
                        <button
                          type="button"
                          class="shift-option compact ${selected ? "is-selected" : ""}"
                          style="--option-color: ${shift.color}"
                          data-action="toggle-day-shift"
                          data-shift="${shift.id}"
                          aria-pressed="${selected}"
                        >
                          <span class="shift-option-dot"></span>
                          <span>
                            <strong>${escapeHTML(shift.name)}</strong>
                            <small>${formatRange(shift.start, shift.end)} · ${formatBreakSummary(shift)}</small>
                          </span>
                          <span class="option-check">✓</span>
                        </button>
                      `;
                    })
                    .join("")
                : '<p class="category-empty">这一栏还没有班次，可在设置中添加。</p>'
            }
          </div>
        </section>
      `;
    }).join("");

    dayDialogContent.innerHTML = `
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="sheet-header">
        <div>
          <p class="eyebrow">Single day</p>
          <h2 id="day-dialog-title">${dateLabel(dateValue, false)}</h2>
          <p class="sheet-subtitle">${WEEKDAY[parseISO(dateValue).getDay()]} · 可以同时选择多个班次，也可直接套用常用组合。</p>
        </div>
        <button class="icon-button" type="button" data-action="close-dialog" data-dialog="day-dialog" aria-label="关闭">
          <span class="close-icon" aria-hidden="true"></span>
        </button>
      </div>

      <div class="selected-day-summary ${selectedShifts.length ? "" : "is-rest"}">
        <span>${selectedShifts.length ? `已选 ${selectedShifts.length} 个班次` : "休息日"}</span>
        <strong>${selectedShifts.length ? escapeHTML(selectedNames) : "没有工作班次"}</strong>
        ${selectedShifts.length ? `<small>合计净在岗 ${formatDuration(getShiftsNetMinutes(selectedShifts))}</small>` : "<small>可直接保存，或继续选择班次</small>"}
      </div>

      <div class="day-preset-area">
        <div class="settings-section-head">
          <div>
            <h3>常用组合</h3>
            <p>点一下即可套用多个班次</p>
          </div>
          <button class="add-button" type="button" data-action="clear-day">清空 / 休息</button>
        </div>
        <div class="preset-list">${presetMarkup || '<span class="category-empty">还没有保存的组合</span>'}</div>
        <div class="preset-create">
          <input id="preset-name" type="text" maxlength="12" placeholder="给当前选择命名" ${selectedShifts.length ? "" : "disabled"} />
          <button type="button" data-action="save-day-preset" ${selectedShifts.length ? "" : "disabled"}>保存组合</button>
        </div>
      </div>

      <div class="day-shift-matrix">${categoryMarkup}</div>

      <div class="sheet-actions">
        <button class="secondary-button" type="button" data-action="close-dialog" data-dialog="day-dialog">取消</button>
        <button class="primary-button grow" type="button" data-action="save-day">保存排班</button>
      </div>
    `;
  }

  function saveDayPlan() {
    const dateValue = state.ui.selectedDate;
    const ids = [...new Set(dialogShiftIds)].filter((id) => getShiftById(id));

    if (ids.length) {
      state.plans[dateValue] = ids;
    } else {
      delete state.plans[dateValue];
    }

    saveState();
    dayDialog.close();
    renderApp();
    showToast(
      ids.length
        ? `已为 ${dateLabel(dateValue, false)} 安排 ${ids.length} 个班次`
        : "已调整为休息日"
    );
  }

  function applyDayPreset(presetId) {
    const preset = state.presets.find((item) => item.id === presetId);
    if (!preset) return;
    dialogShiftIds = preset.shiftIds.filter((id) => getShiftById(id));
    renderDayDialog();
  }

  function deletePreset(presetId) {
    state.presets = state.presets.filter((preset) => preset.id !== presetId);
    saveState();
    if (settingsDialog.open) {
      renderSettings();
    } else {
      renderDayDialog();
    }
    showToast("常用组合已删除");
  }

  function saveDayPreset() {
    const input = document.getElementById("preset-name");
    const name = input?.value.trim();
    if (!name || !dialogShiftIds.length) {
      showToast("请先选择班次并填写组合名称");
      return;
    }

    state.presets.push({
      id: createId("preset"),
      name: name.slice(0, 12),
      shiftIds: [...new Set(dialogShiftIds)]
    });
    saveState();
    renderDayDialog();
    showToast("常用组合已保存");
  }

  function openSettings() {
    renderSettings();
    if (!settingsDialog.open) settingsDialog.showModal();
  }

  function renderSettings() {
    const libraryMarkup = SHIFT_CATEGORIES.filter((category) => category.id !== "overnight").map((category) => {
      const shifts = state.shifts.filter((shift) => shift.category === category.id);
      return `
        <section class="library-column" style="--category-color: ${category.color}">
          <div class="library-column-head">
            <div>
              <strong>${category.label}</strong>
              <small>${category.helper}</small>
            </div>
            <button type="button" data-action="add-shift" data-category="${category.id}">＋</button>
          </div>
          <div class="library-items">
            ${
              shifts.length
                ? shifts
                    .map(
                      (shift) => `
                        <button class="library-item" type="button" data-action="edit-shift" data-shift="${shift.id}" style="--shift-color: ${shift.color}">
                          <span class="library-item-dot"></span>
                          <span>
                            <strong>${escapeHTML(shift.name)}</strong>
                            <small>${formatRange(shift.start, shift.end)}</small>
                            <small>${formatBreakSummary(shift)}</small>
                          </span>
                          <em>编辑</em>
                        </button>
                      `
                    )
                    .join("")
                : '<p class="library-empty">还没有班次</p>'
            }
          </div>
        </section>
      `;
    }).join("");

    const presetMarkup = state.presets
      .map(
        (preset) => `
          <span class="preset-chip">
            <button type="button" data-action="apply-settings-preset" data-preset="${preset.id}">
              ${escapeHTML(preset.name)}
            </button>
            <button type="button" class="preset-delete" data-action="delete-preset" data-preset="${preset.id}" aria-label="删除组合 ${escapeHTML(preset.name)}">×</button>
          </span>
        `
      )
      .join("");

    settingsContent.innerHTML = `
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="sheet-header">
        <div>
          <p class="eyebrow">Preferences</p>
          <h2 id="settings-title">我的安排</h2>
          <p class="sheet-subtitle">工作日和休息日手动排布。先准备班次库与常用组合，再在月历中逐日安排。</p>
        </div>
        <button class="icon-button" type="button" data-action="close-dialog" data-dialog="settings-dialog" aria-label="关闭">
          <span class="close-icon" aria-hidden="true"></span>
        </button>
      </div>

      <section class="settings-section">
        <div class="settings-section-head">
          <div>
            <h3>班次库</h3>
            <p>早班、晚班、通宵班分栏管理；每个班次可设置多段中休</p>
          </div>
        </div>
        <div class="shift-library-board">
          ${libraryMarkup}
          <section class="library-column library-column-stack" style="--category-color: #196f74">
            <div class="library-column-head">
              <div>
                <strong>通宵班</strong>
                <small>跨越午夜的班次</small>
              </div>
              <button type="button" data-action="add-shift" data-category="overnight">＋</button>
            </div>
            <div class="library-items">
              ${
                state.shifts
                  .filter((shift) => shift.category === "overnight")
                  .map(
                    (shift) => `
                      <button class="library-item" type="button" data-action="edit-shift" data-shift="${shift.id}" style="--shift-color: ${shift.color}">
                        <span class="library-item-dot"></span>
                        <span>
                          <strong>${escapeHTML(shift.name)}</strong>
                          <small>${formatRange(shift.start, shift.end)}</small>
                          <small>${formatBreakSummary(shift)}</small>
                        </span>
                        <em>编辑</em>
                      </button>
                    `
                  )
                  .join("") || '<p class="library-empty">还没有通宵班</p>'
              }
            </div>
            <div class="rest-library-block">
              <span class="rest-symbol">休</span>
              <div>
                <strong>休息</strong>
                <small>不需要预设，逐日排班时可直接选择休息，也可同时安排多个班次。</small>
              </div>
            </div>
          </section>
        </div>
      </section>

      <section class="settings-section">
        <div class="settings-section-head">
          <div>
            <h3>常用组合</h3>
            <p>点击组合可应用到当前选中日期；也可在单日排班中保存新的班次组合</p>
          </div>
        </div>
        <div class="preset-list settings-presets">${presetMarkup || '<span class="category-empty">还没有常用组合</span>'}</div>
      </section>

      <form class="settings-section" id="daily-rest-form">
        <div class="settings-section-head">
          <div>
            <h3>日常休息</h3>
            <p>每天重复展示在时间轴上，支持跨午夜</p>
          </div>
        </div>
        <label class="check-row">
          <input id="daily-rest-enabled" type="checkbox" ${state.dailyRest.enabled ? "checked" : ""} />
          <span>
            <strong>显示日常休息时段</strong>
            <small>例如睡眠、固定放空或家庭时间</small>
          </span>
        </label>
        <div class="field-row">
          <label class="field">
            <span>开始</span>
            <input id="daily-rest-start" type="time" value="${state.dailyRest.start}" required />
          </label>
          <label class="field">
            <span>结束</span>
            <input id="daily-rest-end" type="time" value="${state.dailyRest.end}" required />
          </label>
        </div>
        <p class="form-error" id="daily-rest-error" role="alert"></p>
        <div class="sheet-actions">
          <button class="primary-button grow" type="submit">保存日常休息</button>
        </div>
      </form>

      <section class="settings-section">
        <div class="storage-note">
          当前版本将数据保存在这台设备的浏览器中。清除浏览器数据会同时清除排班，后续可扩展账号同步与备份。
        </div>
        <button class="reset-data-button" type="button" data-action="reset-data">恢复示例班表</button>
      </section>
    `;
  }

  function openShiftDialog(shiftId = "", category = "early") {
    const shift = getShiftById(shiftId);
    const activeCategory = shift?.category || category || "early";
    const categoryMeta = SHIFT_CATEGORIES.find((item) => item.id === activeCategory) || SHIFT_CATEGORIES[0];
    const selectedColor = shift?.color || categoryMeta.color;
    const defaultTimes =
      activeCategory === "late"
        ? { start: "14:00", end: "22:00", breakStart: "18:00", breakEnd: "19:00" }
        : activeCategory === "overnight"
          ? { start: "22:00", end: "06:00", breakStart: "01:30", breakEnd: "02:30" }
          : { start: "08:00", end: "16:00", breakStart: "12:00", breakEnd: "13:00" };

    document.getElementById("shift-dialog-title").textContent = shift ? "编辑班次" : "添加班次";
    document.getElementById("shift-id").value = shift?.id || "";
    document.getElementById("shift-name").value = shift?.name || "";
    document.getElementById("shift-start").value = shift?.start || defaultTimes.start;
    document.getElementById("shift-end").value = shift?.end || defaultTimes.end;
    setShiftCategory(activeCategory);
    renderBreakRows(
      shift?.breaks?.length
        ? shift.breaks
        : [{ start: defaultTimes.breakStart, end: defaultTimes.breakEnd }]
    );
    document.getElementById("shift-color").value = selectedColor;
    shiftFormError.textContent = "";
    deleteShiftButton.hidden = !shift;
    updateColorPicker(selectedColor);

    if (!shiftDialog.open) shiftDialog.showModal();
    window.requestAnimationFrame(() => document.getElementById("shift-name").focus());
  }

  function updateColorPicker(color) {
    document.getElementById("shift-color").value = color;
    document.querySelectorAll(".color-swatch").forEach((swatch) => {
      swatch.classList.toggle("is-selected", swatch.dataset.color === color);
      swatch.setAttribute("aria-pressed", swatch.dataset.color === color);
    });
  }

  function setShiftCategory(category) {
    const nextCategory = SHIFT_CATEGORIES.some((item) => item.id === category)
      ? category
      : "early";
    shiftCategoryInput.value = nextCategory;
    document.querySelectorAll("#shift-category-picker [data-category]").forEach((button) => {
      const active = button.dataset.category === nextCategory;
      button.classList.toggle("is-selected", active);
      button.setAttribute("aria-pressed", active);
    });
  }

  function renderBreakRows(breaks) {
    breakList.innerHTML = breaks
      .map(
        (item, index) => `
          <div class="break-row" data-break-row>
            <span class="break-index">${String(index + 1).padStart(2, "0")}</span>
            <label>
              <span>开始</span>
              <input type="time" value="${item.start}" data-break-start required />
            </label>
            <label>
              <span>结束</span>
              <input type="time" value="${item.end}" data-break-end required />
            </label>
            <button type="button" class="break-remove" data-action="remove-break" aria-label="删除第 ${index + 1} 段中休">×</button>
          </div>
        `
      )
      .join("");
    syncBreakEmptyState();
  }

  function addBreakRow() {
    breakList.querySelector(".break-empty-hint")?.remove();
    const lastRow = breakList.querySelector("[data-break-row]:last-child");
    const lastEnd = lastRow?.querySelector("[data-break-end]")?.value || "14:00";
    const [hour, minute] = lastEnd.split(":").map(Number);
    const endDate = new Date(2000, 0, 1, hour, minute + 30);
    const end = `${String(endDate.getHours()).padStart(2, "0")}:${String(endDate.getMinutes()).padStart(2, "0")}`;
    const row = document.createElement("div");
    row.className = "break-row";
    row.dataset.breakRow = "";
    row.innerHTML = `
      <span class="break-index">${String(breakList.querySelectorAll("[data-break-row]").length + 1).padStart(2, "0")}</span>
      <label><span>开始</span><input type="time" value="${lastEnd}" data-break-start required /></label>
      <label><span>结束</span><input type="time" value="${end}" data-break-end required /></label>
      <button type="button" class="break-remove" data-action="remove-break" aria-label="删除这段中休">×</button>
    `;
    breakList.append(row);
    renumberBreakRows();
  }

  function removeBreakRow(button) {
    button.closest("[data-break-row]")?.remove();
    renumberBreakRows();
    syncBreakEmptyState();
  }

  function syncBreakEmptyState() {
    if (breakList.querySelector("[data-break-row]")) {
      breakList.querySelector(".break-empty-hint")?.remove();
      return;
    }
    if (!breakList.querySelector(".break-empty-hint")) {
      const hint = document.createElement("p");
      hint.className = "break-empty-hint";
      hint.textContent = "当前没有中休，点击“添加中休”可增加一段。";
      breakList.append(hint);
    }
  }

  function renumberBreakRows() {
    [...breakList.querySelectorAll(".break-index")].forEach((item, index) => {
      item.textContent = String(index + 1).padStart(2, "0");
    });
  }

  function getBreaksFromForm() {
    return [...breakList.querySelectorAll("[data-break-row]")].map((row) => ({
      start: row.querySelector("[data-break-start]").value,
      end: row.querySelector("[data-break-end]").value
    }));
  }

  function createId(prefix = "shift") {
    if (globalThis.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
    return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function saveShiftFromForm() {
    shiftFormError.textContent = "";
    const id = document.getElementById("shift-id").value;
    const name = document.getElementById("shift-name").value.trim();
    const start = document.getElementById("shift-start").value;
    const end = document.getElementById("shift-end").value;
    const category = shiftCategoryInput.value;
    const breaks = getBreaksFromForm();
    const color = sanitizeColor(document.getElementById("shift-color").value);

    if (!name) {
      shiftFormError.textContent = "请填写班次名称。";
      return;
    }
    if (!start || !end || start === end) {
      shiftFormError.textContent = "上下班时间不能相同。";
      return;
    }
    if (breaks.some((item) => !item.start || !item.end || item.start === item.end)) {
      shiftFormError.textContent = "请检查每段中休的开始和结束时间，二者不能相同。";
      return;
    }

    const nextShift = {
      id: id || createId(),
      name,
      color,
      category,
      start,
      end,
      breaks
    };

    if (id) {
      state.shifts = state.shifts.map((shift) => (shift.id === id ? nextShift : shift));
    } else {
      state.shifts.push(nextShift);
    }

    saveState();
    shiftDialog.close();
    renderSettings();
    renderApp();
    showToast(id ? "班次已更新" : "班次已添加");
  }

  function deleteCurrentShift() {
    const id = document.getElementById("shift-id").value;
    const shift = getShiftById(id);
    if (!shift) return;

    const confirmed = window.confirm(`删除“${shift.name}”？它会从相关日期和常用组合中移除。`);
    if (!confirmed) return;

    state.shifts = state.shifts.filter((item) => item.id !== id);
    Object.keys(state.plans).forEach((dateValue) => {
      state.plans[dateValue] = state.plans[dateValue].filter((shiftId) => shiftId !== id);
      if (!state.plans[dateValue].length) delete state.plans[dateValue];
    });
    state.presets = state.presets.map((preset) => ({
      ...preset,
      shiftIds: preset.shiftIds.filter((shiftId) => shiftId !== id)
    })).filter((preset) => preset.shiftIds.length);

    saveState();
    shiftDialog.close();
    renderSettings();
    renderApp();
    showToast("班次已删除");
  }

  function saveDailyRest(form) {
    const enabled = form.querySelector("#daily-rest-enabled").checked;
    const start = form.querySelector("#daily-rest-start").value;
    const end = form.querySelector("#daily-rest-end").value;
    const error = form.querySelector("#daily-rest-error");

    if (!start || !end || start === end) {
      error.textContent = "休息开始与结束时间不能相同。";
      return;
    }

    state.dailyRest = { enabled, start, end };
    saveState();
    renderApp();
    showToast("日常休息时间已保存");
  }

  function setView(view) {
    if (view !== "calendar" && view !== "timeline") return;
    state.ui.view = view;
    timelineScrollPending = view === "timeline";
    saveState();
    renderApp();
  }

  function changeMonth(delta) {
    const [year, month] = state.ui.calendarMonth.split("-").map(Number);
    const target = new Date(year, month - 1 + delta, 1, 12);
    state.ui.calendarMonth = toISO(target).slice(0, 7);
    const today = todayISO();
    state.ui.selectedDate =
      today.slice(0, 7) === state.ui.calendarMonth
        ? today
        : `${state.ui.calendarMonth}-01`;
    saveState();
    renderApp();
  }

  function changeDay(delta) {
    state.ui.selectedDate = addDays(state.ui.selectedDate, delta);
    state.ui.calendarMonth = state.ui.selectedDate.slice(0, 7);
    timelineScrollPending = state.ui.view === "timeline";
    saveState();
    renderApp();
  }

  function goToday() {
    state.ui.selectedDate = todayISO();
    state.ui.calendarMonth = state.ui.selectedDate.slice(0, 7);
    timelineScrollPending = state.ui.view === "timeline";
    saveState();
    renderApp();
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    toastElement.textContent = message;
    toastElement.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      toastElement.classList.remove("is-visible");
    }, 2100);
  }

  function resetDemoData() {
    const confirmed = window.confirm("恢复示例班表？当前设置的班次与日期调整会被清除。");
    if (!confirmed) return;

    state = createDefaultState();
    saveState();
    settingsDialog.close();
    timelineScrollPending = false;
    renderApp();
    showToast("已恢复示例班表");
  }

  document.addEventListener("click", (event) => {
    const actionTarget = event.target.closest("[data-action]");
    if (!actionTarget) return;

    const action = actionTarget.dataset.action;

    if (action !== "close-dialog") event.preventDefault();

    switch (action) {
      case "go-today":
        goToday();
        break;
      case "set-view":
        setView(actionTarget.dataset.view);
        break;
      case "change-month":
        changeMonth(Number(actionTarget.dataset.delta));
        break;
      case "change-day":
        changeDay(Number(actionTarget.dataset.delta));
        break;
      case "select-date":
      case "open-day":
        openDayDialog(actionTarget.dataset.date);
        break;
      case "select-date-view":
        state.ui.selectedDate = actionTarget.dataset.date;
        state.ui.calendarMonth = actionTarget.dataset.date.slice(0, 7);
        timelineScrollPending = true;
        saveState();
        renderApp();
        break;
      case "open-settings":
        openSettings();
        break;
      case "choose-day-shift":
        dialogShiftIds = [actionTarget.dataset.shift];
        renderDayDialog();
        break;
      case "toggle-day-shift": {
        const shiftId = actionTarget.dataset.shift;
        dialogShiftIds = dialogShiftIds.includes(shiftId)
          ? dialogShiftIds.filter((id) => id !== shiftId)
          : [...dialogShiftIds, shiftId];
        renderDayDialog();
        break;
      }
      case "clear-day":
        dialogShiftIds = [];
        renderDayDialog();
        break;
      case "apply-day-preset":
        applyDayPreset(actionTarget.dataset.preset);
        break;
      case "apply-settings-preset": {
        const preset = state.presets.find((item) => item.id === actionTarget.dataset.preset);
        if (!preset) break;
        dialogShiftIds = [...preset.shiftIds];
        settingsDialog.close();
        renderDayDialog();
        if (!dayDialog.open) dayDialog.showModal();
        break;
      }
      case "delete-preset":
        deletePreset(actionTarget.dataset.preset);
        break;
      case "save-day-preset":
        saveDayPreset();
        break;
      case "save-day":
        saveDayPlan();
        break;
      case "add-shift":
        openShiftDialog("", actionTarget.dataset.category || "early");
        break;
      case "edit-shift":
        openShiftDialog(actionTarget.dataset.shift);
        break;
      case "remove-break":
        removeBreakRow(actionTarget);
        break;
      case "reset-data":
        resetDemoData();
        break;
      case "close-dialog": {
        const dialog = document.getElementById(actionTarget.dataset.dialog);
        if (dialog?.open) dialog.close();
        break;
      }
      default:
        break;
    }
  });

  document.addEventListener("submit", (event) => {
    if (event.target.id !== "daily-rest-form") return;
    event.preventDefault();
    saveDailyRest(event.target);
  });

  document.getElementById("color-picker").addEventListener("click", (event) => {
    const swatch = event.target.closest("[data-color]");
    if (!swatch) return;
    updateColorPicker(swatch.dataset.color);
  });

  document.getElementById("shift-category-picker").addEventListener("click", (event) => {
    const categoryButton = event.target.closest("[data-category]");
    if (!categoryButton) return;
    setShiftCategory(categoryButton.dataset.category);
    if (!document.getElementById("shift-id").value) {
      const categoryMeta = SHIFT_CATEGORIES.find((item) => item.id === categoryButton.dataset.category);
      if (categoryMeta) updateColorPicker(categoryMeta.color);
    }
  });

  document.getElementById("add-break-button").addEventListener("click", addBreakRow);
  deleteShiftButton.addEventListener("click", deleteCurrentShift);
  shiftForm.addEventListener("submit", (event) => {
    event.preventDefault();
    saveShiftFromForm();
  });

  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const openDialogs = [...document.querySelectorAll("dialog[open]")];
      openDialogs.at(-1)?.close();
    }
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch(() => {});
    });
  }

  renderApp();
})();
