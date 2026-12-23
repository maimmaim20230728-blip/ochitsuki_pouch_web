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
  /* 00・010 で始まる国際電話の番号(2026-12-23)。国番号:国内番号のけた数。ここに無い国番号や、けた数が合わない物はボタンを出さない */
  var INTL = ('1:10 7:10 20:8-10 27:9 30:10 31:9 32:8-9 33:9 34:9 36:8-9 39:8-11 40:9 41:9 43:8-12 44:9-10 45:8 46:7-9 47:8 48:9 49:9-11 ' +
    '51:8-9 52:10 54:10-11 55:10-11 56:9 57:10 58:10 60:8-10 61:9 62:9-12 63:9-10 64:8-10 65:8 66:8-9 81:9-10 82:8-10 84:9-10 86:10-11 90:10 91:10 92:10 94:9 98:10 ' +
    '212:9 234:8-10 254:9 351:9 352:8-9 353:8-9 354:7 358:8-10 359:8-9 370:8 371:8 372:7-8 380:9 381:8-9 385:8-9 386:8 420:9 421:9 ' +
    '852:8 853:8 855:8-9 880:10 886:8-9 961:7-8 962:8-9 965:8 966:9 971:8-9 972:8-9 974:8 977:8-10').split(' ').reduce(function(o, x){
      var p = x.split(':'), r = p[1].split('-'); o[p[0]] = [p[0].length + Number(r[0]), p[0].length + Number(r[r.length - 1])]; return o; }, {});
  function intlCc(d){
    for(var n = 1; n <= 3; n++){ var c = d.slice(0, n); if(c.length === n && INTL[c]) return c; }
    return '';
  }
  /* 「00 81…」「0081…」「010 81…」を、しるし(U+0001)つきの「+81…」に書きかえる。迷う形は書きかえない(いままでどおりボタンは出ない) */
  function markIntl(line){
    var re = /\(?0(?:0|10)/g, m, out = '', done = 0;
    while((m = re.exec(line))){
      var at = m.index, before = line.slice(0, at), rest = line.slice(at), hit = null, cc = '';
      // 「0033 010 81…」= 日本の電話会社の番号のあとの 010。行き先は 010 のうしろの国番号(うしろの数字だけを番号にすると まちがい電話になる)
      var carrier = /^010/.test(rest) && /(^|\D)(001|0033|0036|0038|0039|0041|0061|0077|0088)[\s\-]*$/.test(before);
      if(!carrier){
        if(before && !/(\s|[^\d\-.\s+])$/.test(before) && !/(^|[^\d\s])[\-.]$/.test(before)) continue;   // 数字の途中(9.00 など)
        var run = /[\d\-().\s]*$/.exec(before)[0].replace(/\D/g, '').length;
        if(run > 0 && run < 10) continue;                                                     // 番号の途中の 00(090 0081 2345・+81 90 0081 …)
      }
      if(/^\(?010/.test(rest)){
        // 010 は韓国の携帯・北京の市外局番でもある。国番号が 1つの かたまりで、うしろが 10けた以上のときだけ
        hit = /^\(?010[\s\-]+(\d{1,3})(?=[\s\-()]|$)/.exec(rest);
        if(hit && INTL[hit[1]] && /^\(?010([\d\-().\s]*)/.exec(rest)[1].replace(/\D/g, '').length >= 10) cc = hit[1];
      } else if(!/^\(?00(?:34|44|61)[\s\-]*800(?!\d)/.test(rest) && !/^\(?00(?:66|70|77|53)/.test(rest) && !/^\(?0088(?![06])/.test(rest) && !/^\(?0037[\s\-)]/.test(rest)   // 日本の 0066・0077・0088 などの番号
                && !/^\(?00\d-\d{4}(?!\d)/.test(rest)){                                                   // 郵便番号の形(001-0001)
        hit = /^\(?00(?:[\s\-]{0,3}|\)\s*)(\d+)/.exec(rest);
        if(hit) cc = intlCc(hit[1]);
      }
      if(!cc) continue;
      var head = hit[0].slice(0, hit[0].length - hit[1].length) , after = line.slice(at + head.length + cc.length);
      var nat = after.replace(/^[\s\-()]*/, '');
      if(!/^\d/.test(nat)) continue;
      if(/^[\s\-]*010(?!\d)/.test(after)) continue;                                    // 電話会社の番号のあとの 010(0033-010-…)
      if((cc === '1' || cc === '7') && !/^(\d{3}|\d{10})(?!\d)/.test(nat)) continue;   // 市外局番が3けたの形だけ
      if(nat.charAt(0) === '0' && !/^(81|82|44|33|49|86|39)$/.test(cc) && !/^[\s\-]*\(0\)/.test(after)) continue;
      // 「0033 03-…」「0039 06-…」は、日本の電話会社の番号のあとの国内番号かもしれない。外国の番号にすると まちがい電話になるので書きかえない
      if(nat.charAt(0) === '0' && !/^\(?010/.test(rest) && !/^[\s\-]*\(0\)/.test(after) && (/^(33|39|44)$/.test(cc)
         || (cc !== '81' && /^(0[5789]0\d{8}|0120\d{6}|0800\d{7})$/.test(/^[\d\-().\s]*/.exec(nat)[0].replace(/\D/g, ''))))) continue;
      out += line.slice(done, at) + '\u0001+' + cc;
      done = at + head.length + cc.length;
      re.lastIndex = done;
    }
    return (out + line.slice(done)).replace(/(\u0001\+\d{1,3}[\s\-]*)\(0\)/g, '$1');
  }
  function isKoreanUi(){ try{ return /^ko/.test(document.documentElement.lang || ''); }catch(_){ return false; } }
  function extractPhones(text){
    var s = String(text == null ? '' : text);
    try{ s = s.normalize('NFKC'); }catch(_){}
    s = s.replace(/[\u30fc\u2010-\u2015\u2212]/g, '-').replace(/(\+\d{1,3}[\s\-]*)\(0\)/g, '$1');
    var out = [];
    function scan(line){
      var re = /\+?\(?\d[\d\-().\s]*/g, m, got = [], ok = true;
      while((m = re.exec(line))){
        var ctx = line.slice(Math.max(0, m.index - 12), m.index);
        var intl = ctx.slice(-1) === '\u0001';
        ctx = ctx.replace(/\u0001/g, '');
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
            var range = !acc.intl ? null : next.indexOf('81') === 0 ? [ccCap(next), ccCap(next)] : INTL[intlCc(next)];
              var cap = range ? range[1] : acc.plus ? ccCap(next) : acc.kr ? acc.kr : ((next.length >= 3 && next.charAt(0) === '0' && !/^0[5789]0/.test(next)) ? 10 : 11);
            // 0以外で始まる並びのあとに 0 で始まる塊が来たら別の番号(日付や郵便番号のあとの電話番号を巻き込まない)
            var fresh = !acc.plus && acc.d.charAt(0) !== '0' && g.length >= 2 && g.charAt(0) === '0';
              // 00・010 の番号は、けた数が足りたあとの 0 始まりは別の番号・長い塊のあとの 1〜2桁は書きそえ
              if(range && acc.d.length >= range[0] && ((g.length >= 2 && g.charAt(0) === '0') || (g.length <= 2 && acc.g[acc.g.length - 1].length >= 5))) fresh = true;
            // もう番号として足りている所に、かっこ書きや 1〜2桁の数字が続いたら書きそえ
            var note = (acc.plus && acc.d.length >= 8 && seps[i].indexOf('(') >= 0) ||
                       (!acc.plus && acc.d.charAt(0) !== '0' && acc.d.length >= 10 && g.length <= 2);
            if(next.length <= cap && !fresh && !note){ acc.d = next; acc.g.push(g); return; }
            // 国際の形は、全体のけた数が合うときだけ。途中で切れてよいのは、うしろが別の番号(0 始まりで 10けた以上)か かっこ書きのときだけ(ハイフンでつながる物は同じ番号)
            if(range && seps[i].indexOf('(') < 0){
              var rest = groups.slice(i).join('');
              if(seps[i].indexOf('-') >= 0 || !(g.charAt(0) === '0' && rest.length >= 10 && (rest.length <= 11 || /^0([5789]0|120|\d{9,10})$/.test(g)))) ok = false;
            }
            nums.push(acc);
          }
          acc = { d: g, g: [g], plus: plus && i === 0 && !drop, intl: intl && i === 0 && !drop, kr: 0 };
          // 韓国の携帯の形 010-1234-5678(010-123-4567)は 10〜11けたでまとめる((010) と市外局番の形に書いた物はいままでどおり)。出し方は下の「010」の行
          if(!acc.plus && g === '010' && /^\d{3,4}$/.test(groups[i + 1] || '') && /^\d{4}$/.test(groups[i + 2] || '')
             && seps[i + 1].indexOf(')') < 0 && !(groups[i + 3] && seps[i + 3].indexOf('-') >= 0)) acc.kr = 7 + groups[i + 1].length;
        });
        if(acc) nums.push(acc);
        nums.forEach(function(n){
          if(n.plus && /^810\d/.test(n.d)){ n.d = '81' + n.d.slice(3); if(n.g.length === 1) n.g = [n.d]; }
          var len = n.d.length;
            if(n.intl){
              var r = INTL[intlCc(n.d)];
              if(!r || len < r[0] || len > r[1]){ ok = false; return; }
              if(n.d.indexOf('39') !== 0 && n.d.charAt(intlCc(n.d).length) === '0'){ ok = false; return; }
            }
          if(n.plus ? (len < 8 || len > ccCap(n.d) || (n.d.indexOf('81') === 0 && len !== ccCap(n.d))) : (len < 10 || len > 11 || /^00/.test(n.d))) return;
          // 010 は日本では国際電話の番号(010-6512-3456 はシンガポールあてになる)。韓国語の画面のときだけ、どこからでも同じ人につながる +82 の形で出す。ほかの言葉では いままでどおり(4けた-4けたは出さない)
          if(!n.plus && /^010\d{7,8}$/.test(n.d)){
            if(isKoreanUi()){ got.push({ tel: '+82' + n.d.slice(1), label: '+82-' + (n.g.length > 1 ? '10-' + n.g.slice(1).join('-') : n.d.slice(1)) }); return; }
            if(n.kr && len === 11) return;
          }
          var tel = (n.plus ? '+' : '') + n.d;
          got.push({ tel: tel, label: (n.plus ? '+' : '') + n.g.join('-') });
        });
      }
      if(!ok && line.indexOf('\u0001') >= 0) return false;
      got.forEach(function(x){ if(!out.some(function(o){ return o.tel === x.tel; })) out.push(x); });
      return true;
    }
    s.split(/[\r\n\u2028\u2029]+/).forEach(function(raw){
      var plain = cutNotes(raw);
      if(!scan(markIntl(plain))) scan(plain);
    });
    return out.slice(0, 3);
  }

  /* ---- 呼び名と番号の欄(2026-12-23)。下の4つは もしもカード・ひとつずつ と同じ作り ---- */
  /* 番号の欄から、かける番号を取り出す。ふつうは extractPhones。欄ぜんぶが短い番号(119・#7119)のときだけ、その番号 */
  function fieldTels(s){
    var list = extractPhones(s);
    if(list.length) return list;
    var t = String(s == null ? '' : s);
    try{ t = t.normalize('NFKC'); }catch(_){}
    var m = /^\s*([#*]?)(\d{3,5})\s*$/.exec(t);
    if(!m || (m[2].charAt(0) === '0' && m[2] !== '000')) return [];   // 打ちかけの 090 などには ボタンを出さない
    return [{ tel: m[1] + m[2], label: m[1] + m[2] }];
  }
  /* 前に書いた文の1行が「呼び名 番号」とはっきり分けられるときだけ { name, tel }。迷う行は null(メモに残るだけ) */
  function splitLine(line){
    var t = String(line == null ? '' : line);
    try{ t = t.normalize('NFKC'); }catch(_){}
    t = t.replace(/[\u30fc\u2010-\u2015\u2212](?=\d)/g, '-').trim();
    var all = extractPhones(t);
    if(all.length !== 1) return null;
    var name = '', num = t, m;
    if((m = /^([^\d+]*?[^\d+\s\-(:、,・])\s*[:、,・]?\s*(\+?\(?\d[\d\-().\s]*)$/.exec(t))){ name = m[1]; num = m[2]; }
    else if((m = /^(\+?\(?\d[\d\-().\s]*\d)\s*[:、,・]?\s*([^\d\-+().:、,・\s][^\d]*)$/.exec(t))){ num = m[1]; name = m[2]; }
    else if(!/^\+?\(?\d[\d\-().\s]*$/.test(t)) return null;
    name = name.trim(); num = num.trim();
    if(name.length > 30 || /内線|〒|郵便|\bext/i.test(name)) return null;
    var got = extractPhones(num);
    if(got.length !== 1 || got[0].tel !== all[0].tel) return null;
    return { name: name, tel: num };
  }
  function memoLines(text){ return String(text == null ? '' : text).split(/[\r\n\u2028\u2029]+/).filter(function(l){ return !!l.trim(); }); }
  function rowsFromMemo(text){ return memoLines(text).map(splitLine).filter(function(r){ return !!r; }); }
  /* メモの行が ぜんぶ欄に入っている(見せる画面で同じ人を2回ならべない) */
  function memoCovered(text, rows){
    return memoLines(text).every(function(l){
      var x = splitLine(l);
      return !!x && rows.some(function(r){
        var a = fieldTels(r.tel)[0], b = fieldTels(x.tel)[0];
        return !!a && !!b && a.tel === b.tel && String(r.name).trim() === x.name;
      });
    });
  }
  function ltr(s){ return '\u2066' + s + '\u2069'; }   // 番号は アラビア語でも左から
  function filledRows(rows){ return (rows || []).filter(function(r){ return String(r.name || '').trim() || String(r.tel || '').trim(); }); }
  /* 見せる画面の連絡先の1かたまり(無ければ null)。発信ボタンは 欄の番号(呼び名つき)+メモの番号(重ねない) */
  function contactBlock(api, p){
    var T = api.T, rows = filledRows(p.contacts);
    if(!rows.length && !p.contact) return null;
    var tels = [], seen = {};
    function push(x, name){ if(seen[x.tel]) return; seen[x.tel] = 1; tels.push({ tel: x.tel.replace(/#/g, '%23'), label: (name || '') + '\n' + ltr(x.label) }); }   // 番号は次の行(途中で折れないように)
    rows.forEach(function(r){ fieldTels(r.tel).forEach(function(x){ push(x, String(r.name || '').trim()); }); });
    extractPhones(p.contact).forEach(function(x){ push(x, ''); });
    var value = rows.map(function(r){ return (String(r.name || '').trim() + ' ' + (r.tel ? ltr(String(r.tel).trim()) : '')).trim(); }).join('\n');
    if(p.contact && !(rows.length && memoCovered(p.contact, rows))) value = value ? value + '\n\n' + T('screen.search.memoH') + '\n' + p.contact : p.contact;
    return { label: T('screen.search.showContact'), value: value, tels: tels, telLabel: '📞 ' + T('screen.search.call') };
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
    var cb = contactBlock(api, p);
    if(cb) blocks.push(cb);
    var ov = P().openShow(api, { title: T('screen.search.showTitle'), blocks: blocks, note: T('common.parts.showHint') });
    /* 開いたまま日が変わって戻ったら、開き直して「今日の服装」を書きかえる(2026-12-23) */
    if(today) P().onDayChange(ov, function(){ P().remove(ov); openShow(api); });
    return ov;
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
      P().markDay(api, 'search');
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
      /* 欄がまだ保存されていない(前の版のデータ)ときは、はっきり分けられる行だけを欄に入れて見せる。メモはそのまま */
      var rows = p.contacts ? p.contacts.map(function(r){ return { name: r.name, tel: r.tel }; }) : rowsFromMemo(p.contact);
      if(!rows.length && !p.contact) rows.push({ name: '', tel: '' });
      /* 欄を保存するのは、欄にさわってから。さわる前は「前に書いたメモ」から写して見せるだけ(メモの番号を直したのに 古い番号が欄に残らないように) */
      var owned = !!p.contacts;
      function collect(){
        var o = { feat: String(fe.value || '').trim(), appr: String(ap.value || '').trim(), contact: String(ct.value || '').trim() };
        if(owned) o.contacts = filledRows(rows).map(function(r){ return { name: String(r.name).trim(), tel: String(r.tel).trim() }; });
        return o;
      }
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
      /* 緊急の連絡先: 呼び名と番号を1人ずつ */
      c.appendChild(api.el('h2', 'sec-h', T('screen.search.contactH')));
      var list = api.el('div', 'person-rows');
      c.appendChild(list);
      function delBtn(row){
        var armed = false, timer = 0;
        var b = P().btn(api, 'btn danger person-del', T('screen.search.delPerson'), function(){
          var empty = !String(row.name).trim() && !String(row.tel).trim();
          if(!armed && !empty){
            armed = true; b.textContent = T('screen.search.delAgain'); b.classList.add('armed');
            timer = setTimeout(function(){ armed = false; b.textContent = T('screen.search.delPerson'); b.classList.remove('armed'); }, 4000);
            return;
          }
          clearTimeout(timer);
          var at = rows.indexOf(row);
          if(at < 0) return;
          rows.splice(at, 1);
          owned = true;
          if(!autoSave()){ rows.splice(at, 0, row); return; }
          drawRows();
        });
        return b;
      }
      function drawRows(){
        list.textContent = '';
        rows.forEach(function(row, i){
          var box = api.el('div', 'card person-row');
          var pre = api.el('p', 'hint tel-preview');
          function preview(){
            var v = String(row.tel || '').trim(), got = fieldTels(v);
            pre.textContent = !v ? '' : got.length ? T('screen.search.willCall').replace('{n}', '\n' + got.map(function(x){ return ltr(x.label); }).join(' / ')) : T('screen.search.noTel');
          }
          ['name', 'tel'].forEach(function(key){
            var fl = api.el('div', 'field');
            var lb = api.el('label', null, T(key === 'name' ? 'screen.search.personName' : 'screen.search.personTel'));
            var inp = api.el('input'); inp.type = 'text'; inp.className = 'fld person-' + key;
            inp.setAttribute('id', 'person-' + key + '-' + i);
            lb.setAttribute('for', 'person-' + key + '-' + i);
            if(key === 'tel'){ inp.setAttribute('inputmode', 'tel'); inp.setAttribute('dir', 'ltr'); } else inp.setAttribute('dir', 'auto');
            inp.value = row[key] || '';
            inp.addEventListener('input', function(){ row[key] = inp.value; owned = true; autoSave(); preview(); });
            fl.appendChild(lb); fl.appendChild(inp);
            box.appendChild(fl);
          });
          preview();
          box.appendChild(pre);
          box.appendChild(delBtn(row));
          list.appendChild(box);
        });
      }
      drawRows();
      var addB = P().btn(api, 'btn wide', T('screen.search.addPerson'), function(){ rows.push({ name: '', tel: '' }); owned = true; drawRows(); });
      addB.setAttribute('id', 'search-add-person');
      c.appendChild(addB);
      /* 前に書いた自由な文は「前に書いたメモ」としてそのまま残す(空なら出さない) */
      ct = field('contact', T('screen.search.memoH'), '', T('screen.search.memoHint'), true);
      if(!p.contact) ct.parentNode.classList.add('hidden');
      ct.addEventListener('input', function(){ if(!owned){ rows = rowsFromMemo(ct.value); drawRows(); } });
      var sv = P().btn(api, 'btn primary wide', '✓ ' + T('screen.search.save'), function(){
        if(P().saveOrWarn(api, KEY, collect())){ if(api.markSaved) api.markSaved(); api.toast(T('common.saved')); }
      });
      sv.setAttribute('id', 'search-save');
      c.appendChild(sv);
      c.appendChild(api.el('p', 'hint', T('common.optional')));
    }
  });
})();
