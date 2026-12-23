'use strict';
/* 画面: さがす = 今日の全身写真(きょうの1枚)+ふだんの特徴+接し方を全画面で見せる/2つの手順を1画面1ステップ
   ・保存キー person.v1 = { feat, appr, contact } / today.v1 は parts.js と共用(ホームでも撮れる)
   ・見せる画面と手順は漢字・大きな文字(相手が読む)。操作文言はひらがな主体(家族が読む)
   ・警察(110)と緊急連絡先は tel: リンクの発信ボタン(もしもカードの方式)
   ・「見つかる」「防げる」と書かない。「迷ったら早めに110番」の一般案内にとどめ、判断は指示しない */
(function(){
  var KEY = 'person.v1';
  var P = function(){ return window.POUCH_PARTS; };

  function loadPerson(api){ return P().cleanData(KEY, api.load(KEY, null)); }
  /* 連絡先の文から電話番号を最大3つ取り出す([{ tel:'09012345678', label:'090-1234-5678' }])。もしもカードと同じ作り。
     🔴間違った番号に発信しないことが最優先。あやしいものは番号にしない(出さないほうが安全)。
     ・全角の数字・ハイフン・長音符・プラス・括弧を先に半角へそろえる・改行をまたがない
     ・1つの番号は 国内 10〜11桁 / + 始まり 8〜15桁。それを超えてつながりそうなら分ける(2つの番号が空白1つで並んでも別)
     ・〒のあとの郵便番号・「内線」「ext」のあとの番号・10桁未満は番号にしない */
  /* 時刻・時間帯・「2番」などの書きそえを区切りに変える(番号の数字につながって別の番号になるのを防ぐ・2026-12-23) */
  function cutNotes(line){
    return line
      .replace(/(^|[^\d])([01]?\d|2[0-4])\s*:\s*([0-5]\d)(?!\d)/g, function(m, pre, h, mi, at, all){
        // 「1:03-1234-5678」の 03 は市外局番なので消さない
        return /^(03|04|06)$/.test(mi) && /^[\s\-(.)]*\d{4}/.test(all.slice(at + m.length)) ? m : pre + '|';
      })
      .replace(/(^|[^\d\-])\d{1,2}\s*[-~〜]\s*\d{1,2}(?=\s*(?:[時时点點시h]|Uhr|am\b|pm\b))/gi, '$1|')
      .replace(/(^|[^\d\-])\d{1,2}(?=\s*(?:[時时点點시番號号階歳才月日分]|h\b|hrs?\b|hours?\b|Uhr|a\.?m\b|p\.?m\b))/gi, '$1|')
      .replace(/([\s(])(\d{1,2})\s*[-~〜]\s*(\d{1,2})(?=\s*(?:$|[^\d\-\s]))/g, function(m, pre, a, b){
        return (+a >= 6 && +a <= 13 && +b >= 12 && +b <= 24) ? pre + '|' : m;
      });
  }
  /* 国番号のうしろの番号の長さが決まっている国だけ(国番号こみの上限) */
  var CC_MAX = { '1':11, '33':11, '44':12, '82':12, '86':13 };
  function ccCap(d){
    if(d.indexOf('81') === 0) return /^81(?:[5789]0|20)/.test(d) ? 12 : (d.length >= 4 ? 11 : 12);
    for(var c in CC_MAX) if(d.indexOf(c) === 0) return CC_MAX[c];
    return 15;
  }
  function extractPhones(text){
    var s = String(text == null ? '' : text);
    try{ s = s.normalize('NFKC'); }catch(_){}
    s = s.replace(/[\u30fc\u2010-\u2015\u2212]/g, '-').replace(/(\+\d{1,3}[\s\-]*)\(0\)/g, '$1');
    var out = [];
    s.split(/[\r\n\u2028\u2029]+/).forEach(function(raw){
      var line = cutNotes(raw), re = /\+?\(?\d[\d\-().\s]*/g, m;
      while((m = re.exec(line))){
        var ctx = line.slice(Math.max(0, m.index - 12), m.index);
        var plus = m[0].charAt(0) === '+';
        // 〒の無い郵便番号「150-0002 03-1234-5678」: 先頭の 3桁-4桁 のすぐ後に 0 で始まる番号が続くときは捨てる
        var body = plus ? m[0] : m[0].replace(/^\d{3}-\d{4}(?=\s+\(?0\d)/, '');
        var groups = [], seps = [], gr = /\d+/g, g1, end = 0;
        while((g1 = gr.exec(body))){ groups.push(g1[0]); seps.push(body.slice(end, g1.index)); end = g1.index + g1[0].length; }
        var drop = 0;
        if(/(内線|\bext\.?|\bextension|\bx)\s*[:：]?\s*$/i.test(ctx)) drop = 1;                                   // 内線の番号
        else if(/(〒|郵便番号)\s*[:：]?\s*$/.test(ctx) && body === m[0]){                                          // 郵便番号
          if(groups.length > 1 && groups[0].length === 3 && groups[1].length === 4) drop = 2;
          else if(groups.length && groups[0].length === 7) drop = 1;
        }
        groups = groups.slice(drop); seps = seps.slice(drop);
        var acc = null, nums = [];
        groups.forEach(function(g, i){
          if(acc){
            // 国番号のすぐあとの 0 は取る(+81 090… → +8190…)
            if(acc.plus && acc.g.length === 1 && /^(81|82|44|33|49|86)$/.test(acc.d) && /^0\d/.test(g)) g = g.slice(1);
            var next = acc.d + g;
            var cap = acc.plus ? ccCap(next) : ((next.length >= 3 && next.charAt(0) === '0' && !/^0[5789]0/.test(next)) ? 10 : 11);
            // 0以外で始まる並びのあとに 0 で始まる塊が来たら別の番号(日付や郵便番号のあとの電話番号を巻き込まない)
            var fresh = !acc.plus && acc.d.charAt(0) !== '0' && g.length >= 2 && g.charAt(0) === '0';
            // もう番号として足りている所に、かっこ書きや 1〜2桁の数字が続いたら書きそえ
            var note = (acc.plus && acc.d.length >= 8 && seps[i].indexOf('(') >= 0) ||
                       (!acc.plus && acc.d.charAt(0) !== '0' && acc.d.length >= 10 && g.length <= 2);
            if(next.length <= cap && !fresh && !note){ acc.d = next; acc.g.push(g); return; }
            nums.push(acc);
          }
          acc = { d: g, g: [g], plus: plus && i === 0 && !drop };
        });
        if(acc) nums.push(acc);
        nums.forEach(function(n){
          if(n.plus && /^810\d/.test(n.d)){ n.d = '81' + n.d.slice(3); if(n.g.length === 1) n.g = [n.d]; }
          var len = n.d.length;
          if(n.plus ? (len < 8 || len > ccCap(n.d) || (n.d.indexOf('81') === 0 && len !== ccCap(n.d))) : (len < 10 || len > 11 || /^00/.test(n.d))) return;
          var tel = (n.plus ? '+' : '') + n.d;
          if(!out.some(function(o){ return o.tel === tel; })) out.push({ tel: tel, label: (n.plus ? '+' : '') + n.g.join('-') });
        });
      }
    });
    return out.slice(0, 3);
  }

  /* 見せる(全画面・白地・漢字) */
  function openShow(api){
    var T = api.T;
    var p = loadPerson(api), today = P().loadToday(api);
    var blocks = [];
    /* 前の日に撮った写真は「今日の服装」と書かず、撮った日を出す */
    if(today) blocks.push({ label: P().isTodayFresh(today) ? (T('screen.search.showToday') + ' ' + today.date) : P().fmt(T('screen.search.showTodayOld'), { d: today.date }), img: today.img });
    else blocks.push({ label: T('screen.search.showToday'), value: T('screen.search.showTodayNone') });
    if(p.feat) blocks.push({ label: T('screen.search.showFeat'), value: p.feat });
    if(p.appr) blocks.push({ label: T('screen.search.showAppr'), value: p.appr });
    if(p.contact){
      blocks.push({ label: T('screen.search.showContact'), value: p.contact, tels: extractPhones(p.contact), telLabel: '📞 ' + T('screen.search.call') });   // 見つかった番号ごとにボタン(最大3つ)
    }
    P().openShow(api, { title: T('screen.search.showTitle'), blocks: blocks, note: T('common.parts.showHint') });
  }

  /* 行方不明者届の案内(手順の注記の下・pouch-11 案2 = 全国の規則 + 各都道府県警察の入口)
     ・出典URLと確認日は README に記録(2026-09-29 に WebFetch で開けて中身が合うことを確認)。
       規則 第6条: 受理するのは行方不明となった時の住所・居所を管轄する警察署長(遠隔地などは行方不明となった場所・届け出る人の住所の警察署長も)
     ・手続きの細部(必要書類など)は書かない。そよぎは政府機関・警察を代表しない(免責)
     ・リンクは別タブ(target=_blank rel=noopener)。操作ではなく外部ページへの移動なので Tap ではなく素の <a>(tel: と同じ) */
  var MISSING_LINKS = [
    { key:'screen.search.missingLaw',  url:'https://laws.e-gov.go.jp/law/421M60400000013' },
    { key:'screen.search.missingPref', url:'https://www.npa.go.jp/link/prefectural.html' }
  ];
  function missingInfo(api){
    var T = api.T;
    var box = api.el('div', 'missing-info');
    box.appendChild(api.el('p', 'missing-text', T('screen.search.missingText')));
    MISSING_LINKS.forEach(function(l){
      var a = api.el('a', 'ext-link', '🔗 ' + T(l.key));
      a.href = l.url; a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener');
      box.appendChild(a);
    });
    box.appendChild(api.el('p', 'hint missing-src', T('screen.search.missingSrc')));
    return box;
  }

  /* 電話で伝える用(2026-11-11): 動転した家族が、110番のときに「ふだんの特徴」を上から順に声に出して伝えられるよう、
     特徴欄の中身だけを大きな字で1画面に出す。読み上げ(端末の声)もできる。名前・年齢・服装・最後に見た場所と時刻は、特徴欄に書いてあれば そのまま出る */
  function openSay(api){
    var T = api.T, p = loadPerson(api);
    var ov = P().overlay(api, 'show-white show-ov say-ov');
    ov.appendChild(api.el('div', 'show-head', T('screen.search.sayTitle')));
    var blk = api.el('div', 'show-block');
    if(p.feat){
      blk.appendChild(api.el('div', 'show-label', T('screen.search.showFeat')));
      blk.appendChild(api.el('div', 'show-value' + (String(p.feat).length > 40 ? ' long' : ''), p.feat));
    } else {
      blk.appendChild(api.el('p', 'hint say-empty', T('screen.search.sayEmpty')));
    }
    ov.appendChild(blk);
    if(p.feat && api.canSpeak && api.canSpeak()){
      var row = api.el('div', 'btn-row say-row');
      var jp = /[\u3040-\u30ff]/.test(p.feat) || (api.lang !== 'zh' && /[\u3400-\u9fff]/.test(p.feat));   // 日本語で書いてあれば、画面のことばが英語などでも日本語の声で読む
      row.appendChild(P().btn(api, 'btn primary say-read', '🔊 ' + T('screen.search.sayRead'), function(){ api.speak(p.feat, jp ? { lang: 'ja' } : undefined); }));
      row.appendChild(P().btn(api, 'btn say-stop', '■ ' + T('screen.search.sayStop'), function(){ api.stopSpeak(); }));
      ov.appendChild(row);
    }
    P().closeBtn(api, ov, undefined, function(){ api.stopSpeak(); });
    return ov;
  }

  /* 手順の文が「この画面の写真を見せます」と言う段(昼1枚目・夜4枚目)には、見せる画面を重ねて開くボタンを出す */
  function openStepsDay(api){
    var T = api.T;
    P().openSteps(api, { title: T('screen.search.stepsDayTitle'), steps: T('screen.search.stepsDay'),
      tel: { 3:'110' }, telLabel: '📞 ' + T('screen.search.call110'),
      show: { 0:true }, showLabel: '📣 ' + T('screen.search.show'), onShow: function(){ openShow(api); },
      say: { 3:true }, sayLabel: '🗣 ' + T('screen.search.sayBtn'), onSay: function(){ openSay(api); },
      note: T('screen.search.stepsNote'), after: function(){ return missingInfo(api); } });
  }
  function openStepsNight(api){
    var T = api.T;
    P().openSteps(api, { title: T('screen.search.stepsNightTitle'), steps: T('screen.search.stepsNight'),
      tel: { 2:'110', 3:'110' }, telLabel: '📞 ' + T('screen.search.call110'),
      show: { 3:true }, showLabel: '📣 ' + T('screen.search.show'), onShow: function(){ openShow(api); },
      say: { 2:true }, sayLabel: '🗣 ' + T('screen.search.sayBtn'), onSay: function(){ openSay(api); },
      note: T('screen.search.stepsNote'), after: function(){ return missingInfo(api); } });
  }

  window.SCREENS.register('search', {
    render: function(c, api){
      var T = api.T;
      var p = loadPerson(api);
      var today = P().loadToday(api);
      c.appendChild(api.el('h1', 'scr-title', '🔍 ' + T('screen.search.title')));
      c.appendChild(api.el('p', 'hint', T('screen.search.hint')));

      /* 見せる・手順(いちばん上=考える余裕のない瞬間に押す) */
      var show = api.el('button', 'big-btn primary wide'); show.type = 'button'; show.setAttribute('id', 'search-show');
      show.appendChild(api.el('span', 'ico', '📣'));
      show.appendChild(api.el('span', 'lbl', T('screen.search.show')));
      api.Tap.bind(show, function(){ openShow(api); });
      c.appendChild(show);
      var srow = api.el('div', 'btn-row steps-row');
      var sd = P().btn(api, 'btn', '☀ ' + T('screen.search.stepsDayBtn'), function(){ openStepsDay(api); }); sd.setAttribute('id', 'search-steps-day');
      var sn = P().btn(api, 'btn', '🌙 ' + T('screen.search.stepsNightBtn'), function(){ openStepsNight(api); }); sn.setAttribute('id', 'search-steps-night');
      srow.appendChild(sd); srow.appendChild(sn);
      c.appendChild(srow);

      /* きょうの1枚 */
      var card = api.el('div', 'card today-card');
      card.appendChild(api.el('h2', 'sec-h today-h', '📷 ' + T('screen.search.todayH')));
      if(today){
        var im = api.el('img', 'today-img'); im.src = today.img; im.alt = '';
        card.appendChild(im);
        card.appendChild(api.el('p', 'today-date', today.date));
        if(!P().isTodayFresh(today)) card.appendChild(api.el('p', 'note today-old', T('common.parts.todayOld')));
        /* 探している最中の押し間違いで いちばん大事な写真を失わないよう、ほかの「けす」と同じく はい/いいえ を挟む */
        var hb = P().btn(api, 'btn wide', '🏠 ' + T('screen.search.home'), function(){
          P().confirmDel(api, function(){ P().clearToday(api); api.toast(T('screen.search.homeDone')); api.go('search'); });
        });
        hb.setAttribute('id', 'search-home');
        card.appendChild(hb);
      } else {
        card.appendChild(api.el('p', 'hint', T('screen.search.todayNone')));
        var tb = P().btn(api, 'btn primary wide', '📷 ' + T('screen.search.todayTake'), function(){ P().takeToday(api, function(){ api.go('search'); }); });
        tb.setAttribute('id', 'search-take');
        card.appendChild(tb);
      }
      c.appendChild(card);

      /* ふだんの特徴・接し方・連絡先
         ・書いたそばから静かに自動保存(ほぞんするの押し忘れで、見せる画面に出ない・画面を移ると消える、を防ぐ)。
           「ほぞんする」は保存できた実感のため残す(もしもカードと同じ) */
      var fe, ap, ct;
      function collect(){ return { feat: String(fe.value || '').trim(), appr: String(ap.value || '').trim(), contact: String(ct.value || '').trim() }; }
      /* 戻るボタン(Play版): 保存できたら書きかけなし(確かめを出さない)。いっぱいで保存できなかったときだけ、戻るで確かめが出る */
      /* 自動保存が失敗したら(容量いっぱい)、その場で「いっぱいで ほぞんできません」を1回だけ出す(1文字ごとに出さない)。
         保存できたら次の失敗でまた1回出す(2026-10-30・見せる画面に出ないまま気づかないのを防ぐ) */
      var fullWarned = false;
      function autoSave(){
        if(!(fe && ap && ct)) return false;
        if(api.save(KEY, collect())){ fullWarned = false; if(api.markSaved) api.markSaved(); return true; }
        if(!fullWarned){ fullWarned = true; api.toast(T('common.storageFull')); }
        return false;
      }
      function field(key, label, ph, hint, textarea){
        var fl = api.el('div', 'field');
        fl.appendChild(api.el('label', null, label));
        if(hint) fl.appendChild(api.el('p', 'hint', hint));
        var inp = textarea ? api.el('textarea') : api.el('input');
        if(textarea) inp.rows = 4; else inp.type = 'text';
        inp.className = 'fld'; inp.setAttribute('data-key', key); inp.setAttribute('id', 'search-' + key);
        inp.setAttribute('dir', 'auto');   // RTL(ar)でも日本語の入力は左→右のまま
        inp.placeholder = ph; inp.value = p[key] || '';
        inp.addEventListener('input', autoSave);   // 文字入力の通知(タップ操作ではない)
        fl.appendChild(inp);
        c.appendChild(fl);
        return inp;
      }
      fe = field('feat', T('screen.search.featH'), T('screen.search.featPh'), T('screen.search.featHint'), true);
      /* きょうの服装メモ(ホームで残した一言・今日撮った写真の分だけ)を、押すと特徴欄の最後に1行で足す。同じ行は二度足さない */
      if(today && today.memo && P().isTodayFresh(today)){
        var mbtn = P().btn(api, 'btn wide', '📝 ' + T('screen.search.memoAdd'), function(){
          var line = P().fmt(T('screen.search.memoLine'), { m: today.memo });
          var cur = String(fe.value || '').replace(/\s+$/, '');
          if(cur.split(/\r?\n/).indexOf(line) < 0){
            fe.value = cur ? (cur + '\n' + line) : line;
            if(!autoSave()) return;
          }
          api.toast(T('common.saved'));
        });
        mbtn.setAttribute('id', 'search-memo-add');
        c.appendChild(mbtn);
      }
      ap = field('appr', T('screen.search.apprH'), T('screen.search.apprPh'), '', true);
      ct = field('contact', T('screen.search.contactH'), T('screen.search.contactPh'), '', false);
      var sv = P().btn(api, 'btn primary wide', '✓ ' + T('screen.search.save'), function(){
        if(P().saveOrWarn(api, KEY, collect())){ if(api.markSaved) api.markSaved(); api.toast(T('common.saved')); }
      });
      sv.setAttribute('id', 'search-save');
      c.appendChild(sv);
      c.appendChild(api.el('p', 'hint', T('common.optional')));
    }
  });
})();
