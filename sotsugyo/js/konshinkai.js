/* ============================================================
 *  凛穏塾 3期生｜懇親会（卒業式 第2部）参加費のお支払いページ
 *  2026-12-24 作成
 *
 *  3期生の方は、ご参加の受付がもう済んでいます。
 *  このページでするのは「お支払い」だけです（お名前の入力などはありません）。
 *  カードと銀行振込をお選びいただけます。振込の流れは、サロン生の受付ページと同じです。
 *
 *  ★日時・会場は js/config.js の PARTS.part2 を読みます（卒業式の受付ページと同じ場所）。
 *  ★お支払いの期限は GAS側が正です（スプレッドシート【3期生懇親会】タブの「受付締切」）。
 *  ★金額は画面に出す文字でしかありません。実際の決済額はプロライン（Stripe）の商品で決まります。
 *
 *  確認のときに便利なもの（URLのうしろに足します）
 *    ?mock=1            … GASにつながず、画面だけ見られます
 *    &paid=1            … お支払いが済んだ方の画面（決済済み・当日のご案内）
 *    &bank=1            … お振込をお待ちしている方の画面（&reported=1 で「振り込みました」のあと）
 *    &unbank=reported   … 「お支払い方法を変える」が通らないときの画面
 *    &phase=closed      … 受付を終えたあとの画面
 *    &close=1月12日（火）23:59 … 期限の表示を好きな文字にします（&close=none で期限なし）
 * ========================================================== */

'use strict';

/* ---- このページだけの設定 --------------------------------- */

var K3 = {
  // プロラインの決済ページ【凛穏塾３期生懇親会参加費】。末尾に ?uid= を自動で付けます
  pay: 'https://mka0tn6z.autosns.app/pd/I9uQISiXvd',

  // 画面に出す金額（実際の決済額はプロラインの商品が正です）
  price: 8000,

  title: '凛穏塾 3期生 懇親会',

  // 冒頭のごあいさつ（1要素＝1段落。途中で改行したいところには \n を入れます）
  lead: [
    '懇親会へのご参加のお返事をいただき、\nありがとうございます。',
    'お支払いは、こちらで承ります。'
  ],

  // ボタンの下に小さく添える一言。空なら出ません
  other_pay: '',

  // 受付を終えたあと、まだお支払いでない方に出す言葉
  closed_note: 'お支払いの受付は終了しました。まだお済みでない方は、凛穏塾の公式LINEへご連絡ください。',

  // お支払いが済んだ方への一言（1要素＝1段落）
  paid_lead: [
    'お支払いありがとうございました。',
    '当日お会いできますことを、\n楽しみにしております。'
  ],

  /* お取り消しについて
   *   卒業式の受付ページ（サロン生向け）と同じ決まりを、3期生の方向けに言い直したものです。
   *   あちらは「12月25日までのお取り消しは返金」ですが、こちらのお支払いは1月なので、
   *   その日付を過ぎたあとの決まりだけを書いています。
   *   ★tokusho.html の「キャンセル・返金について」と食い違わないようにしてください。 */
  cancel: [
    '会場・お料理の手配が確定しておりますため、お支払い後のお取り消し・ご返金はいたしかねます。',
    '当日ご欠席の場合も、ご返金・ご振替はいたしかねます。',
    '主催者側の都合により中止・延期となった場合は、決済手数料を含む全額をご返金いたします。',
    'ご相談は、凛穏塾の公式LINEへご連絡ください。'
  ],

  // お支払いのあと、戻ってこられたときの確かめ直し（ミリ秒）
  poll: 15000
};

var Q = new URLSearchParams(location.search);
var ST = { uid: '', name: '', paid: false, waiting: null, bank_days: 5, phase: 'open', clicked: false, timer: null };

/* ============================================================
 *  入口
 * ========================================================== */

document.addEventListener('DOMContentLoaded', function () {
  initFontSize();
  paintStatic();

  ST.uid  = pickUid();
  ST.name = pickName();

  // 公式LINEのボタン以外から開かれたとき（?uid= が無いとき）は、ご案内だけ出します
  if (CONFIG.REQUIRE_UID && !ST.uid && Q.get('mock') !== '1') {
    return showScreen('screen-nouid');
  }

  load();
});

/** プロラインが置きかえなかった文字（[[uid]] や %%snsname%% のまま）は、無いものとして扱います */
function clean(v) {
  v = s(v);
  if (!v || v.indexOf('[[') >= 0 || v.indexOf('%%') >= 0) return '';
  return v;
}

/** ?uid= を拾って覚えます。卒業式の受付ページと同じ覚え方です */
function pickUid() {
  var q = clean(Q.get('uid'));
  if (q) {
    try { localStorage.setItem(CONFIG.UID_KEY, q); } catch (ignore) {}
    return q;
  }
  try { return s(localStorage.getItem(CONFIG.UID_KEY)); } catch (ignore) { return ''; }
}

/** LINEの友だち名（?name=%%snsname%%）。スプレッドシートに残すためだけに使います */
function pickName() {
  return clean(Q.get('name') || Q.get('snsname')).slice(0, 60);
}

async function load() {
  showLoading(true);
  try {
    var r = await api('k3_state', { uid: ST.uid, name: ST.name });
    if (!r || !r.ok) throw new Error(r && r.error ? r.error : 'k3_state');
    take(r);
    byId('foot-ver').textContent = r.version || '';
    paint();
  } catch (err) {
    console.error(err);
    showScreen('screen-error');
  }
}

function take(r) {
  ST.paid  = !!r.paid;
  ST.waiting = r.waiting || null;
  if (r.bank_days) ST.bank_days = Number(r.bank_days);
  ST.phase = r.phase === 'closed' ? 'closed' : 'open';
  ST.close_label = s(r.close_label);
  if (r.price) ST.price = Number(r.price);
}

/* ============================================================
 *  画面を描く
 * ========================================================== */

/** config だけで決まるところ（通信の前に出してしまう） */
function paintStatic() {
  var p = CONFIG.PARTS.part2;
  var ev = CONFIG.EVENT;

  byId('k-title').textContent = K3.title;
  byId('k-date').textContent  = ev.date + '　' + (p.time || '');

  byId('k-lead').innerHTML = (K3.lead || []).map(function (t) {
    return '<p class="donelead">' + esc(t).replace(/\n/g, '<br>') + '</p>';
  }).join('');

  byId('k-info').innerHTML =
    '<div><dt>日時</dt><dd>' + esc(ev.date) + '</dd></div>' +
    '<div><dt>時間</dt><dd>' + esc(p.time || '—') +
      (p.reception ? '<small>' + esc(p.reception) + '</small>' : '') + '</dd></div>' +
    '<div><dt>会場</dt><dd>' + esc(p.venue.name) +
      '<small>' + esc(p.venue.address) + (p.venue.note ? '　' + esc(p.venue.note) : '') +
      '　' + mapLink(p.venue) + '</small></dd></div>';

  var c = byId('k-cancel');
  c.innerHTML = (K3.cancel || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
  byId('k-cancel-card').hidden = !(K3.cancel || []).length;

  var op = byId('k-other-pay');
  op.textContent = K3.other_pay || '';
  op.hidden = !K3.other_pay;

  var L = CONFIG.LINKS || {};
  linkOrHide(byId('link-tokusho'), L.tokusho);
  linkOrHide(byId('link-privacy'), L.privacy);
}

function paint() {
  if (ST.paid) {
    paintPaid();
    stopPoll();
    return showScreen('screen-paid');
  }

  // お振込をお待ちしている方には、振込先をもう一度お見せします
  if (ST.waiting) {
    paintBank(ST.waiting);
    return showScreen('screen-bank');
  }

  byId('k-plan').innerHTML =
    '<div class="plan__head"><div class="plan__name">懇親会 参加費</div></div>' +
    '<div class="plan__price">' + esc(yen(ST.price || K3.price)) +
      '<span class="plan__tax">（税込）</span></div>' +
    '<p class="plan__note">お一人さま</p>';

  var closed = ST.phase === 'closed';
  byId('k-open').hidden   = closed;
  byId('k-closed').hidden = !closed;
  byId('k-closed-note').textContent = K3.closed_note;

  var due = byId('k-due');
  due.hidden = !ST.close_label;
  byId('k-due-text').textContent = ST.close_label || '';

  // 決済ページへ。?uid= は【このページが】足します（GitHub Pages では [[uid]] は置きかわらないため）
  ST.pay_url = K3.pay + (K3.pay.indexOf('?') >= 0 ? '&' : '?') + 'uid=' + encodeURIComponent(ST.uid);
  byId('k-reopen').href = ST.pay_url;

  // お支払い方法（サロン生の受付ページと同じ見た目のボタンです）
  byId('k-payopts').innerHTML =
    '<button type="button" class="payopt payopt--cta payopt--card" data-method="card">' +
      '<span class="payopt__body">' +
        '<span class="payopt__top"><span class="payopt__label">CARD</span></span>' +
        '<span class="payopt__title">クレジットカードでお支払い</span>' +
        '<span class="payopt__desc">決済ページが開きます。その場でお支払いが完了します</span>' +
      '</span>' +
      '<span class="payopt__arrow" aria-hidden="true">→</span>' +
    '</button>' +
    '<button type="button" class="payopt payopt--cta payopt--bank" data-method="bank">' +
      '<span class="payopt__body">' +
        '<span class="payopt__top"><span class="payopt__label">BANK</span></span>' +
        '<span class="payopt__title">銀行振込でお支払い</span>' +
        '<span class="payopt__desc">振込先と期限（お選びになってから' + ST.bank_days +
          '日）を次の画面でご案内します</span>' +
      '</span>' +
      '<span class="payopt__arrow" aria-hidden="true">→</span>' +
    '</button>';

  showScreen('screen-pay');
}

function paintPaid() {
  var p = CONFIG.PARTS.part2;

  byId('k-paid-lead').innerHTML = (K3.paid_lead || []).map(function (t) {
    return '<p class="donelead">' + esc(t).replace(/\n/g, '<br>') + '</p>';
  }).join('');

  byId('k-paid-part').innerHTML =
    '<div class="daypart">' +
      '<div class="daypart__name">懇親会</div>' +
      '<dl class="info">' +
        '<div><dt>日時</dt><dd>' + esc(CONFIG.EVENT.date) + '　' + esc(p.time || '') +
          (p.reception ? '<small>' + esc(p.reception) + '</small>' : '') + '</dd></div>' +
        '<div><dt>会場</dt><dd>' + esc(p.venue.name) +
          '<small>' + esc(p.venue.address) + (p.venue.note ? '　' + esc(p.venue.note) : '') +
          '　' + mapLink(p.venue) + '</small></dd></div>' +
      '</dl>' +
    '</div>';

  var cal = byId('k-paid-cal');
  if ((CONFIG.CALENDAR || {}).enabled) {
    cal.innerHTML = '<a class="btn btn--ghost" href="calendar.html?part=part2" ' +
      'target="_blank" rel="noopener">カレンダーに登録する</a>';
  } else {
    cal.innerHTML = '';
  }
}

/* ============================================================
 *  お支払いのあと、このページに戻ってこられたときの確かめ直し
 *   決済ページは別の画面で開きます。戻ってこられたら、黙って状況を聞き直して、
 *   お支払いが済んでいれば「当日のご案内」に切りかえます。
 * ========================================================== */

document.addEventListener('click', function (e) {
  var t = e.target.closest ? e.target : null;
  if (!t) return;

  var opt = t.closest('#k-payopts [data-method]');
  if (opt) {
    if (opt.getAttribute('data-method') === 'bank') return pickBank(opt);
    // カード。決済ページを別の画面で開きます
    byId('k-card-after').hidden = false;
    ST.clicked = true;
    startPoll();
    window.open(ST.pay_url, '_blank', 'noopener');
    return;
  }
  if (t.closest('#k-reopen')) { ST.clicked = true; startPoll(); return; }
  if (t.closest('#k-btn-repick')) return repick(t.closest('#k-btn-repick'));
});

document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && ST.clicked && !ST.paid) recheck();
});

function startPoll() {
  if (ST.timer || !(K3.poll > 0)) return;
  var n = 0;
  ST.timer = setInterval(function () {
    n++;
    if (n > 40) return stopPoll();          // 10分ほどでやめます
    if (document.visibilityState === 'visible') recheck();
  }, K3.poll);
}

function stopPoll() {
  if (ST.timer) { clearInterval(ST.timer); ST.timer = null; }
}

async function recheck() {
  try {
    var r = await api('k3_state', { uid: ST.uid, name: ST.name, quiet: '1' });
    if (!r || !r.ok) return;
    var was = ST.paid;
    take(r);
    if (ST.paid && !was) paint();
  } catch (ignore) {}
}

/* ============================================================
 *  銀行振込（サロン生の受付ページと同じ流れです）
 *    えらぶ → 振込先と期限 →「振り込みました」のお知らせ → 運営が入金を確認 → LINE
 * ========================================================== */

function payError(msg) {
  var el = byId('k-pay-error');
  el.textContent = msg || '';
  el.hidden = !msg;
}

/** 銀行振込をえらばれた → 振込先と期限をいただいて、ご案内の画面へ */
async function pickBank(btn) {
  payError('');
  busy(btn, true);
  try {
    var r = await api('k3_bank', { uid: ST.uid, name: ST.name });
    if (r && r.ok && r.already) return load();          // もうお支払い済みの方
    if (r && r.error === 'closed') { ST.phase = 'closed'; return paint(); }
    if (!r || !r.ok) return payError('うまく進めませんでした。少し経ってから、もう一度お押しください。');
    ST.waiting = { deadline: r.deadline, reported: !!r.reported, bank: r.bank };
    paintBank(ST.waiting);
    showScreen('screen-bank');
  } catch (err) {
    console.error(err);
    payError('通信がうまくいきませんでした。少し経ってから、もう一度お押しください。');
  } finally {
    busy(btn, false);
  }
}

function paintBank(w) {
  byId('k-bank-picked').innerHTML =
    '<span class="picked__name">懇親会 参加費</span>' +
    '<span class="picked__price">' + esc(yen(ST.price || K3.price)) + '<span>（税込）</span></span>';
  byId('k-bank-due').textContent = w.deadline || '';

  var b = w.bank || {};
  byId('k-bank-info').innerHTML =
    '<div><dt>金融機関</dt><dd>' + esc(b.bank || '') +
      (b.bank_old ? '<span class="bank__old">' + esc(b.bank_old) + '</span>' : '') + '</dd></div>' +
    '<div><dt>支店</dt><dd>' + esc(b.branch || '') + '</dd></div>' +
    '<div><dt>種別</dt><dd>' + esc(b.type || '') + '</dd></div>' +
    '<div><dt>口座番号</dt><dd>' + esc(b.number || '') + '</dd></div>' +
    '<div><dt>口座名義</dt><dd>' + esc(b.holder || '') + '</dd></div>';
  byId('k-bank-note').textContent = b.note || '';

  // 「振り込みました」をいただいたあとは、入力欄をしまいます
  byId('k-bank-todo').hidden     = !!w.reported;
  byId('k-bank-reported').hidden = !w.reported;
  byId('k-repick-error').hidden  = true;

  // お振込日は、今日より先の日を選べないようにします
  byId('k-paidon').max = todayYmd();
}

/** 今日の日付（YYYY-MM-DD・お使いの端末の日付） */
function todayYmd() {
  var d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

function bankError(msg) {
  var el = byId('k-bank-error');
  el.textContent = msg || '';
  el.hidden = !msg;
}

/** 「振り込みましたとお知らせする」 */
document.addEventListener('submit', async function (e) {
  if (!e.target || e.target.id !== 'k-form-bank') return;
  e.preventDefault();
  var btn = byId('k-btn-report');

  // 先の日付＝まだお振込前。いちど送ると送り直せないので、ここで止めます
  var pd = s(byId('k-paidon').value);
  if (pd && pd > todayYmd()) {
    return bankError('お振込日が、今日より先の日付になっています。'
      + 'お知らせは、お振込がお済みになってからお願いいたします。');
  }
  bankError('');
  busy(btn, true);
  try {
    var r = await api('k3_bank_report', {
      uid: ST.uid, holder: s(byId('k-holder').value), paid_on: pd
    });
    if (!r || !r.ok) return bankError('うまくお送りできませんでした。少し経ってから、もう一度お押しください。');
    if (ST.waiting) ST.waiting.reported = true;
    showScreen('screen-bank-done');
  } catch (err) {
    console.error(err);
    bankError('通信がうまくいきませんでした。');
  } finally {
    busy(btn, false);
  }
});

/** 「お支払い方法を変える」。振込をやめて、えらび直しの画面にもどります */
async function repick(btn) {
  var el = byId('k-repick-error');
  el.hidden = true;
  busy(btn, true);
  try {
    var r = await api('k3_unbank', { uid: ST.uid });
    if (r && r.ok) { ST.waiting = null; return paint(); }
    el.textContent = (r && r.error === 'reported')
      ? '「振り込みました」のお知らせをいただいているため、こちらからは変えられません。お手数ですが、凛穏塾の公式LINEへご連絡ください。'
      : (r && r.error === 'already')
        ? 'すでにお支払いを確認しております。画面をひらき直してご確認ください。'
        : 'うまく進めませんでした。少し経ってから、もう一度お押しください。';
    el.hidden = false;
  } catch (err) {
    console.error(err);
    el.textContent = '通信がうまくいきませんでした。';
    el.hidden = false;
  } finally {
    busy(btn, false);
  }
}

/* ============================================================
 *  GASとのやりとり（卒業式の受付ページと同じGAS・同じ合い言葉です）
 * ========================================================== */

async function api(action, body) {
  if (Q.get('mock') === '1') return mockApi(action, body);

  var payload = Object.assign({ action: action, token: CONFIG.TOKEN }, body || {});
  var lastError = null;

  for (var i = 0; i <= CONFIG.RETRY_COUNT; i++) {
    if (i > 0) await sleep(CONFIG.RETRY_WAIT * i);
    try {
      var res = await fetch(CONFIG.GAS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      if (res.ok) return res.json();
      if ([404, 429, 500, 502, 503, 504].indexOf(res.status) === -1) {
        throw new Error('通信に失敗しました（' + res.status + '）');
      }
      lastError = new Error('通信に失敗しました（' + res.status + '）');
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('通信に失敗しました');
}

/** ?mock=1 のとき。GASにつながずに画面だけ見られます */
function mockApi(action) {
  var bank = { bank: '◯◯銀行', branch: '◯◯支店', type: '普通', number: '0000000', holder: 'カ）◯◯',
               note: '恐れ入りますが、振込手数料はご負担ください。' };
  if (action === 'k3_state') {
    var close = Q.get('close');
    return Promise.resolve({
      ok: true, version: 'mock',
      phase: Q.get('phase') === 'closed' ? 'closed' : 'open',
      close_label: close === 'none' ? '' : (close || '1月12日（火）23:59'),
      paid: Q.get('paid') === '1',
      waiting: Q.get('bank') === '1'
        ? { deadline: '（確認用の表示です）', reported: Q.get('reported') === '1', bank: bank } : null,
      price: K3.price, bank_days: 5
    });
  }
  if (action === 'k3_bank') {
    return Promise.resolve({ ok: true, price: K3.price, bank: bank, deadline: '（確認用の表示です）', reported: false });
  }
  if (action === 'k3_bank_report') return Promise.resolve({ ok: true });
  if (action === 'k3_unbank') {
    var u = (Q.get('unbank') || '').toLowerCase();
    if (u === 'reported' || u === 'already') return Promise.resolve({ ok: false, error: u });
    return Promise.resolve({ ok: true });
  }
  return Promise.resolve({ ok: false, error: 'mock' });
}

/* ============================================================
 *  こまごましたもの
 * ========================================================== */

function byId(id) { return document.getElementById(id); }

function s(v) { return (v === null || v === undefined) ? '' : String(v).trim(); }

function esc(v) {
  return s(v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function yen(n) { return '¥' + Number(n || 0).toLocaleString('ja-JP'); }

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function busy(btn, on) {
  if (!btn) return;
  btn.disabled = !!on;
  btn.classList.toggle('is-busy', !!on);
  var wb = byId('waitbar');
  if (wb) wb.classList.toggle('is-on', !!on);
}

function linkOrHide(el, url) {
  if (!el) return;
  if (url) el.href = url; else el.hidden = true;
}

/** config に map: があればそれを、無ければ会場名＋住所から作ります */
function mapUrl(v) {
  if (!v) return '';
  if (v.map) return v.map;
  var q = (s(v.name) + ' ' + s(v.address)).trim();
  return q ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q) : '';
}

function mapLink(v) {
  var u = mapUrl(v);
  return u ? '<a class="maplink" href="' + esc(u) + '" target="_blank" rel="noopener">地図を見る</a>' : '';
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(function (el) { el.classList.remove('is-active'); });
  var el = byId(id);
  if (el) el.classList.add('is-active');
  showLoading(false);
  window.scrollTo(0, 0);
  initFade();
}

function showLoading(on) {
  var el = byId('loading');
  if (el) el.hidden = !on;
}

/** 文字サイズ（中・大）。卒業式の受付ページと同じ覚え方です */
function initFontSize() {
  var KEY = CONFIG.UID_KEY + '_fs';
  var set = function (v) {
    document.documentElement.setAttribute('data-fs', v);
    document.querySelectorAll('.fontsize button[data-fs]').forEach(function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-fs') === v);
    });
    try { localStorage.setItem(KEY, v); } catch (ignore) {}
  };
  document.querySelectorAll('.fontsize button[data-fs]').forEach(function (b) {
    b.addEventListener('click', function () { set(b.getAttribute('data-fs')); });
  });
  var saved = 'normal';
  try { saved = localStorage.getItem(KEY) || 'normal'; } catch (ignore) {}
  set(saved);
}

/** スクロールでふわっと出す（卒業式の受付ページと同じ考え方。位置を自分でも見ます） */
function initFade() {
  var list = [].slice.call(document.querySelectorAll('[data-fade]:not(.is-in)'));
  if (!list.length) return;

  var sweep = function () {
    var line = (window.innerHeight || 0) * 0.92;
    list = list.filter(function (el) {
      var r = el.getBoundingClientRect();
      if (!r.height) return true;                 // まだ画面に出ていないものは待ちます
      if (r.top < line) { el.classList.add('is-in'); return false; }
      return true;
    });
  };
  var onScroll = function () { setTimeout(sweep, 16); };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  document.addEventListener('visibilitychange', onScroll);

  sweep();
  setTimeout(sweep, 200);
  setTimeout(sweep, 900);
}
