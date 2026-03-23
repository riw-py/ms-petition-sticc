const API_URL = 'https://script.google.com/macros/s/AKfycbyanyjCjoQlE3KxNiSDvc3lgm3MUGsSA985r36XJlCBZLZkwVzmPVJ7EN_PxEjRekXu9w/exec';
let TOKEN = localStorage.getItem('token') || null;

// ===== DEVELOPMENT MODE =====
// ⚠️ IMPORTANT: DEV_MODE = true เมื่อทำการทดสอบ | false เมื่อ deploy จริง
const DEV_MODE = false; // 🔴 PRODUCTION MODE - เปลี่ยนเป็น true หากต้องการ dev
// ============================

// ===== SERVER CONFIG =====
var SERVER = {
    base: 'http://exam.sticc.ac.th',
    login: 'http://exam.sticc.ac.th/index.php?p=login_ok',
    logout: 'http://exam.sticc.ac.th/index.php?p=logout',
};
// =========================

// ===== GOOGLE SHEETS CONFIG =====
// 🔐 วาง URL และ API Token ที่ได้จากการ Deploy ใหม่
var WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbzkb2WEQk-wmQ7RERpjHwp3EL9OgcnWCIq7FEzIxsceNXlwMoTKM8SiJkhrN1LIevdcRw/exec';
// 🔑 API_TOKEN: คัดลอกมาจาก Script Properties ที่ตั้งใน Apps Script
// เปลี่ยนค่านี้ให้ตรงกับ SECRET_TOKEN ที่ตั้งใน Apps Script → Project Settings → Script Properties
var API_TOKEN = 'sticc2569-Kx2pQ8';
var SHEETS = {
    // GET requests ต้องมี ?token= เสมอ
    ms: WEB_APP_URL + '?sheet=ms&token=' + API_TOKEN,
    appeals: WEB_APP_URL + '?sheet=appeals&token=' + API_TOKEN,
    // POST endpoint (ใช้ URL เดียว ส่ง action ใน body)
    post: WEB_APP_URL,
};
// ================================

// ===== DATA =====
// เก็บเฉพาะ Admin ไว้ก่อน ข้อมูลจริงจะโหลดจาก Google Sheets
var USERS = [
    { id: 'a1', sid: 'ADMIN', nid: '0000000000000', name: 'ผู้ดูแลระบบ', role: 'admin' },
];
var MS = [];
var APPEALS = [];
var SCHEDULE = { on: false, periods: [] };
var ME = null, TT = null, TR = [], TRI = 0, UF = { sid: '', nid: '', name: '', role: 'student', level: '', grp: '', dept: '' }, UE = null, SE = null, EF = 'all';

// ===== SECURITY CONFIG =====
var SEC = {
    maxFail: 5,          // จำนวนครั้งที่ login ผิดได้
    lockMins: 10,        // ล็อคกี่นาที
    sessionMins: 30,     // session หมดอายุกี่นาที
    // Pages ที่แต่ละ role เข้าได้
    allowed: {
        student: ['dash', 'myms', 'myap'],
        teacher: ['dash', 'tms'],
        exam: ['dash', 'inbox', 'aap'],
        admin: ['dash', 'users', 'sched', 'ams', 'aap']
    }
};
var _failKey = 'ms_login_fail';
var _sessionTimer = null;

function getLoginFail() {
    try { return JSON.parse(localStorage.getItem(_failKey)) || { count: 0, until: 0 }; } catch (e) { return { count: 0, until: 0 }; }
}
function setLoginFail(obj) { try { localStorage.setItem(_failKey, JSON.stringify(obj)); } catch (e) { } }
function clearLoginFail() { localStorage.removeItem(_failKey); }

function isLocked() {
    var f = getLoginFail();
    if (f.count >= SEC.maxFail && Date.now() < f.until) {
        var left = Math.ceil((f.until - Date.now()) / 60000);
        return 'ถูกล็อค กรุณารอ ' + left + ' นาที';
    }
    if (f.count >= SEC.maxFail && Date.now() >= f.until) clearLoginFail();
    return false;
}

function recordFail() {
    var f = getLoginFail();
    f.count = (f.count || 0) + 1;
    if (f.count >= SEC.maxFail) {
        f.until = Date.now() + SEC.lockMins * 60000;
        // 🚨 ส่ง Log และแจ้งเตือน Email
        var logEntry = {
            action: 'security_alert',
            type: 'lockout',
            sid_tried: (document.getElementById('f-sid') || {}).value || '?',
            ua: navigator.userAgent.slice(0, 100),
            ts: new Date().toISOString(),
            ip: 'client'
        };
        fetch(SHEETS.logs, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            mode: 'no-cors',
            body: JSON.stringify({ action: 'add_log', data: logEntry, sendAlert: true })
        }).catch(function () { });
    }
    setLoginFail(f);
}

function resetSessionTimer() {
    clearTimeout(_sessionTimer);
    _sessionTimer = setTimeout(function () {
        if (ME) { toast('หมดเวลา Session — กรุณา Login ใหม่', 'err'); setTimeout(doLogout, 2000); }
    }, SEC.sessionMins * 60000);
}
// ===========================


function initDevData() {
    if (!DEV_MODE) return;

    // users ตัวอย่าง
    var devUser = {
        id: 's1',
        sid: '6601050001',
        nid: '1234567890123',
        name: 'นายทดสอบ ระบบ',
        role: 'student',
        level: 'ปวช.2',
        grp: 'ชย.1',
        dept: 'แผนกวิชาช่างยนต์'
    };
    if (!USERS.find(function (u) { return u.sid === devUser.sid; })) USERS.push(devUser);

    // ตัวอย่าง MS สำหรับนักเรียน
    MS = [
        { id: 'm1', sid: '6601050001', sname: 'นายทดสอบ ระบบ', level: 'ปวช.2', grp: 'ชก.1', dept: 'แผนกวิชาช่างยนต์', code: 'MS101', cname: 'คณิตศาสตร์', credit: '2', term: '1', year: '66', teacher: 'ครูคนดี', date: today() },
        { id: 'm2', sid: '6601050001', sname: 'นายทดสอบ ระบบ', level: 'ปวช.2', grp: 'ชก.1', dept: 'แผนกวิชาช่างยนต์', code: 'MS102', cname: 'ฟิสิกส์', credit: '3', term: '1', year: '66', teacher: 'ครูคนดี', date: today() }
    ];

    // ตัวอย่างคำร้อง
    APPEALS = [
        { id: 'a1', sid: '6601050001', sname: 'นายทดสอบ ระบบ', msIds: ['m1'], courses: [{ id: 'm1', code: 'MS101', cname: 'คณิตศาสตร์', credit: '2', teacher: 'ครูคนดี' }], rtype: 'activity', reason: 'ขาดเรียนกิจกรรมโรงเรียน', status: 'pending', date: today() }
    ];
}

// ===== APP VERSION =====
var APP_VERSION = '1.0.0';
// =======================

// ===== EFFECTS HELPERS =====
// 1. Ripple — ใส่ ripple effect ทุก .btn
function initRipple() {
    document.querySelectorAll('.btn').forEach(function (btn) {
        if (btn.dataset.ripple) return;
        btn.dataset.ripple = '1';
        btn.style.position = 'relative';
        btn.addEventListener('click', function (e) {
            var r = document.createElement('span');
            r.className = 'ripple';
            var rect = btn.getBoundingClientRect();
            var size = Math.max(rect.width, rect.height);
            r.style.cssText = 'width:' + size + 'px;height:' + size + 'px;left:' + (e.clientX - rect.left - size / 2) + 'px;top:' + (e.clientY - rect.top - size / 2) + 'px;';
            btn.appendChild(r);
            setTimeout(function () { r.remove(); }, 600);
        });
    });
}
// 2. Counter animation
function animateCounter(el, target) {
    var start = 0, duration = 700, startTime = null;
    target = parseInt(target, 10);
    if (isNaN(target)) { el.textContent = target; return; }
    function step(ts) {
        if (!startTime) startTime = ts;
        var progress = Math.min((ts - startTime) / duration, 1);
        var ease = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.floor(ease * target);
        if (progress < 1) requestAnimationFrame(step);
        else el.textContent = target;
    }
    requestAnimationFrame(step);
}
// 3. Shake element
function shakeEl(el) {
    el.classList.remove('shake');
    void el.offsetWidth; // reflow
    el.classList.add('shake');
    el.addEventListener('animationend', function () { el.classList.remove('shake'); }, { once: true });
}
// 4. Escape HTML
function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, function (m) {
        return {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        }[m];
    });
}
// 5. Download PDF (Print Preview - Thai fonts render perfectly)
async function downloadPDF(id) {
    if (id) printAppeal(id);

    // รอให้ HTML render เสร็จ
    await new Promise(resolve => setTimeout(resolve, 300));

    // เปิด print dialog (ผู้ใช้กด Ctrl+P หรือ Cmd+P แล้ว Save as PDF)
    toast('สแกน 👉 File > Print หรือ Ctrl+P แล้ว Save as PDF', 'info');
    window.print();
}
// =============================

// ===== DEPARTMENT CONFIG =====
var DEPT_CONFIG = [
    { name: 'แผนกวิชาช่างยนต์', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'] },
    { name: 'แผนกวิชาช่างกลโรงงาน', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'] },
    { name: 'แผนกวิชาช่างเชื่อม', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'] },
    { name: 'แผนกวิชาช่างไฟฟ้า', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'] },
    { name: 'แผนกวิชาช่างอิเล็กทรอนิกส์', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'] },
    { name: 'แผนกวิชาการบัญชี', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'] },
    { name: 'แผนกวิชาเทคโนโลยีธุรกิจดิจทัล', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'] },
    { name: 'แผนกวิชาการโรงแรม', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3'] },
    { name: 'แผนกวิชาโลจิสติกส์', levels: ['ปวส.1', 'ปวส.2'] },
    { name: 'แผนกวิชาเทคนิคพื้นฐาน', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3'], note: 'มีนักเรียนจากทุกแผนกช่าง' },
    { name: 'แผนกวิชาสามัญสัมพันธ์', levels: ['ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'] },
];
function deptLevels(deptName) {
    var d = DEPT_CONFIG.find(function (x) { return x.name === deptName; });
    return d ? d.levels : ['ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'];
}
// =============================

// ===== VISITOR COUNTER =====
var VISIT_KEY = 'sticc_visit_stats';
function getVisitStats() {
    try { return JSON.parse(localStorage.getItem(VISIT_KEY)) || { student: 0, teacher: 0, exam: 0, admin: 0 }; }
    catch (e) { return { student: 0, teacher: 0, exam: 0, admin: 0 }; }
}
function recordVisit(role) {
    var s = getVisitStats();
    s[role] = (s[role] || 0) + 1;
    try { localStorage.setItem(VISIT_KEY, JSON.stringify(s)); } catch (e) { }
}
// ===========================


// ===== GOOGLE SHEETS LOADER =====
function showPageLoader(msg) {
    var el = document.getElementById('pg-auth');
    var box = el ? el.querySelector('.auth-box') : null;
    if (box) {
        box.insertAdjacentHTML('afterbegin',
            '<div id="gs-loader" style="text-align:center;padding:16px 0 8px;">' +
            '<div style="font-size:28px;animation:spin 1s linear infinite;display:inline-block;">⏳</div>' +
            '<div style="margin-top:8px;font-size:14px;color:var(--muted);font-weight:600;">' + (msg || 'กำลังโหลดข้อมูล...') + '</div>' +
            '</div>'
        );
    }
}
function hidePageLoader() {
    var el = document.getElementById('gs-loader');
    if (el) el.remove();
}

function fetchSheet(url, callback) {
    if (!url) { callback(null); return; }
    // เติม ?t=เวลา เพื่อป้องกันไม่ให้เบราว์เซอร์จำค่าเก่า (Cache)
    var fetchUrl = url + (url.indexOf('?') > -1 ? '&' : '?') + '_t=' + new Date().getTime();
    var done = false;
    var timeout = setTimeout(function () {
        if (!done) { done = true; console.warn('⚠️ fetchSheet timeout:', url); callback(null); }
    }, 10000);
    fetch(fetchUrl)
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (data) { if (!done) { done = true; clearTimeout(timeout); callback(data); } })
        .catch(function (err) { if (!done) { done = true; clearTimeout(timeout); console.error('fetchSheet error:', err); callback(null); } });
}

function loadFromSheets(done) {
    // 🔐 Security: ไม่โหลด users sheet มาที่ client (nid จะไม่ถูกดาวน์โหลดมาที่ browser)
    // การ login ทำผ่าน POST ไปยัง server โดยตรง
    if (!SHEETS.ms && !SHEETS.appeals) { done(); return; }
    showPageLoader('กำลังโหลดข้อมูลจาก Google Sheets...');
    var loaded = 0;
    var total = (SHEETS.ms ? 1 : 0) + (SHEETS.appeals ? 1 : 0);
    if (total === 0) { hidePageLoader(); done(); return; }

    function check() { loaded++; if (loaded >= total) { hidePageLoader(); done(); } }

    if (SHEETS.ms) {
        fetchSheet(SHEETS.ms, function (data) {
            if (data && Array.isArray(data)) { MS = data; }
            else if (data && data.status === 'unauthorized') {
                console.error('❌ API_TOKEN ไม่ถูกต้อง กรุณาตรวจสอบ API_TOKEN ใน script.js');
            }
            check();
        });
    }
    if (SHEETS.appeals) {
        fetchSheet(SHEETS.appeals, function (data) {
            if (data && Array.isArray(data)) { APPEALS = data; }
            check();
        });
    }
}

// โหลดข้อมูลจาก Sheets หรือ Dev data เมื่อหน้าเว็บเปิด
if (DEV_MODE) {
    initDevData();
    console.log('🟡 DEV_MODE ACTIVE | ข้อมูลทดสอบเท่านั้น | ผู้ใช้: ' + USERS.length + ' คน');
} else {
    console.log('🟢 PRODUCTION MODE | กำลังโหลดข้อมูล ms/appeals จาก Google Sheets...');
    loadFromSheets(function () {
        console.log('✅ พร้อมใช้งาน | ms: ' + MS.length + ' | appeals: ' + APPEALS.length);
    });
}


// AUTH
var loginRole = 'student';
var tabLabels = {
    student: { sid: 'รหัสนักศึกษา', ph: 'เช่น 6601050001', hint: 'กรอกรหัสประจำตัวนักเรียน/นักศึกษา' },
    teacher: { sid: 'รหัสประจำตัวครู', ph: 'เช่น T001', hint: 'กรอกรหัสประจำตัวครู' },
};
document.querySelectorAll('.role-tab').forEach(function (btn) {
    btn.onclick = function () {
        loginRole = this.getAttribute('data-role');
        document.querySelectorAll('.role-tab').forEach(function (b) { b.classList.remove('on'); });
        this.classList.add('on');
        var cfg = tabLabels[loginRole] || tabLabels.student;
        document.getElementById('lbl-sid').textContent = cfg.sid;
        document.getElementById('f-sid').placeholder = cfg.ph;
        document.getElementById('hint-sid').textContent = cfg.hint;
        document.getElementById('f-sid').value = '';
        document.getElementById('f-nid').value = '';
        document.getElementById('auth-err').style.display = 'none';
    };
});
document.getElementById('show-btn').onclick = function () {
    var i = document.getElementById('f-nid');
    if (i.type === 'password') { i.type = 'text'; this.textContent = 'ซ่อน'; }
    else { i.type = 'password'; this.textContent = 'แสดง'; }
};
document.getElementById('login-btn').onclick = doLogin;
document.getElementById('f-nid').onkeydown = function (e) { if (e.key === 'Enter') doLogin(); };
document.getElementById('f-sid').onkeydown = function (e) { if (e.key === 'Enter') doLogin(); };
document.getElementById('logout-btn').onclick = doLogout;
document.getElementById('hbtn').onclick = function () {
    var sb = document.getElementById('sidebar');
    var ov = document.getElementById('sb-ov');
    sb.classList.toggle('open');
    ov.style.display = sb.classList.contains('open') ? 'block' : 'none';
};
document.getElementById('sb-ov').onclick = closeSB;


function printAppeal(id) {
    var a = APPEALS.find(function (x) { return x.id === id; });
    if (!a) return;
    var u = USERS.find(function (x) { return x.sid === a.sid; }) || { level: '', grp: '', dept: '' };

    // --- Parse date to Thai format ---
    var d = a.date ? new Date(a.date + 'T00:00:00') : new Date();
    var thMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    var dayNum = d.getDate();
    var monthStr = thMonths[d.getMonth()];
    var yearBE = d.getFullYear() + 543;

    // --- Course table rows ---
    var courses = a.courses || [];
    var totalCredits = courses.reduce(function (sum, c) { return sum + (parseFloat(c.credit) || 0); }, 0);
    var cs = '';
    courses.forEach(function (c) {
        cs += '<tr>'
            + '<td style="border:1px solid #000;padding:4px 6px;white-space:nowrap;text-align:left;">' + c.code + '</td>'
            + '<td style="border:1px solid #000;padding:4px 6px;white-space:nowrap;text-align:left;">' + c.cname + '</td>'
            + '<td style="border:1px solid #000;padding:4px 6px;white-space:nowrap;text-align:center;">' + (c.credit || '') + '</td>'
            + '<td style="border:1px solid #000;padding:4px 6px;white-space:nowrap;text-align:center;"></td>'
            + '<td style="border:1px solid #000;padding:4px 6px;white-space:nowrap;text-align:center;"></td>'
            + '</tr>';
    });

    // --- Receipt-style HTML ---
    var html = '<div style="font-family: \"Sarabun\", sans-serif; font-size: 12px; border: 2px solid #000; padding: 10px; max-width: 760px; margin: 0 auto;">';

    // Header
    html += '<div style="text-align: center; border-bottom: 1px solid #000; padding-bottom: 5px; margin-bottom: 10px;">';
    html += '<div style="font-size: 14px; font-weight: bold;">วิทยาลัยการอาชีพสตึก</div>';
    html += '<div style="font-size: 12px;">ใบคำร้องขอแก้ผลการเรียน ม.ส.</div>';
    html += '<div style="font-size: 10px;">วันที่: ' + dayNum + ' ' + monthStr + ' ' + yearBE + '</div>';
    html += '</div>';

    // Student info
    html += '<div style="margin-bottom: 10px;">';
    html += '<div>ชื่อ: ' + a.sname + '</div>';
    html += '<div>รหัสนักศึกษา: ' + a.sid + '</div>';
    html += '<div>ระดับ: ' + (u.level || '') + ' กลุ่ม: ' + (u.grp || '') + ' แผนก: ' + (u.dept || '') + '</div>';
    html += '</div>';

    // Course table
    html += '<table style="width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 12px; table-layout: fixed;">';
    html += '<colgroup>';
    html += '<col style="width: 14%;">';
    html += '<col style="width: 42%;">';
    html += '<col style="width: 12%;">';
    html += '<col style="width: 16%;">';
    html += '<col style="width: 16%;">';
    html += '</colgroup>';
    html += '<thead><tr>';
    html += '<th style="border:1px solid #000;padding:8px 6px;text-align:left;font-weight:500;line-height:1.5;">รหัสวิชา</th>';
    html += '<th style="border:1px solid #000;padding:8px 6px;text-align:left;font-weight:500;line-height:1.5;">ชื่อวิชา</th>';
    html += '<th style="border:1px solid #000;padding:8px 6px;text-align:center;font-weight:500;line-height:1.5;">หน่วยกิต</th>';
    html += '<th style="border:1px solid #000;padding:8px 6px;text-align:center;font-weight:500;line-height:1.5;">คะแนนเดิม</th>';
    html += '<th style="border:1px solid #000;padding:8px 6px;text-align:center;font-weight:500;line-height:1.5;">คะแนนใหม่</th>';
    html += '</tr></thead><tbody>' + cs + '</tbody>';
    html += '<tfoot><tr>';
    html += '<td colspan="2" style="border:1px solid #000;padding:6px;text-align:right;">รวมหน่วยกิต:</td>';
    html += '<td style="border:1px solid #000;padding:6px;text-align:center;">' + totalCredits + '</td>';
    html += '<td colspan="2" style="border:1px solid #000;padding:6px;"></td>';
    html += '</tr></tfoot>';
    html += '</table>';

    // Reason
    html += '<div style="margin-bottom: 10px;">';
    html += '<div>เหตุผลในการขอแก้:</div>';
    html += '<div style="border: 1px solid #000; min-height: 40px; padding: 5px;">' + (a.reason || '') + '</div>';
    html += '</div>';

    // Signatures
    html += '<div style="display: flex; justify-content: space-between;">';
    html += '<div style="text-align: center;">';
    html += '<div>ลายเซ็นนักศึกษา</div>';
    html += '<div style="border-bottom: 1px solid #000; width: 150px; margin: 20px auto;"></div>';
    html += '<div>(' + a.sname + ')</div>';
    html += '</div>';
    html += '<div style="text-align: center;">';

    html += '<div>ลายเซ็นครูที่ปรึกษา</div>';
    html += '<div style="border-bottom: 1px solid #000; width: 150px; margin: 20px auto;"></div>';
    html += '<div>(...............................................)</div>';
    html += '</div>';
    html += '</div>';

    html += '<div style="text-align: center; margin-top: 10px; border-top: 1px solid #000; padding-top: 5px;">';

    html += '<div>(...............................................)</div>';
    html += '<div>นางพนิดา บุญจงนุคราะห์กูล</div>';
    html += '<div>งานวัดผลและประเมินผล</div>';
    html += '</div>';

    html += '</div>';

    var pa = document.getElementById('print-area');
    if (pa) { pa.innerHTML = html; window.print(); }
}

function loginAs(id) {
    ME = USERS.find(function (u) { return u.id === id; });
    if (ME) startApp();
}
async function doLogin() {
    const sid = document.getElementById('f-sid').value.trim();
    const password = document.getElementById('f-nid').value.trim();
    const err = document.getElementById('auth-err');
    const btn = document.getElementById('login-btn');

    err.style.display = 'none';

    // 🔐 ตรวจสอบ lockout (client-side)
    var lockMsg = isLocked();
    if (lockMsg) { err.textContent = lockMsg; err.style.display = 'block'; return; }

    if (!sid || !password) {
        err.textContent = 'กรุณากรอกข้อมูลให้ครบ';
        err.style.display = 'block';
        return;
    }

    if (DEV_MODE) {
        // dev-mode: ใช้ข้อมูล mock
        var user = USERS.find(function (u) { return u.sid === sid; });
        if (!user) { err.textContent = 'ไม่พบผู้ใช้ในโหมดพัฒนา'; err.style.display = 'block'; return; }
        if (user.nid && user.nid !== password) { err.textContent = 'รหัสไม่ถูกต้อง'; err.style.display = 'block'; return; }
        TOKEN = 'dev-token-' + Date.now();
        localStorage.setItem('token', TOKEN);
        ME = user;
        toast('Dev login สำเร็จ (ไม่เรียก API จริง)', 'ok');
        startApp();
        return;
    }

    // 🔐 Production: ส่ง credentials ไป verify บน Server (nid ไม่เคยอยู่ใน browser)
    btn.textContent = 'กำลังตรวจสอบ...';
    btn.disabled = true;

    try {
        var resp = await fetch(WEB_APP_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({
                action: 'login',
                sid: sid,
                password: password.replace(/\D/g, ''),
                ua: navigator.userAgent.slice(0, 100)
            })
        });
        var data = await resp.json();

        if (data.status === 'ok' && data.user) {
            // Server ส่ง token กลับมา → ใช้เป็น API_TOKEN ต่อไป
            API_TOKEN = data.token || API_TOKEN;
            // อัปเดต SHEETS URLs ด้วย token ใหม่
            SHEETS.ms = WEB_APP_URL + '?sheet=ms&token=' + API_TOKEN;
            SHEETS.appeals = WEB_APP_URL + '?sheet=appeals&token=' + API_TOKEN;

            TOKEN = 'sess-' + Date.now() + '-' + Math.random().toString(36).slice(2);
            localStorage.setItem('token', TOKEN);
            ME = data.user;
            clearLoginFail();
            toast('เข้าสู่ระบบสำเร็จ', 'ok');
            startApp();
        } else if (data.status === 'rate_limited') {
            err.textContent = 'มีการพยายาม login มากเกินไป กรุณารอสักครู่';
            err.style.display = 'block';
            recordFail();
        } else {
            recordFail();
            var f = getLoginFail();
            var remaining = SEC.maxFail - f.count;
            err.textContent = 'รหัสไม่ถูกต้อง' + (remaining > 0 ? ' (เหลือ ' + remaining + ' ครั้ง)' : ' — ถูกล็อค ' + SEC.lockMins + ' นาที');
            err.style.display = 'block';
            shakeEl(document.querySelector('.auth-box'));
        }
    } catch (e) {
        err.textContent = 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่';
        err.style.display = 'block';
        console.error('Login error:', e);
    } finally {
        btn.textContent = 'เข้าสู่ระบบ';
        btn.disabled = false;
    }
}

function doLogout() {
    localStorage.removeItem('token');
    TOKEN = null;
    location.reload();
}

function checkAuth() {
    const token = localStorage.getItem('token');
    const user = ME;

    // ตรวจสอบ token และ user object
    if (!token || !user || !user.id || !user.sid) {
        console.warn('⚠️ Session invalid - logging out');
        doLogout();
        return false;
    }

    // ตรวจสอบ token format (ป้องกัน tampering)
    // Google tokens มี lowercase, digits, hyphens, underscores
    if (!token.startsWith('dev-token-') && !token.match(/^[A-Za-z0-9\-_\.]{20,}/)) {
        console.warn('⚠️ Suspicious token format');
        doLogout();
        return false;
    }

    return true;
}

function closeSB() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sb-ov').style.display = 'none';
}

var NAVS = {
    student: [{ k: 'dash', i: '📊', l: 'ภาพรวม' }, { k: 'myms', i: '📋', l: 'รายวิชา ม.ส ของฉัน' }, { k: 'myap', i: '📨', l: 'คำร้องของฉัน' }],
    teacher: [{ k: 'dash', i: '📊', l: 'ภาพรวม' }, { k: 'tms', i: '📋', l: 'บันทึก ม.ส' }],
    exam: [{ k: 'dash', i: '📊', l: 'ภาพรวม' }, { k: 'inbox', i: '📥', l: 'กล่องคำร้อง' }, { k: 'aap', i: '📨', l: 'คำร้องทั้งหมด' }],
    admin: [{ k: 'dash', i: '📊', l: 'ภาพรวม' }, { k: 'users', i: '👥', l: 'จัดการผู้ใช้' }, { k: 'sched', i: '🕐', l: 'ตั้งเวลาเปิด/ปิด' }, { k: 'ams', i: '📋', l: 'ม.ส ทั้งหมด' }, { k: 'aap', i: '📨', l: 'คำร้องทั้งหมด' }],
};
var RC = { student: '#15803d', teacher: '#1d4ed8', exam: '#b8860b', admin: '#7c3aed' };
var RN = { student: 'นักศึกษา', teacher: 'ครูผู้สอน', exam: 'งานวัดผล', admin: 'Admin' };

function startApp() {
    if (!checkAuth()) return;

    document.getElementById('pg-auth').style.display = 'none';
    document.getElementById('pg-app').style.display = 'block';
    setTimeout(initRipple, 100);
    document.getElementById('sb-uname').textContent = ME.name;
    document.getElementById('top-uname').textContent = ME.name.split(' ')[0];
    var rb = document.getElementById('sb-urole');
    rb.textContent = RN[ME.role]; rb.style.background = RC[ME.role];

    // 🔐 เริ่ม session timer + reset ทุก user interaction
    resetSessionTimer();
    ['click', 'keydown', 'mousemove', 'touchstart'].forEach(function (ev) {
        document.addEventListener(ev, resetSessionTimer, { passive: true });
    });

    buildNav(); go('dash');
}
function pCount() { return APPEALS.filter(function (a) { return a.status === 'pending'; }).length; }
function buildNav() {
    var ns = NAVS[ME.role] || [];
    var h = '<div class="nav-sec">เมนูหลัก</div>';
    ns.forEach(function (n) {
        var b = n.k === 'inbox' ? pCount() : 0;
        h += '<div class="nav-item" id="nv-' + n.k + '" data-k="' + n.k + '">' + n.i + ' ' + n.l + (b > 0 ? '<span class="nav-badge">' + b + '</span>' : '') + '</div>';
    });
    document.getElementById('sb-nav').innerHTML = h;
    document.querySelectorAll('.nav-item').forEach(function (el) {
        el.onclick = function () { go(this.getAttribute('data-k')); };
    });
}
function go(k) {
    // 🔐 Role Guard — ตรวจสอบสิทธิ์ก่อนแสดงหน้า
    var allowed = SEC.allowed[ME ? ME.role : ''] || [];
    if (allowed.length && allowed.indexOf(k) < 0 && k !== 'dash') {
        toast('ไม่มีสิทธิ์เข้าถึงหน้านี้', 'err'); return;
    }

    closeSB();
    document.querySelectorAll('.nav-item').forEach(function (e) { e.classList.remove('on'); });
    var ne = document.getElementById('nv-' + k); if (ne) ne.classList.add('on');
    var n = (NAVS[ME.role] || []).find(function (x) { return x.k === k; });
    document.getElementById('page-title').textContent = n ? n.l : 'ภาพรวม';
    var el = document.getElementById('content');
    el.style.opacity = '0';
    el.innerHTML = '';
    setTimeout(function () {
        if (k === 'dash') el.innerHTML = pgDash();
        else if (k === 'myms') el.innerHTML = pgMyMs();
        else if (k === 'myap') el.innerHTML = pgMyAp();
        else if (k === 'tms') el.innerHTML = pgTms();
        else if (k === 'inbox') el.innerHTML = pgInbox();
        else if (k === 'users') el.innerHTML = pgUsers();
        else if (k === 'sched') el.innerHTML = pgSched();
        else if (k === 'ams') el.innerHTML = pgAms();
        else if (k === 'aap') el.innerHTML = pgAap();
        el.classList.add('page-enter');
        el.style.opacity = '';
        el.addEventListener('animationend', function () { el.classList.remove('page-enter'); }, { once: true });
        // run after content rendered
        setTimeout(function () {
            initRipple();
            // Counter animation on stat numbers
            el.querySelectorAll('.stat-n').forEach(function (sn) {
                animateCounter(sn, sn.textContent);
            });
        }, 30);
    }, 80);
}
function toast(msg, type) {
    var e = document.getElementById('toast');
    e.textContent = msg;
    e.style.background = { ok: 'var(--green)', err: 'var(--red)', info: 'var(--blue)' }[type] || 'var(--navy)';
    e.classList.add('show'); clearTimeout(TT);
    TT = setTimeout(function () { e.classList.remove('show'); }, 3200);
}
function closeM(id) { var e = document.getElementById(id); if (e) e.remove(); }
function uid() { return 'x' + Date.now() + Math.floor(Math.random() * 9999); }
function today() { return new Date().toISOString().slice(0, 10); }
function srow(items) {
    var h = '<div class="stats" style="grid-template-columns:repeat(' + items.length + ',1fr);">';
    items.forEach(function (s) { h += '<div class="stat ' + s.c + '"><div class="stat-n">' + s.v + '</div><div class="stat-l">' + s.l + '</div></div>'; });
    return h + '</div>';
}
function sb(s) { var m = { pending: '<span class="bdg bdg-wait">รอพิจารณา</span>', approved: '<span class="bdg bdg-ok">อนุมัติแล้ว</span>', rejected: '<span class="bdg bdg-no">ไม่อนุมัติ</span>' }; return m[s] || m.pending; }
function rb(r) { var m = { student: '<span class="bdg bdg-std">นักศึกษา</span>', teacher: '<span class="bdg bdg-tch">ครูผู้สอน</span>', exam: '<span class="bdg bdg-exam">งานวัดผล</span>', admin: '<span class="bdg bdg-adm">Admin</span>' }; return m[r] || r; }
function sysOpen() {
    if (!SCHEDULE.on) return { ok: true };
    var now = new Date(), td = today();
    var tm = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
    var acts = SCHEDULE.periods.filter(function (p) { return p.active; });
    if (!acts.length) return { ok: false, msg: 'ยังไม่มีช่วงเวลาเปิดรับคำร้อง' };
    for (var i = 0; i < acts.length; i++) { var p = acts[i]; if (td >= p.ds && td <= p.de && tm >= p.ts && tm <= p.te) return { ok: true, p: p }; }
    var nxt = acts.find(function (p) { return p.ds >= td; });
    return nxt ? { ok: false, msg: 'ระบบจะเปิดรับคำร้องวันที่ ' + nxt.ds + ' เวลา ' + nxt.ts + ' น.' } : { ok: false, msg: 'หมดช่วงเวลารับคำร้องแล้ว กรุณาติดต่องานวัดผล' };
}

// DASHBOARD
function pgDash() {
    var mms = ME.role === 'student' ? MS.filter(function (m) { return m.sid === ME.sid; }) : MS;
    var map = ME.role === 'student' ? APPEALS.filter(function (a) { return a.sid === ME.sid; }) : APPEALS;
    if (ME.role === 'student') return srow([{ c: 'c3', v: mms.length, l: 'รายวิชา ม.ส ของฉัน' }, { c: 'c2', v: map.length, l: 'คำร้องที่ยื่น' }, { c: 'c4', v: map.filter(function (a) { return a.status === 'approved'; }).length, l: 'อนุมัติแล้ว' }]) + '<div class="alert alert-info">💡 ไปที่ "รายวิชา ม.ส ของฉัน" เพื่อดูรายการและยื่นคำร้อง</div>';
    return srow([{ c: 'c1', v: MS.length, l: 'ม.ส ทั้งหมด' }, { c: 'c2', v: APPEALS.length, l: 'คำร้องทั้งหมด' }, { c: 'c3', v: pCount(), l: 'รอดำเนินการ' }, { c: 'c4', v: APPEALS.filter(function (a) { return a.status === 'approved'; }).length, l: 'อนุมัติแล้ว' }]);
}

// STUDENT MY MS
function pgMyMs() {
    var mms = MS.filter(function (m) { return m.sid === ME.sid; });
    var apIds = APPEALS.reduce(function (a, x) { return a.concat(x.msIds || []); }, []);
    var chk = sysOpen(); var sbar = '';
    if (SCHEDULE.on) { sbar = chk.ok ? '<div class="alert alert-ok">🟢 ระบบเปิดรับคำร้องอยู่' + (chk.p ? ' — ถึงวันที่ ' + chk.p.de + ' เวลา ' + chk.p.te + ' น.' : '') + '</div>' : '<div class="alert alert-warn">🔴 ' + chk.msg + '</div>'; }
    var h = srow([{ c: 'c3', v: mms.length, l: 'รายวิชา ม.ส ของฉัน' }, { c: 'c2', v: APPEALS.filter(function (a) { return a.sid === ME.sid; }).length, l: 'คำร้องที่ยื่น' }, { c: 'c4', v: APPEALS.filter(function (a) { return a.sid === ME.sid && a.status === 'approved'; }).length, l: 'อนุมัติแล้ว' }]) + sbar;
    h += '<div class="card"><div class="card-head"><div class="card-title">📋 รายวิชา ม.ส ของฉัน</div><button class="btn btn-navy" id="ap-btn" style="opacity:.4" disabled>📨 ยื่นคำร้อง (0 วิชา)</button></div>';
    if (!mms.length) { h += '<div class="empty">✅ ไม่มีผล ม.ส !</div>'; }
    else {
        h += '<div class="tscroll"><table><thead><tr><th style="width:36px;"></th><th>รหัสวิชา</th><th>ชื่อวิชา</th><th>หน่วยกิต</th><th>ภาค/ปี</th><th>ครูผู้สอน</th><th>สถานะ</th></tr></thead><tbody>';
        mms.forEach(function (m) {
            var ha = apIds.indexOf(m.id) >= 0;
            h += '<tr><td><input type="checkbox" id="ck-' + m.id + '" ' + (ha ? 'disabled' : '') + ' style="width:15px;height:15px;accent-color:var(--navy);"></td>'
                + '<td>' + m.code + '</td><td style="font-weight:500;">' + m.cname + '</td>'
                + '<td style="text-align:center;">' + m.credit + '</td><td>ภาค ' + (m.term || '') + '/' + (m.year || '') + '</td>'
                + '<td style="font-size:12px;">' + m.teacher + '</td>'
                + '<td>' + (ha ? '<span class="bdg bdg-wait">ยื่นแล้ว</span>' : '<span class="bdg bdg-ms">ม.ส</span>') + '</td></tr>';
        });
        h += '</tbody></table></div><div style="padding:9px 17px;background:var(--cream);border-top:1px solid var(--border2);font-size:12px;color:var(--muted);">✅ ติ๊กเลือกรายวิชา แล้วกดปุ่มยื่นคำร้อง</div>';
    }
    h += '</div><div id="ap-modal"></div>';
    // bind checkbox events after render
    setTimeout(function () {
        mms.forEach(function (m) {
            var ck = document.getElementById('ck-' + m.id);
            if (ck && !ck.disabled) ck.onchange = updApBtn;
        });
        var abtn = document.getElementById('ap-btn');
        if (abtn) abtn.onclick = openApModal;
    }, 50);
    return h;
}
function updApBtn() {
    var mms = MS.filter(function (m) { return m.sid === ME.sid; });
    var n = 0; mms.forEach(function (m) { var c = document.getElementById('ck-' + m.id); if (c && c.checked) n++; });
    var btn = document.getElementById('ap-btn'); if (!btn) return;
    btn.textContent = '📨 ยื่นคำร้อง (' + n + ' วิชา)'; btn.disabled = n === 0; btn.style.opacity = n === 0 ? '.4' : '1';
}
function getSel() { return MS.filter(function (m) { return m.sid === ME.sid && (document.getElementById('ck-' + m.id) || {}).checked; }); }
function openApModal() {
    var chk = sysOpen(); if (!chk.ok) { toast(chk.msg, 'err'); return; }
    var sel = getSel(); if (!sel.length) { toast('กรุณาเลือกรายวิชาก่อน', 'err'); return; }
    var rows = sel.map(function (m) { return '<tr><td>' + m.code + '</td><td>' + m.cname + '</td><td style="text-align:center;">' + m.credit + '</td><td>ภาค ' + m.term + '/' + m.year + '</td></tr>'; }).join('');
    var div = document.getElementById('ap-modal');
    div.innerHTML = '<div class="overlay" id="ap-ov"><div class="modal"><div class="mhead"><div class="mtitle">ยื่นคำร้องขอแก้ผล ม.ส</div><button class="mclose" id="ap-close">✕</button></div><div class="mbody"><div class="dsec">รายวิชาที่ยื่น (' + sel.length + ' รายการ)</div><div class="ctbl-wrap"><table><thead><tr><th>รหัสวิชา</th><th>ชื่อวิชา</th><th>หน่วยกิต</th><th>ภาค/ปี</th></tr></thead><tbody>' + rows + '</tbody></table></div><div class="fg" style="margin-top:13px;"><label>ประเภทเหตุผล <span class="req">*</span></label><select class="fi" id="ap-rt"><option value="">-- เลือก --</option><option value="sick">เจ็บป่วย</option><option value="emergency">เหตุฉุกเฉิน/ครอบครัว</option><option value="represent">ตัวแทนสถานศึกษา</option><option value="activity">กิจกรรมสถานศึกษา</option><option value="other">อื่นๆ</option></select></div><div class="fg"><label>รายละเอียด <span class="req">*</span></label><textarea class="fi" id="ap-rs" rows="4" placeholder="อธิบายเหตุผลการขาดเรียนอย่างละเอียด..."></textarea></div><div class="alert alert-warn">⚠️ กรุณานำหลักฐานมาแสดงที่งานวัดผลด้วย</div></div><div class="mfoot"><button class="btn btn-ghost" id="ap-cancel">ยกเลิก</button><button class="btn btn-navy" id="ap-save">ส่งคำร้อง</button></div></div></div>';
    document.getElementById('ap-close').onclick = function () { closeM('ap-ov'); };
    document.getElementById('ap-cancel').onclick = function () { closeM('ap-ov'); };
    document.getElementById('ap-ov').onclick = function (e) { if (e.target === this) closeM('ap-ov'); };
    document.getElementById('ap-save').onclick = submitAp;
}
async function submitAp() {
    var rt = (document.getElementById('ap-rt') || {}).value;
    var rs = ((document.getElementById('ap-rs') || {}).value || '').trim();

    // ✅ INPUT VALIDATION
    if (!rt) { toast('กรุณาเลือกประเภทเหตุผล', 'err'); return; }
    if (!rs || rs.length < 10) { toast('กรุณากรอกรายละเอียดอย่างน้อย 10 ตัวอักษร', 'err'); return; }
    if (rs.length > 500) { toast('รายละเอียดเกินไป (สูงสุด 500 ตัวอักษร)', 'err'); return; }

    // ป้องกัน XSS: escape HTML
    rs = escapeHTML(rs);

    var sel = getSel();
    if (!sel.length) { toast('กรุณาเลือกรายวิชา', 'err'); return; }
    var btn = document.getElementById('ap-save'); btn.textContent = 'กำลังส่ง...'; btn.disabled = true;

    var apId = uid();
    var payloadData = {
        id: apId, sid: ME.sid, sname: ME.name,
        msIds: sel.map(function (m) { return m.id; }),
        courses: sel.map(function (m) { return { id: m.id, code: m.code, cname: m.cname, credit: m.credit, teacher: m.teacher }; }),
        rtype: rt, reason: rs, status: 'pending', date: today()
    };

    try {
        if (DEV_MODE) {
            // โหมดพัฒนา: ไม่เรียก API, บันทึกใน client-side เฉพาะ
            APPEALS.push(payloadData);
            toast('ส่งคำร้องสำเร็จ (Dev Mode)', 'ok');
            var div = document.getElementById('ap-modal');
            div.innerHTML = '<div class="overlay" id="ap-ov"><div class="modal"><div class="mhead"><div class="mtitle">🎉 ยื่นคำร้องสำเร็จ</div><button class="mclose" id="ap-close">✕</button></div><div class="mbody" style="text-align:center;padding:40px 20px;"><div style="font-size:56px;margin-bottom:16px;">✅</div><h3 style="color:var(--green);margin-bottom:12px;font-size:20px;font-family:var(--head-font);">บันทึกคำร้องเรียบร้อยแล้ว</h3><p style="color:var(--muted);margin-bottom:30px;font-size:15px;">ระบบได้รับคำร้องของคุณแล้ว กรุณา download ใบคำร้องเพื่อนำไปดำเนินการต่อ</p><button class="btn btn-navy" id="ap-print-now" data-id="' + apId + '" style="font-size:16px;padding:14px 28px;">📄 Download PDF</button></div></div></div>';
            document.getElementById('ap-close').onclick = function () { closeM('ap-ov'); go('myap'); buildNav(); };
            document.getElementById('ap-print-now').onclick = function () { downloadPDF(this.getAttribute('data-id')); };
            return;
        }

        // ส่งข้อมูลผ่าน server พร้อม token
        fetch(SHEETS.post, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({ action: 'add_appeal', data: payloadData, token: API_TOKEN, ua: navigator.userAgent.slice(0, 100) })
        }).then(function () {
            APPEALS.push(payloadData);
            toast('ส่งคำร้องสำเร็จ', 'ok');
            var div = document.getElementById('ap-modal');
            div.innerHTML = '<div class="overlay" id="ap-ov"><div class="modal"><div class="mhead"><div class="mtitle">🎉 ยื่นคำร้องสำเร็จ</div><button class="mclose" id="ap-close">✕</button></div><div class="mbody" style="text-align:center;padding:40px 20px;"><div style="font-size:56px;margin-bottom:16px;">✅</div><h3 style="color:var(--green);margin-bottom:12px;font-size:20px;font-family:var(--head-font);">บันทึกคำร้องเรียบร้อยแล้ว</h3><p style="color:var(--muted);margin-bottom:30px;font-size:15px;">ระบบได้รับคำร้องของคุณแล้ว กรุณา download ใบคำร้องเพื่อนำไปดำเนินการต่อ</p><button class="btn btn-navy" id="ap-print-now" data-id="' + apId + '" style="font-size:16px;padding:14px 28px;">📄 Download PDF</button></div></div></div>';
            document.getElementById('ap-close').onclick = function () { closeM('ap-ov'); go('myap'); buildNav(); };
            document.getElementById('ap-print-now').onclick = function () { downloadPDF(this.getAttribute('data-id')); };
            if (btn) { btn.disabled = false; btn.textContent = 'ส่งคำร้อง'; }
        }).catch(function (e) {
            toast('เกิดข้อผิดพลาดในการส่งคำร้อง กรุณาลองใหม่', 'err');
            console.error(e);
            if (btn) { btn.disabled = false; btn.textContent = 'ส่งคำร้อง'; }
        });
    } catch (e) { console.error('submitAp:', e); }
}

// STUDENT MY APPEALS
function pgMyAp() {
    var ap = APPEALS.filter(function (a) { return a.sid === ME.sid; });
    var h = srow([{ c: 'c3', v: MS.filter(function (m) { return m.sid === ME.sid; }).length, l: 'รายวิชา ม.ส' }, { c: 'c2', v: ap.length, l: 'คำร้องที่ยื่น' }, { c: 'c4', v: ap.filter(function (a) { return a.status === 'approved'; }).length, l: 'อนุมัติแล้ว' }]);
    h += '<div class="card"><div class="card-head"><div class="card-title">📨 ประวัติคำร้อง</div></div>';
    if (!ap.length) return h + '<div class="empty">ยังไม่มีคำร้อง</div></div>';
    h += '<div class="tscroll"><table><thead><tr><th>วันที่ยื่น</th><th>รายวิชา</th><th>เหตุผล</th><th>สถานะ</th><th>หมายเหตุ</th><th></th></tr></thead><tbody>';
    ap.forEach(function (a) {
        var cs = (a.courses || []).map(function (c) { return c.cname; }).join(', ');
        h += '<tr><td style="font-size:11.5px;color:var(--muted);">' + a.date + '</td><td style="font-size:12.5px;">' + cs + '</td><td style="font-size:12.5px;max-width:150px;">' + (a.reason || '').slice(0, 60) + '</td><td>' + sb(a.status) + '</td><td style="font-size:12.5px;color:var(--muted);">' + (a.note || '—') + '</td><td><button class="btn btn-ghost btn-sm print-hist-btn" data-id="' + a.id + '">🖨️ พิมพ์</button></td></tr>';
    });
    h += '</tbody></table></div></div>';
    setTimeout(function () {
        var c = document.getElementById('content');
        if (c) { c.querySelectorAll('.print-hist-btn').forEach(function (btn) { btn.onclick = function () { printAppeal(this.getAttribute('data-id')); }; }); }
    }, 50);
    return h;
}

// TEACHER MS
function pgTms() {
    TR = []; TRI = 0;
    var h = srow([{ c: 'c1', v: MS.length, l: 'ม.ส ที่บันทึก' }, { c: 'c2', v: APPEALS.length, l: 'คำร้องทั้งหมด' }, { c: 'c3', v: pCount(), l: 'รอดำเนินการ' }, { c: 'c4', v: APPEALS.filter(function (a) { return a.status === 'approved'; }).length, l: 'อนุมัติแล้ว' }]);
    h += '<div class="card"><div class="card-head"><div class="card-title">📋 รายการ ม.ส</div><div style="display:flex;gap:9px;"><input class="search" id="ts-q" placeholder="ค้นหา..."><button class="btn btn-ghost" id="open-xl-btn">📥 นำเข้าจาก Excel</button><button class="btn btn-navy" id="open-tm-btn">➕ บันทึก ม.ส</button></div></div><div id="t-tbl"></div></div><div id="t-modal"></div><div id="t-edit-modal"></div><div id="xl-modal"></div>';
    setTimeout(function () {
        renderTbl();
        var qi = document.getElementById('ts-q'); if (qi) qi.oninput = renderTbl;
        var btn = document.getElementById('open-tm-btn'); if (btn) btn.onclick = openTM;
        var xlBtn = document.getElementById('open-xl-btn'); if (xlBtn) xlBtn.onclick = openXlImport;
    }, 50);
    return h;
}

// BULK IMPORT จาก Excel (วาง Tab-separated)
function openXlImport() {
    var xlm = document.getElementById('xl-modal');
    xlm.innerHTML = '<div class="overlay" id="xl-ov"><div class="modal" style="max-width:700px;"><div class="mhead"><div class="mtitle">📥 นำเข้าข้อมูลจาก Excel</div><button class="mclose" id="xl-close">✕</button></div><div class="mbody"><div class="alert alert-info">📌 คัดลอกข้อมูลจาก Excel แล้ววางตรงนี้ — ลำดับคอลัมน์: <b>รหัสนักศึกษา | ชื่อ-สกุล | รหัสวิชา | ชื่อวิชา | หน่วยกิต | ภาค | ปี</b></div><textarea class="fi" id="xl-paste" rows="10" placeholder="วางข้อมูลจาก Excel ที่นี่... ตัวอย่าง: 6601050001 นายสมชาย ใจดี 20105-2101 คณิตศาสตร์ 2 1 68"></textarea><div id="xl-preview"></div></div><div class="mfoot"><button class="btn btn-ghost" id="xl-cancel">ยกเลิก</button><button class="btn btn-navy" id="xl-parse">🔍 ตรวจสอบข้อมูล</button><button class="btn btn-green" id="xl-save" style="display:none;">💾 นำเข้า</button></div></div></div>';
    document.getElementById('xl-close').onclick = function () { closeM('xl-ov'); };
    document.getElementById('xl-cancel').onclick = function () { closeM('xl-ov'); };
    document.getElementById('xl-ov').onclick = function (e) { if (e.target === this) closeM('xl-ov'); };
    document.getElementById('xl-parse').onclick = parseXlData;
    document.getElementById('xl-save').onclick = saveXlData;
}
var XL_ROWS = [];
function parseXlData() {
    var raw = (document.getElementById('xl-paste') || {}).value || '';
    var lines = raw.trim().split('\n').filter(function (l) { return l.trim(); });
    if (!lines.length) { toast('ไม่มีข้อมูลให้ตรวจสอบ', 'err'); return; }
    XL_ROWS = [];
    var errors = [];
    lines.forEach(function (line, i) {
        var cols = line.split('\t');
        if (cols.length < 4) { errors.push('แถว ' + (i + 1) + ': ข้อมูลไม่ครบ (ต้องมีอย่างน้อย 4 คอลัมน์)'); return; }
        XL_ROWS.push({
            id: uid(), sid: (cols[0] || '').trim(), sname: (cols[1] || '').trim(),
            code: (cols[2] || '').trim(), cname: (cols[3] || '').trim(),
            credit: (cols[4] || '').trim(), term: (cols[5] || '1').trim(), year: (cols[6] || '68').trim(),
            level: '', grp: '', teacher: ME.name, date: today()
        });
    });
    var pv = document.getElementById('xl-preview'); if (!pv) return;
    if (errors.length) { pv.innerHTML = '<div class="alert alert-warn">⚠️ ' + errors.join('<br>') + '</div>'; return; }
    var rows = XL_ROWS.map(function (r) {
        return '<tr><td><code style="font-size:11px;">' + r.sid + '</code></td><td>' + r.sname + '</td><td>' + r.code + '</td><td>' + r.cname + '</td><td style="text-align:center;">' + r.credit + '</td><td>' + r.term + '/' + r.year + '</td></tr>';
    }).join('');
    pv.innerHTML = '<div class="alert alert-ok" style="margin-top:16px;">✅ พบ ' + XL_ROWS.length + ' รายการ — กด "นำเข้า" เพื่อบันทึก</div><div class="tscroll" style="margin-top:8px;"><table><thead><tr><th>รหัสนักศึกษา</th><th>ชื่อ-สกุล</th><th>รหัสวิชา</th><th>ชื่อวิชา</th><th>หน่วยกิต</th><th>ภาค/ปี</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    var saveBtn = document.getElementById('xl-save'); if (saveBtn) saveBtn.style.display = '';
}
function saveXlData() {
    if (!XL_ROWS.length) { toast('ไม่มีข้อมูลที่จะบันทึก', 'err'); return; }
    var btn = document.getElementById('xl-save'); if (btn) { btn.textContent = 'กำลังบันทึก...'; btn.disabled = true; btn.classList.add('btn-loading'); }
    var promises = XL_ROWS.map(function (record) {
        return fetch(SHEETS.post, {
            method: 'POST', headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({ action: 'add_ms', data: record, token: API_TOKEN })
        });
    });
    Promise.all(promises).then(function () {
        XL_ROWS.forEach(function (r) { MS.push(r); });
        if (btn) { btn.classList.remove('btn-loading'); }
        closeM('xl-ov');
        toast('นำเข้า ' + XL_ROWS.length + ' รายการเรียบร้อย ✅', 'ok');
        XL_ROWS = []; renderTbl();
    }).catch(function (e) {
        if (btn) { btn.classList.remove('btn-loading'); btn.textContent = '💾 นำเข้า'; btn.disabled = false; }
        toast('เกิดข้อผิดพลาด กรุณาลองใหม่', 'err');
        console.error(e);
    });
}
function renderTbl() {
    var q = (document.getElementById('ts-q') || {}).value || '';
    var list = q ? MS.filter(function (m) { return m.sname.includes(q) || m.sid.includes(q) || m.cname.includes(q); }) : MS;
    var w = document.getElementById('t-tbl'); if (!w) return;
    if (!list.length) { w.innerHTML = '<div class="empty">ยังไม่มีรายการ ม.ส</div>'; return; }
    var h = '<div class="tscroll"><table><thead><tr><th>รหัสนักศึกษา</th><th>ชื่อ-สกุล</th><th>ระดับ/ห้อง</th><th>รหัสวิชา</th><th>ชื่อวิชา</th><th>หน่วยกิต</th><th>ภาค/ปี</th><th>วันที่</th><th></th></tr></thead><tbody>';
    list.forEach(function (m) {
        h += '<tr><td><code style="font-size:11.5px;">' + m.sid + '</code></td><td style="font-weight:500;">' + m.sname + '</td><td>' + m.level + ' ' + m.grp + '</td><td>' + m.code + '</td><td>' + m.cname + '</td><td style="text-align:center;">' + m.credit + '</td><td>' + m.term + '/' + m.year + '</td><td style="font-size:11.5px;color:var(--muted);">' + m.date + '</td><td><div style="display:flex;gap:5px;"><button class="btn btn-ghost btn-sm edit-ms-btn" data-id="' + m.id + '">✏️</button><button class="btn btn-ghost btn-sm del-ms-btn" data-id="' + m.id + '" style="color:var(--red);">🗑️</button></div></td></tr>';
    });
    w.innerHTML = h + '</tbody></table></div>';
    w.querySelectorAll('.del-ms-btn').forEach(function (btn) { btn.onclick = function () { delMs(this.getAttribute('data-id')); }; });
    w.querySelectorAll('.edit-ms-btn').forEach(function (btn) { btn.onclick = function () { openEditMs(this.getAttribute('data-id')); }; });
}
function delMs(id) {
    if (!confirm('ต้องการลบรายการนี้?')) return;

    var btn = Array.from(document.querySelectorAll('.del-ms-btn')).find(b => b.getAttribute('data-id') === id);
    if (btn) { btn.disabled = true; btn.textContent = '...'; }

    fetch(SHEETS.post, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'delete_ms', data: { id: id }, token: API_TOKEN })
    })
        .then(function () {
            var i = MS.findIndex(function (m) { return m.id === id; }); if (i >= 0) MS.splice(i, 1);
            renderTbl(); toast('ลบรายการเรียบร้อย', 'ok');
        })
        .catch(function (e) {
            if (btn) { btn.disabled = false; btn.textContent = '🗑️'; }
            toast('เกิดข้อผิดพลาด กรุณาลองใหม่', 'err');
            console.error(e);
        });
}
function openEditMs(id) {
    var m = MS.find(function (x) { return x.id === id; });
    if (!m) return;
    var levels = ['', 'ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'];
    var lo = levels.map(function (v) { return '<option value="' + v + '"' + (m.level === v ? ' selected' : '') + '>' + (v || 'ระดับ') + '</option>'; }).join('');
    var tm = document.getElementById('t-edit-modal') || document.getElementById('t-modal');
    tm.innerHTML = '<div class="overlay" id="em-ov"><div class="modal"><div class="mhead"><div class="mtitle">✏️ แก้ไขรายการ ม.ส</div><button class="mclose" id="em-close">✕</button></div><div class="mbody">'
        + '<div class="frow2"><div class="fg"><label>รหัสนักศึกษา</label><input class="fi" id="em-sid" value="' + m.sid + '"></div><div class="fg"><label>ชื่อ-สกุล</label><input class="fi" id="em-sname" value="' + m.sname + '"></div></div>'
        + '<div class="frow2"><div class="fg"><label>ระดับ</label><select class="fi" id="em-level">' + lo + '</select></div><div class="fg"><label>กลุ่ม/ห้อง</label><input class="fi" id="em-grp" value="' + m.grp + '" placeholder="ชก.1/1"></div></div>'
        + '<div class="frow2"><div class="fg"><label>รหัสวิชา</label><input class="fi" id="em-code" value="' + m.code + '"></div><div class="fg"><label>ชื่อวิชา</label><input class="fi" id="em-cname" value="' + m.cname + '"></div></div>'
        + '<div class="frow2"><div class="fg"><label>หน่วยกิต</label><input class="fi" id="em-credit" value="' + m.credit + '" placeholder="2"></div><div class="fg"><label>ภาค / ปี</label><div style="display:flex;gap:6px;"><select class="fi" id="em-term"><option' + (m.term === '1' ? ' selected' : '') + '>1</option><option' + (m.term === '2' ? ' selected' : '') + '>2</option><option' + (m.term === 'ฤดูร้อน' ? ' selected' : '') + '>ฤดูร้อน</option></select><input class="fi" id="em-year" value="' + m.year + '" placeholder="68" style="width:60px;"></div></div></div>'
        + '</div><div class="mfoot"><button class="btn btn-ghost" id="em-cancel">ยกเลิก</button><button class="btn btn-navy" id="em-save">💾 บันทึก</button></div></div></div>';
    document.getElementById('em-close').onclick = function () { closeM('em-ov'); };
    document.getElementById('em-cancel').onclick = function () { closeM('em-ov'); };
    document.getElementById('em-ov').onclick = function (e) { if (e.target === this) closeM('em-ov'); };
    document.getElementById('em-save').onclick = function () { saveEditMs(id); };
}
function saveEditMs(id) {
    var sid = (document.getElementById('em-sid') || {}).value.trim();
    var sname = (document.getElementById('em-sname') || {}).value.trim();
    var level = (document.getElementById('em-level') || {}).value;
    var grp = (document.getElementById('em-grp') || {}).value.trim();
    var code = (document.getElementById('em-code') || {}).value.trim();
    var cname = (document.getElementById('em-cname') || {}).value.trim();
    var credit = (document.getElementById('em-credit') || {}).value.trim();
    var term = (document.getElementById('em-term') || {}).value;
    var year = (document.getElementById('em-year') || {}).value.trim();
    if (!sid || !sname || !code || !cname) { toast('กรุณากรอกข้อมูลให้ครบ', 'err'); return; }
    var btn = document.getElementById('em-save'); btn.textContent = 'กำลังบันทึก...'; btn.disabled = true;
    var updated = { id: id, sid: sid, sname: sname, level: level, grp: grp, code: code, cname: cname, credit: credit, term: term, year: year, teacher: ME.name, date: today() };
    fetch(SHEETS.post, {
        method: 'POST', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'update_ms', data: updated, token: API_TOKEN })
    })
        .then(function (r) { return r.json(); })
        .then(function (data) {
            if (data.status === 'ok') {
                var i = MS.findIndex(function (x) { return x.id === id; });
                if (i >= 0) MS[i] = updated;
                closeM('em-ov'); renderTbl(); toast('แก้ไขรายการเรียบร้อย', 'ok');
            } else throw new Error('Update failed');
        })
        .catch(function () {
            if (btn) { btn.disabled = false; btn.textContent = '💾 บันทึก'; }
            toast('เกิดข้อผิดพลาด กรุณาลองใหม่', 'err');
        });
}
function newTRow() { TRI++; return { id: TRI, sid: '', sname: '', level: '', grp: '', code: '', cname: '', credit: '', term: '1', year: '68' }; }
function openTM() { TR = [newTRow()]; renderTM(); }
function renderTM() {
    var cards = TR.map(function (r) {
        var lo = ['', 'ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'].map(function (v) { return '<option value="' + v + '"' + (r.level === v ? ' selected' : '') + '>' + (v || '-- ระดับ --') + '</option>'; }).join('');
        return '<div class="ms-card" data-rid="' + r.id + '" style="border:1px solid var(--border);border-radius:12px;padding:16px;margin-bottom:12px;background:#fafaf8;position:relative;">'
            + (TR.length > 1 ? '<button class="del-tr-btn" data-rid="' + r.id + '" style="position:absolute;top:10px;right:10px;background:none;border:none;cursor:pointer;font-size:16px;color:#ccc;">✕</button>' : '')
            + '<div class="frow2"><div class="fg"><label style="font-size:13px;font-weight:600;color:var(--muted);">รหัสนักศึกษา <span style="color:red;">*</span></label><input class="fi" value="' + r.sid + '" placeholder="เช่น 66201050001" data-f="sid"></div>'
            + '<div class="fg"><label style="font-size:13px;font-weight:600;color:var(--muted);">ชื่อ-สกุล <span style="color:red;">*</span></label><input class="fi" value="' + r.sname + '" placeholder="เช่น นายสมชาย ใจดี" data-f="sname"></div></div>'
            + '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">'
            + '<div class="fg"><label style="font-size:13px;font-weight:600;color:var(--muted);">ระดับ</label><select class="fi" data-f="level">' + lo + '</select></div>'
            + '<div class="fg"><label style="font-size:13px;font-weight:600;color:var(--muted);">กลุ่ม/ห้อง</label><input class="fi" value="' + r.grp + '" placeholder="เช่น ชก.1/1" data-f="grp"></div>'
            + '<div class="fg"><label style="font-size:13px;font-weight:600;color:var(--muted);">หน่วยกิต</label><input class="fi" value="' + r.credit + '" placeholder="2" data-f="credit"></div></div>'
            + '<div class="frow2"><div class="fg"><label style="font-size:13px;font-weight:600;color:var(--muted);">รหัสวิชา <span style="color:red;">*</span></label><input class="fi" value="' + r.code + '" placeholder="เช่น 20105-2101" data-f="code"></div>'
            + '<div class="fg"><label style="font-size:13px;font-weight:600;color:var(--muted);">ชื่อวิชา <span style="color:red;">*</span></label><input class="fi" value="' + r.cname + '" placeholder="เช่น คณิตศาสตร์" data-f="cname"></div></div>'
            + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">'
            + '<div class="fg" style="margin-bottom:0;"><label style="font-size:13px;font-weight:600;color:var(--muted);">ภาคเรียน</label><select class="fi" data-f="term"><option' + (r.term === '1' ? ' selected' : '') + '>1</option><option' + (r.term === '2' ? ' selected' : '') + '>2</option><option' + (r.term === 'ฤดูร้อน' ? ' selected' : '') + '>ฤดูร้อน</option></select></div>'
            + '<div class="fg" style="margin-bottom:0;"><label style="font-size:13px;font-weight:600;color:var(--muted);">ปีการศึกษา</label><input class="fi" value="' + r.year + '" placeholder="68" data-f="year"></div></div>'
            + '</div>';
    }).join('');
    var tm = document.getElementById('t-modal');
    tm.innerHTML = '<div class="overlay" id="tm-ov"><div class="modal" style="max-width:680px;"><div class="mhead"><div class="mtitle">📋 บันทึกผลการเรียน ม.ส</div><button class="mclose" id="tm-close">✕</button></div><div class="mbody" style="max-height:70vh;overflow-y:auto;"><div class="alert alert-info" style="margin-bottom:16px;">📌 กรอกข้อมูลนักศึกษาที่ได้รับผล ม.ส — เพิ่มได้หลายรายการ</div><div id="tr-cards">' + cards + '</div><button class="add-row" id="add-tr-btn" style="width:100%;margin-top:4px;">➕ เพิ่มรายการ</button></div><div class="mfoot"><button class="btn btn-ghost" id="tm-cancel">ยกเลิก</button><button class="btn btn-navy" id="tm-save">💾 บันทึก ม.ส</button></div></div></div>';
    document.getElementById('tm-close').onclick = function () { closeM('tm-ov'); };
    document.getElementById('tm-cancel').onclick = function () { closeM('tm-ov'); };
    document.getElementById('tm-ov').onclick = function (e) { if (e.target === this) closeM('tm-ov'); };
    document.getElementById('add-tr-btn').onclick = function () { TR.push(newTRow()); renderTM(); };
    document.getElementById('tm-save').onclick = saveTM;
    document.querySelectorAll('.del-tr-btn').forEach(function (btn) {
        btn.onmouseover = function () { this.style.color = 'red'; };
        btn.onmouseout = function () { this.style.color = '#ccc'; };
        btn.onclick = function () {
            var rid = parseInt(this.getAttribute('data-rid'));
            if (TR.length <= 1) { toast('ต้องมีอย่างน้อย 1 รายการ', 'err'); return; }
            TR = TR.filter(function (r) { return r.id !== rid; }); renderTM();
        };
    });
    document.querySelectorAll('#tr-cards input,#tr-cards select').forEach(function (el) {
        el.oninput = el.onchange = function () {
            var card = this.closest('.ms-card');
            var rid = parseInt(card.getAttribute('data-rid'));
            var f = this.getAttribute('data-f');
            var r = TR.find(function (x) { return x.id === rid; });
            if (r && f) r[f] = this.value;

            // จดจำรหัสนักศึกษา → ดึงชื่อ+ระดับ+ห้องอัตโนมัติ
            if (f === 'sid') {
                var sidVal = this.value.trim();
                var u = USERS.find(function (u) { return u.sid === sidVal; });
                if (u) {
                    r.sname = u.name; r.level = u.level || ''; r.grp = u.grp || '';
                    var snameEl = card.querySelector('[data-f="sname"]');
                    var levelEl = card.querySelector('[data-f="level"]');
                    var grpEl = card.querySelector('[data-f="grp"]');
                    if (snameEl) { snameEl.value = u.name; snameEl.style.background = '#f0fdf4'; setTimeout(function () { snameEl.style.background = ''; }, 1500); }
                    if (levelEl) { levelEl.value = u.level || ''; }
                    if (grpEl) { grpEl.value = u.grp || ''; }
                }
            }

            // จดจำรหัสวิชา → ดึงชื่อวิชา+หน่วยกิตอัตโนมัติจากรายการที่เคยบันทึก
            if (f === 'code') {
                var codeVal = this.value.trim();
                var prev = MS.find(function (m) { return m.code === codeVal; });
                if (prev) {
                    r.cname = prev.cname; r.credit = prev.credit || '';
                    var cnameEl = card.querySelector('[data-f="cname"]');
                    var creditEl = card.querySelector('[data-f="credit"]');
                    if (cnameEl) { cnameEl.value = prev.cname; cnameEl.style.background = '#f0fdf4'; setTimeout(function () { cnameEl.style.background = ''; }, 1500); }
                    if (creditEl) { creditEl.value = prev.credit || ''; }
                }
            }
        };
    });
}
function saveTM() {
    var inv = TR.filter(function (r) { return !r.sid || !r.sname || !r.code || !r.cname; });
    if (inv.length) { toast('กรุณากรอกรหัสนักศึกษา ชื่อ รหัสวิชา ชื่อวิชาให้ครบ', 'err'); return; }
    var btn = document.getElementById('tm-save'); btn.textContent = 'กำลังบันทึก...'; btn.disabled = true; btn.classList.add('btn-loading');

    var newMsRecords = TR.map(function (r) {
        return { id: uid(), sid: r.sid, sname: r.sname, level: r.level, grp: r.grp, code: r.code, cname: r.cname, credit: r.credit, term: r.term, year: r.year, teacher: ME.name, date: today() };
    });

    // ส่งทีละรายการ แล้วรอทุกรายการเสร็จ
    var promises = newMsRecords.map(function (record) {
        return fetch(SHEETS.post, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({ action: 'add_ms', data: record, token: API_TOKEN })
        });
    });

    Promise.all(promises)
        .then(function () {
            newMsRecords.forEach(function (record) { MS.push(record); });
            if (btn) btn.classList.remove('btn-loading');
            closeM('tm-ov'); toast('บันทึก ม.ส ' + newMsRecords.length + ' รายการเรียบร้อย', 'ok'); renderTbl();
        })
        .catch(function (e) {
            if (btn) { btn.classList.remove('btn-loading'); btn.textContent = '💾 บันทึก ม.ส'; btn.disabled = false; }
            toast('เกิดข้อผิดพลาดในการบันทึก กรุณาลองใหม่', 'err');
            console.error(e);
        });
}

// EXAM INBOX
function pgInbox() {
    EF = 'all';
    var h = srow([{ c: 'c1', v: MS.length, l: 'ม.ส ทั้งหมด' }, { c: 'c2', v: APPEALS.length, l: 'คำร้องทั้งหมด' }, { c: 'c3', v: pCount(), l: 'รอพิจารณา' }, { c: 'c4', v: APPEALS.filter(function (a) { return a.status === 'approved'; }).length, l: 'อนุมัติแล้ว' }]);
    h += '<div class="card"><div class="card-head"><div class="card-title">📥 กล่องคำร้อง</div><div class="ftabs" id="ef-tabs"><button class="ftab on" data-f="all">ทั้งหมด</button><button class="ftab" data-f="pending">รอพิจารณา</button><button class="ftab" data-f="approved">อนุมัติแล้ว</button><button class="ftab" data-f="rejected">ไม่อนุมัติ</button></div></div><div id="ib-tbl"></div></div><div id="ib-modal"></div>';
    setTimeout(function () {
        renderIb();
        document.querySelectorAll('.ftab').forEach(function (btn) {
            btn.onclick = function () {
                EF = this.getAttribute('data-f');
                document.querySelectorAll('.ftab').forEach(function (b) { b.classList.remove('on'); });
                this.classList.add('on'); renderIb();
            };
        });
    }, 50);
    return h;
}
function renderIb() {
    var list = EF === 'all' ? APPEALS : APPEALS.filter(function (a) { return a.status === EF; });
    var w = document.getElementById('ib-tbl'); if (!w) return;
    if (!list.length) { w.innerHTML = '<div class="empty">ไม่มีคำร้องในหมวดนี้</div>'; return; }
    var h = '<div class="tscroll"><table><thead><tr><th>วันที่ยื่น</th><th>รหัสนักศึกษา</th><th>ชื่อ-สกุล</th><th>จำนวนวิชา</th><th>เหตุผล</th><th>สถานะ</th><th></th></tr></thead><tbody>';
    list.forEach(function (a) {
        h += '<tr><td style="font-size:11.5px;color:var(--muted);">' + a.date + '</td><td><code style="font-size:11.5px;">' + a.sid + '</code></td><td style="font-weight:500;">' + a.sname + '</td><td style="text-align:center;">' + (a.courses || []).length + ' วิชา</td><td style="font-size:12.5px;max-width:150px;">' + (a.reason || '').slice(0, 50) + '</td><td>' + sb(a.status) + '</td><td><button class="btn btn-ghost btn-sm view-ap-btn" data-id="' + a.id + '">👁️ ดู</button></td></tr>';
    });
    w.innerHTML = h + '</tbody></table></div>';
    w.querySelectorAll('.view-ap-btn').forEach(function (btn) { btn.onclick = function () { openED(this.getAttribute('data-id')); }; });
}
function openED(id) {
    var a = APPEALS.find(function (x) { return x.id === id; }); if (!a) return;
    var cs = (a.courses || []).map(function (c) { return '<tr><td>' + (c.code || '') + '</td><td>' + (c.cname || '') + '</td><td style="text-align:center;">' + (c.credit || '') + '</td><td style="font-size:12px;">' + (c.teacher || '') + '</td></tr>'; }).join('');
    var ibm = document.getElementById('ib-modal');
    ibm.innerHTML = '<div class="overlay" id="ed-ov"><div class="modal"><div class="mhead"><div class="mtitle">คำร้อง — ' + a.sname + '</div><button class="mclose" id="ed-close">✕</button></div><div class="mbody"><div class="dgrid"><div><div class="dl">รหัสนักศึกษา</div><div class="dv">' + a.sid + '</div></div><div><div class="dl">ชื่อ-สกุล</div><div class="dv">' + a.sname + '</div></div><div><div class="dl">วันที่ยื่น</div><div class="dv">' + a.date + '</div></div><div><div class="dl">สถานะ</div><div class="dv">' + sb(a.status) + '</div></div></div><div class="dsec">รายวิชาที่ขอแก้ไข</div><div class="ctbl-wrap"><table><thead><tr><th>รหัสวิชา</th><th>ชื่อวิชา</th><th>หน่วยกิต</th><th>ครูผู้สอน</th></tr></thead><tbody>' + cs + '</tbody></table></div><div class="dsec">เหตุผล</div><div style="background:var(--cream);border:1px solid var(--border2);padding:12px;border-left:3px solid var(--gold);font-size:13.5px;line-height:1.7;">' + (a.reason || '—') + '</div>' + (a.status === 'pending' ? '<div class="fg" style="margin-top:13px;"><label>หมายเหตุ</label><textarea class="fi" id="ed-note" rows="3" placeholder="บันทึกเพิ่มเติม...">' + (a.note || '') + '</textarea></div>' : (a.note ? '<div class="dsec">หมายเหตุงานวัดผล</div><div style="background:var(--cream);border:1px solid var(--border2);padding:12px;font-size:13.5px;">' + a.note + '</div>' : '')) + '</div><div class="mfoot"><button class="btn btn-ghost" id="ed-close2">ปิด</button>' + (a.status === 'pending' ? '<button class="btn btn-red" id="ed-rej">❌ ไม่อนุมัติ</button><button class="btn btn-green" id="ed-app">✅ อนุมัติ</button>' : '') + '</div></div></div>';
    document.getElementById('ed-close').onclick = function () { closeM('ed-ov'); };
    document.getElementById('ed-close2').onclick = function () { closeM('ed-ov'); };
    document.getElementById('ed-ov').onclick = function (e) { if (e.target === this) closeM('ed-ov'); };
    if (a.status === 'pending') {
        document.getElementById('ed-app').onclick = function () { examAct(id, 'approved'); };
        document.getElementById('ed-rej').onclick = function () { examAct(id, 'rejected'); };
    }
}
function examAct(id, status) {
    var note = ((document.getElementById('ed-note') || {}).value || '');
    var a = APPEALS.find(function (x) { return x.id === id; }); if (!a) return;

    var btnApp = document.getElementById('ed-app');
    var btnRej = document.getElementById('ed-rej');
    if (btnApp) { btnApp.disabled = true; if (status === 'approved') btnApp.textContent = 'กำลังบันทึก...'; }
    if (btnRej) { btnRej.disabled = true; if (status === 'rejected') btnRej.textContent = 'กำลังบันทึก...'; }

    fetch(SHEETS.post, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'update_appeal', data: { id: id, status: status, note: note, reviewedBy: ME.name }, token: API_TOKEN })
    })
        .then(function () {
            a.status = status; a.note = note; a.reviewedBy = ME.name; a.reviewedAt = today();
            closeM('ed-ov'); toast(status === 'approved' ? '✅ อนุมัติคำร้องเรียบร้อย' : '❌ ปฏิเสธคำร้องเรียบร้อย', status === 'approved' ? 'ok' : 'err');
            renderIb(); buildNav();
        })
        .catch(function (e) {
            if (btnApp) { btnApp.disabled = false; btnApp.textContent = '✅ อนุมัติ'; }
            if (btnRej) { btnRej.disabled = false; btnRej.textContent = '❌ ไม่อนุมัติ'; }
            toast('เกิดข้อผิดพลาด กรุณาลองใหม่', 'err');
            console.error(e);
        });
}

// ADMIN USERS
function pgUsers() {
    UF = { sid: '', nid: '', name: '', role: 'student', level: '', grp: '', dept: '' }; UE = null;
    var h = srow([{ c: 'c1', v: USERS.filter(function (u) { return u.role === 'student'; }).length, l: 'นักศึกษา' }, { c: 'c2', v: USERS.filter(function (u) { return u.role === 'teacher'; }).length, l: 'ครูผู้สอน' }, { c: 'c3', v: USERS.length, l: 'ผู้ใช้ทั้งหมด' }, { c: 'c4', v: MS.length, l: 'ม.ส ในระบบ' }]);
    h += '<div class="card"><div class="card-head"><div class="card-title" id="u-ttl">👥 ผู้ใช้ทั้งหมด (' + USERS.length + ' คน)</div><div style="display:flex;gap:9px;"><input class="search" id="us-q" placeholder="ค้นหา..."><button class="btn btn-navy" id="add-usr-btn">➕ เพิ่มผู้ใช้</button></div></div><div id="u-tbl"></div></div><div id="u-modal"></div>';
    setTimeout(function () {
        renderUsrs();
        var qi = document.getElementById('us-q'); if (qi) qi.oninput = renderUsrs;
        var ab = document.getElementById('add-usr-btn'); if (ab) ab.onclick = function () { openUF(null); };
    }, 50);
    return h;
}
function renderUsrs() {
    var q = (document.getElementById('us-q') || {}).value || '';
    var list = q ? USERS.filter(function (u) { return u.name.includes(q) || u.sid.includes(q) || (u.dept || '').includes(q); }) : USERS;
    var w = document.getElementById('u-tbl'); if (!w) return;
    var ttl = document.getElementById('u-ttl'); if (ttl) ttl.textContent = '👥 ผู้ใช้ทั้งหมด (' + USERS.length + ' คน)';
    if (!list.length) { w.innerHTML = '<div class="empty">ไม่พบผู้ใช้</div>'; return; }
    var h = '<div class="tscroll"><table><thead><tr><th>รหัสประจำตัว</th><th>ชื่อ-สกุล</th><th>บทบาท</th><th>ระดับ/ห้อง</th><th>แผนก</th><th>รหัสบัตรปชช.</th><th style="width:120px;"></th></tr></thead><tbody>';
    list.forEach(function (u) {
        var mk = u.nid ? u.nid.slice(0, 3) + '****' + u.nid.slice(-3) : '—';
        h += '<tr><td><code style="font-size:11.5px;">' + u.sid + '</code></td><td style="font-weight:500;">' + u.name + '</td><td>' + rb(u.role) + '</td><td style="font-size:12.5px;">' + (u.level || '—') + ' ' + (u.grp || '') + '</td><td style="font-size:12.5px;">' + (u.dept || '—') + '</td><td><code style="font-size:11px;color:var(--muted);">' + mk + '</code></td><td><div style="display:flex;gap:5px;"><button class="btn btn-ghost btn-sm edit-usr-btn" data-id="' + u.id + '">✏️ แก้ไข</button><button class="btn btn-ghost btn-sm del-usr-btn" data-id="' + u.id + '" style="color:var(--red);">🗑️</button></div></td></tr>';
    });
    w.innerHTML = h + '</tbody></table></div>';
    w.querySelectorAll('.edit-usr-btn').forEach(function (btn) { btn.onclick = function () { openUF(this.getAttribute('data-id')); }; });
    w.querySelectorAll('.del-usr-btn').forEach(function (btn) { btn.onclick = function () { delUsr(this.getAttribute('data-id')); }; });
}
function delUsr(id) {
    if (id === ME.id) { toast('ไม่สามารถลบบบัญชีของตัวเองได้', 'err'); return; }
    var u = USERS.find(function (x) { return x.id === id; }); if (!u) return;
    if (!confirm('ต้องการลบผู้ใช้ "' + u.name + '" หรือไม่?')) return;

    // Add loading state to button
    var btn = Array.from(document.querySelectorAll('.del-usr-btn')).find(b => b.getAttribute('data-id') === id);
    if (btn) { btn.disabled = true; btn.textContent = '...'; }

    fetch(SHEETS.post, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'delete_user', data: { sid: u.sid }, token: API_TOKEN })
    })
        .then(function () {
            var i = USERS.findIndex(function (x) { return x.id === id; }); if (i >= 0) USERS.splice(i, 1);
            renderUsrs(); toast('ลบผู้ใช้เรียบร้อย', 'ok');
        })
        .catch(function (e) {
            if (btn) { btn.disabled = false; btn.textContent = '🗑️'; }
            toast('เกิดข้อผิดพลาด กรุณาลองใหม่', 'err');
            console.error(e);
        });
}
function openUF(id) {
    UE = id;
    if (id) { var u = USERS.find(function (x) { return x.id === id; }); if (u) UF = { sid: u.sid, nid: u.nid || '', name: u.name, role: u.role, level: u.level || '', grp: u.grp || '', dept: u.dept || '' }; }
    else { UF = { sid: '', nid: '', name: '', role: 'student', level: '', grp: '', dept: '' }; }
    var isE = !!UE;
    var lo = ['', 'ปวช.1', 'ปวช.2', 'ปวช.3', 'ปวส.1', 'ปวส.2'].map(function (v) { return '<option value="' + v + '"' + (UF.level === v ? ' selected' : '') + '>' + (v || '-- เลือกระดับ --') + '</option>'; }).join('');
    var ro = ['student', 'teacher', 'exam', 'admin'].map(function (r) { var l = { student: '👨🎓 นักศึกษา', teacher: '👨🏫 ครูผู้สอน', exam: '📋 งานวัดผล', admin: '⚙️ Admin' }[r]; return '<option value="' + r + '"' + (UF.role === r ? ' selected' : '') + '>' + l + '</option>'; }).join('');
    var um = document.getElementById('u-modal');
    um.innerHTML = '<div class="overlay" id="um-ov"><div class="modal"><div class="mhead"><div class="mtitle">' + (isE ? '✏️ แก้ไขผู้ใช้' : '➕ เพิ่มผู้ใช้ใหม่') + '</div><button class="mclose" id="um-close">✕</button></div><div class="mbody"><div class="frow2"><div class="fg"><label>รหัสประจำตัว <span class="req">*</span></label><input class="fi" id="uf-sid" value="' + UF.sid + '" placeholder="เช่น 6601000010" ' + (isE ? 'disabled' : '') + '><div class="fnote">→ Username สำหรับล็อกอิน</div></div><div class="fg"><label>รหัสบัตรประชาชน <span class="req">*</span></label><input class="fi" id="uf-nid" value="' + UF.nid + '" placeholder="เลข 13 หลัก ไม่มีขีด" inputmode="numeric" maxlength="13"><div class="fnote">→ Password สำหรับล็อกอิน</div></div></div><div class="fg"><label>ชื่อ-นามสกุล <span class="req">*</span></label><input class="fi" id="uf-name" value="' + UF.name + '" placeholder="เช่น นายสมชาย ใจดี"></div><div class="frow2"><div class="fg"><label>บทบาท <span class="req">*</span></label><select class="fi" id="uf-role">' + ro + '</select></div><div class="fg"><label>แผนกวิชา</label><input class="fi" id="uf-dept" value="' + UF.dept + '" placeholder="เช่น อิเล็กทรอนิกส์"></div></div><div id="uf-sf" style="display:' + (UF.role === 'student' ? 'grid' : 'none') + ';grid-template-columns:1fr 1fr;gap:13px;margin-bottom:13px;"><div class="fg"><label>ระดับชั้น</label><select class="fi" id="uf-level">' + lo + '</select></div><div class="fg"><label>กลุ่ม/ห้อง</label><input class="fi" id="uf-grp" value="' + UF.grp + '" placeholder="เช่น ชก.1/1"></div></div><div class="alert alert-info" style="margin-bottom:0;">ℹ️ ผู้ใช้ล็อกอินด้วย <b>รหัสประจำตัว</b> + <b>เลขบัตรประชาชน</b></div></div><div class="mfoot"><button class="btn btn-ghost" id="um-cancel">ยกเลิก</button><button class="btn btn-navy" id="us-save">' + (isE ? '💾 บันทึก' : '➕ เพิ่มผู้ใช้') + '</button></div></div></div>';
    document.getElementById('um-close').onclick = function () { closeM('um-ov'); };
    document.getElementById('um-cancel').onclick = function () { closeM('um-ov'); };
    document.getElementById('um-ov').onclick = function (e) { if (e.target === this) closeM('um-ov'); };
    document.getElementById('uf-role').onchange = function () { var sf = document.getElementById('uf-sf'); if (sf) sf.style.display = this.value === 'student' ? 'grid' : 'none'; };
    document.getElementById('us-save').onclick = saveUsr;
}
function saveUsr() {
    var sid = (document.getElementById('uf-sid') || {}).value || '';
    var nid = (document.getElementById('uf-nid') || {}).value || '';
    var name = (document.getElementById('uf-name') || {}).value || '';
    var role = (document.getElementById('uf-role') || {}).value || 'student';
    var level = (document.getElementById('uf-level') || {}).value || '';
    var grp = (document.getElementById('uf-grp') || {}).value || '';
    var dept = (document.getElementById('uf-dept') || {}).value || '';
    sid = sid.trim(); nid = nid.replace(/\D/g, '').trim(); name = name.trim();
    if (!sid || !nid || !name) { toast('กรุณากรอก รหัส / รหัสบัตรปชช. / ชื่อ ให้ครบ', 'err'); return; }
    if (!UE && USERS.find(function (u) { return u.sid.toUpperCase() === sid.toUpperCase(); })) { toast('รหัสนี้มีในระบบแล้ว', 'err'); return; }
    var btn = document.getElementById('us-save'); btn.textContent = 'กำลังบันทึก...'; btn.disabled = true; btn.classList.add('btn-loading');

    var reqAction = UE ? 'update_user' : 'add_user';
    var userData = { id: uid(), sid: sid, nid: nid, name: name, role: role, level: level, grp: grp, dept: dept };
    var payloadData = UE ? Object.assign({}, userData, { id: sid }) : userData; // sheet uses sid for update matching

    fetch(SHEETS.post, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: reqAction, data: payloadData, token: API_TOKEN })
    })
        .then(function () {
            if (UE) { var u = USERS.find(function (x) { return x.id === UE; }); if (u) { u.nid = nid; u.name = name; u.role = role; u.level = level; u.grp = grp; u.dept = dept; } toast('แก้ไขข้อมูลผู้ใช้เรียบร้อย', 'ok'); }
            else { USERS.push(userData); toast('เพิ่มผู้ใช้ "' + name + '" เรียบร้อย', 'ok'); }
            if (btn) btn.classList.remove('btn-loading');
            closeM('um-ov'); renderUsrs();
        })
        .catch(function (e) {
            if (btn) { btn.classList.remove('btn-loading'); btn.textContent = UE ? '💾 บันทึก' : '➕ เพิ่มผู้ใช้'; btn.disabled = false; }
            toast('เกิดข้อผิดพลาดในการบันทึก กรุณาลองใหม่', 'err');
            console.error(e);
        });
}

// ADMIN SCHEDULE
function pgSched() {
    var st = sysOpen();
    var stHtml = st.ok ? '<span style="display:inline-flex;align-items:center;gap:7px;padding:7px 14px;border-radius:2px;font-weight:700;font-size:13px;background:#dcfce7;border:1px solid #86efac;color:var(--green);">🟢 ระบบเปิดรับคำร้องอยู่</span>' : '<span style="display:inline-flex;align-items:center;gap:7px;padding:7px 14px;border-radius:2px;font-weight:700;font-size:13px;background:#fee2e2;border:1px solid #fca5a5;color:var(--red);">🔴 ระบบปิดรับคำร้อง</span>';
    var h = '<div class="card"><div class="card-head"><div class="card-title">🕐 ตั้งเวลาเปิด/ปิดรับคำร้อง</div>' + stHtml + '</div><div style="padding:16px;"><div style="display:flex;align-items:center;justify-content:space-between;background:var(--cream2);border:1px solid var(--border2);padding:13px 16px;border-radius:2px;"><div><div style="font-size:13.5px;font-weight:700;color:var(--navy);">โหมดการทำงาน</div><div style="font-size:12px;color:var(--muted);margin-top:2px;">' + (SCHEDULE.on ? 'ใช้ตารางเวลา — นักเรียนส่งได้เฉพาะช่วงที่เปิด' : 'เปิดตลอดเวลา — นักเรียนส่งได้ทุกเวลา') + '</div></div><button class="btn ' + (SCHEDULE.on ? 'btn-red' : 'btn-green') + '" id="toggle-sched-btn">' + (SCHEDULE.on ? '🔓 เปลี่ยนเป็นเปิดตลอด' : '🕐 เปลี่ยนเป็นใช้ตารางเวลา') + '</button></div></div></div>';
    h += '<div class="card" style="opacity:' + (SCHEDULE.on ? '1' : '.5') + ';pointer-events:' + (SCHEDULE.on ? 'auto' : 'none') + ';"><div class="card-head"><div class="card-title">📅 ช่วงเวลาที่เปิดรับคำร้อง</div><button class="btn btn-navy" id="add-sch-btn">➕ เพิ่มช่วงเวลา</button></div><div id="sch-list"></div></div><div id="sch-modal"></div>';
    setTimeout(function () {
        renderSch();
        var tb = document.getElementById('toggle-sched-btn'); if (tb) tb.onclick = function () { SCHEDULE.on = !SCHEDULE.on; toast(SCHEDULE.on ? '✅ เปลี่ยนเป็นใช้ตารางเวลาแล้ว' : '✅ เปลี่ยนเป็นเปิดตลอดแล้ว', 'ok'); go('sched'); };
        var ab = document.getElementById('add-sch-btn'); if (ab) ab.onclick = function () { openSE(null); };
    }, 50);
    return h;
}
function renderSch() {
    var w = document.getElementById('sch-list'); if (!w) return;
    if (!SCHEDULE.periods.length) { w.innerHTML = '<div class="empty">ยังไม่มีช่วงเวลา — กด "เพิ่มช่วงเวลา"</div>'; return; }
    var td = today();
    var h = '<div class="tscroll"><table><thead><tr><th>ชื่อช่วง</th><th>วันที่เริ่ม</th><th>วันที่สิ้นสุด</th><th>เวลาเริ่ม</th><th>เวลาสิ้นสุด</th><th>สถานะ</th><th>เปิด/ปิด</th><th></th></tr></thead><tbody>';
    SCHEDULE.periods.forEach(function (p) {
        var past = p.de < td, cur = p.ds <= td && td <= p.de;
        var stb = past ? '<span class="bdg bdg-no">หมดแล้ว</span>' : cur && p.active ? '<span class="bdg bdg-ok">กำลังเปิด</span>' : p.active ? '<span class="bdg bdg-wait">รอถึงกำหนด</span>' : '<span class="bdg" style="background:#f3f4f6;color:#6b7280;border:1px solid #e5e7eb;">ปิดไว้</span>';
        h += '<tr><td style="font-weight:600;">' + p.label + '</td><td>' + p.ds + '</td><td>' + p.de + '</td><td>' + p.ts + ' น.</td><td>' + p.te + ' น.</td><td>' + stb + '</td><td><label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" ' + (p.active ? 'checked' : '') + ' class="toggle-p-ck" data-id="' + p.id + '" style="width:16px;height:16px;accent-color:var(--navy);"><span style="font-size:12.5px;">' + (p.active ? 'เปิด' : 'ปิด') + '</span></label></td><td><div style="display:flex;gap:5px;"><button class="btn btn-ghost btn-sm edit-sch-btn" data-id="' + p.id + '">✏️</button><button class="btn btn-ghost btn-sm del-sch-btn" data-id="' + p.id + '" style="color:var(--red);">🗑️</button></div></td></tr>';
    });
    w.innerHTML = h + '</tbody></table></div>';
    w.querySelectorAll('.toggle-p-ck').forEach(function (ck) { ck.onchange = function () { var p = SCHEDULE.periods.find(function (x) { return x.id === this.getAttribute('data-id'); }.bind(this)); if (p) { p.active = this.checked; toast(p.active ? '✅ เปิดช่วงนี้แล้ว' : '🔴 ปิดช่วงนี้แล้ว', p.active ? 'ok' : 'err'); renderSch(); } }; });
    w.querySelectorAll('.edit-sch-btn').forEach(function (btn) { btn.onclick = function () { openSE(this.getAttribute('data-id')); }; });
    w.querySelectorAll('.del-sch-btn').forEach(function (btn) { btn.onclick = function () { var pid = this.getAttribute('data-id'); var p = SCHEDULE.periods.find(function (x) { return x.id === pid; }); if (!p || !confirm('ต้องการลบช่วง "' + p.label + '" หรือไม่?')) return; SCHEDULE.periods = SCHEDULE.periods.filter(function (x) { return x.id !== pid; }); renderSch(); toast('ลบช่วงเวลาเรียบร้อย', 'ok'); }; });
}
function openSE(id) {
    SE = id; var p = id ? SCHEDULE.periods.find(function (x) { return x.id === id; }) : null; var td = today();
    var sm = document.getElementById('sch-modal');
    sm.innerHTML = '<div class="overlay" id="se-ov"><div class="modal"><div class="mhead"><div class="mtitle">' + (p ? '✏️ แก้ไขช่วงเวลา' : '➕ เพิ่มช่วงเวลา') + '</div><button class="mclose" id="se-close">✕</button></div><div class="mbody"><div class="fg"><label>ชื่อช่วงเวลา <span class="req">*</span></label><input class="fi" id="se-lb" value="' + (p ? p.label : '') + '" placeholder="เช่น แก้ ม.ส ภาคเรียนที่ 1/68"></div><div class="frow2"><div class="fg"><label>วันที่เริ่มต้น <span class="req">*</span></label><input class="fi" type="date" id="se-ds" value="' + (p ? p.ds : td) + '"></div><div class="fg"><label>วันที่สิ้นสุด <span class="req">*</span></label><input class="fi" type="date" id="se-de" value="' + (p ? p.de : td) + '"></div></div><div class="frow2"><div class="fg"><label>เวลาเริ่มรับคำร้อง <span class="req">*</span></label><input class="fi" type="time" id="se-ts" value="' + (p ? p.ts : '08:00') + '"></div><div class="fg"><label>เวลาหยุดรับคำร้อง <span class="req">*</span></label><input class="fi" type="time" id="se-te" value="' + (p ? p.te : '16:00') + '"></div></div><div class="alert alert-info" style="margin-bottom:0;">📌 นักเรียนส่งคำร้องได้เฉพาะในช่วงที่กำหนด</div></div><div class="mfoot"><button class="btn btn-ghost" id="se-cancel">ยกเลิก</button><button class="btn btn-navy" id="se-save">' + (p ? '💾 บันทึก' : '➕ เพิ่ม') + '</button></div></div></div>';
    document.getElementById('se-close').onclick = function () { closeM('se-ov'); };
    document.getElementById('se-cancel').onclick = function () { closeM('se-ov'); };
    document.getElementById('se-ov').onclick = function (e) { if (e.target === this) closeM('se-ov'); };
    document.getElementById('se-save').onclick = saveSE;
}
function saveSE() {
    var lb = (document.getElementById('se-lb') || {}).value || '';
    var ds = (document.getElementById('se-ds') || {}).value || '';
    var de = (document.getElementById('se-de') || {}).value || '';
    var ts = (document.getElementById('se-ts') || {}).value || '';
    var te = (document.getElementById('se-te') || {}).value || '';
    if (!lb || !ds || !de || !ts || !te) { toast('กรุณากรอกให้ครบทุกช่อง', 'err'); return; }
    if (ds > de) { toast('วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด', 'err'); return; }
    if (ts >= te) { toast('เวลาเริ่มต้องน้อยกว่าเวลาสิ้นสุด', 'err'); return; }
    var btn = document.getElementById('se-save'); btn.textContent = 'กำลังบันทึก...'; btn.disabled = true;
    setTimeout(function () {
        if (SE) { var p = SCHEDULE.periods.find(function (x) { return x.id === SE; }); if (p) { p.label = lb; p.ds = ds; p.de = de; p.ts = ts; p.te = te; } toast('แก้ไขช่วงเวลาเรียบร้อย', 'ok'); }
        else { SCHEDULE.periods.push({ id: uid(), label: lb, ds: ds, de: de, ts: ts, te: te, active: true }); toast('เพิ่มช่วงเวลา "' + lb + '" เรียบร้อย', 'ok'); }
        closeM('se-ov'); renderSch();
    }, 400);
}

// ADMIN ALL MS & APPEALS
function pgAms() {
    var h = '<div class="card"><div class="card-head"><div class="card-title">📋 ม.ส ทั้งหมด (' + MS.length + ' รายการ)</div></div>';
    if (!MS.length) return h + '<div class="empty">ยังไม่มีรายการ</div></div>';
    h += '<div class="tscroll"><table><thead><tr><th>รหัสนักศึกษา</th><th>ชื่อ</th><th>ระดับ/ห้อง</th><th>รหัสวิชา</th><th>ชื่อวิชา</th><th>ครูผู้สอน</th><th>ภาค/ปี</th><th>วันที่</th></tr></thead><tbody>';
    MS.forEach(function (m) { h += '<tr><td><code style="font-size:11.5px;">' + m.sid + '</code></td><td>' + m.sname + '</td><td>' + m.level + ' ' + m.grp + '</td><td>' + m.code + '</td><td>' + m.cname + '</td><td style="font-size:12px;">' + m.teacher + '</td><td>' + m.term + '/' + m.year + '</td><td style="font-size:11.5px;color:var(--muted);">' + m.date + '</td></tr>'; });
    return h + '</tbody></table></div></div>';
}
function pgAap() {
    var h = '<div class="card"><div class="card-head"><div class="card-title">📨 คำร้องทั้งหมด (' + APPEALS.length + ' รายการ)</div></div>';
    if (!APPEALS.length) return h + '<div class="empty">ยังไม่มีคำร้อง</div></div>';
    h += '<div class="tscroll"><table><thead><tr><th>วันที่</th><th>รหัสนักศึกษา</th><th>ชื่อ</th><th>เหตุผล</th><th>สถานะ</th><th>ผู้พิจารณา</th></tr></thead><tbody>';
    APPEALS.forEach(function (a) { h += '<tr><td style="font-size:11.5px;color:var(--muted);">' + a.date + '</td><td><code style="font-size:11.5px;">' + a.sid + '</code></td><td>' + a.sname + '</td><td style="font-size:12.5px;">' + (a.reason || '').slice(0, 60) + '</td><td>' + sb(a.status) + '</td><td style="font-size:12px;color:var(--muted);">' + (a.reviewedBy || '—') + '</td></tr>'; });
    return h + '</tbody></table></div></div>';
}