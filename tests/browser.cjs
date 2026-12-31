/* Browser-level acceptance checks. The runner supplies an isolated browser. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function run(browser, url, output) {
  if (output) fs.mkdirSync(output, {recursive:true});
  const reports=[], failures=[], errors=[], limitations=[];
  const filter=process.env.ORCA_TEST_FILTER?new RegExp(process.env.ORCA_TEST_FILTER):null;
  async function test(name, fn) {
    if(filter&&!filter.test(name))return;
    try { await fn(); reports.push(name); console.log('PASS '+name); }
    catch(e) { failures.push({name,message:e.stack}); console.error('FAIL '+name+' — '+e.stack); }
  }
  async function reading(prefs={}) {
    const context=await browser.newContext({viewport:{width:390,height:844}});
    await context.addInitScript(p=>{
      localStorage.setItem('lx-prefs',JSON.stringify({minor:false,rev:false,spread:'3',...p}));
      localStorage.setItem('lx-guide-done','1');
      localStorage.setItem('lx-icon-notice-v2','1');
    },prefs);
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url); await page.locator('.fcard').first().waitFor({state:'attached'});
    await page.evaluate(()=>document.fonts.ready);
    await page.locator('#appLoading').waitFor({state:'hidden'});
    return {page,context};
  }
  async function openQuestion(page) {await page.locator('#questionOpen').click();}
  async function setQuestion(page,text) {
    await openQuestion(page);await page.locator('#questionInput').fill(text);await page.locator('#questionForm button[type=submit]').click();
  }
  async function pick(page,keys) {
    for (const key of keys) {
      // Choose a known shuffled card to exercise rules deterministically; no app state is exposed.
      const card=page.locator('#fanTrack .fcard[data-key="'+key+'"]');
      await card.evaluate(el=>el.scrollIntoView({block:'nearest',inline:'center'}));
      await card.dispatchEvent('click');
      await page.waitForTimeout(510);
    }
    await page.locator('#reveal').waitFor({state:'visible'});
  }
  async function flip(page) {
    for(const card of await page.locator('#rvRow .rcard .flip').all()) await card.click();
    await page.waitForTimeout(650);
  }
  async function history(page) {return page.evaluate(()=>JSON.parse(localStorage.getItem('lx-history')||'[]'));}

  await test('78/22 card toggle, reverse preference, card fonts, light/dark contrast, full width fan', async()=>{
    const {page,context}=await reading({minor:true});
    assert.equal(await page.locator('.fcard').count(),78);
    await page.locator('#fanWrap').evaluate(el=>el.scrollLeft=el.scrollWidth);
    await page.locator('#spreadInd').click();
    await page.locator('#tMinor').uncheck();assert.equal(await page.locator('.fcard').count(),22);
    await page.waitForTimeout(100);
    const visible=await page.locator('.fcard').evaluateAll(els=>els.filter(el=>getComputedStyle(el).visibility==='visible').map(el=>{
      const r=el.getBoundingClientRect();return {x:r.x+r.width/2,transform:el.style.transform};
    }));
    assert.ok(visible.some(r=>r.x>0&&r.x<130));
    assert.ok(visible.some(r=>r.x>260&&r.x<390));
    assert.ok(visible.every(r=>r.transform),'Visible fan cards must all be positioned');
    await page.locator('#tRev').check();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lx-prefs')).rev),true);
    await page.locator('#spreadClose').click();
    for(const dark of [false,true]) {
      if(dark)await page.locator('#themeBtn').click();
      const result=await page.evaluate(()=>{
        const s=getComputedStyle(document.documentElement);
        const rgb=x=>x.trim().match(/\w\w/g).map(c=>parseInt(c,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
        const lum=x=>rgb(x.replace('#','')).reduce((a,c,i)=>a+c*[.2126,.7152,.0722][i],0);
        const bg=lum(s.getPropertyValue('--paper'));
        const contrast=x=>{const fg=lum(s.getPropertyValue(x));return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)};
        const r=document.getElementById('fanWrap').getBoundingClientRect();
        return {contrast:[contrast('--ink'),contrast('--ink-soft'),contrast('--indigo'),contrast('--madder')],fanWidth:r.width,viewport:innerWidth,font:document.fonts.check('16px OrcaWoodblock'),overflow:document.documentElement.scrollWidth>innerWidth};
      });
      assert.ok(result.contrast.every(c=>c>=4.5),JSON.stringify(result));
      assert.ok(Math.abs(result.fanWidth-result.viewport)<2);assert.equal(result.overflow,false);assert.equal(result.font,true);
    }
    await page.locator('#spreadInd').click();
    assert.equal(await page.locator('.sp-head').nth(0).innerText(),'');
    assert.equal(await page.locator('.sp-head').nth(1).innerText(),'');
    assert.equal(await page.locator('.sp-head').nth(2).innerText(),'');
    assert.equal((await page.locator('#bdayHead').innerText()).trim(),'生日牌阵');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#spreadOv').isVisible(),false);
    await context.close();
  });

  await test('fan accepts real pointer and keyboard input',async()=>{
    const {page,context}=await reading();
    const first=page.locator('.fcard').nth(11);
    await first.evaluate(el=>el.scrollIntoView({inline:'center',block:'nearest'}));
    await first.click({force:true});await page.waitForTimeout(510);
    assert.equal(await page.locator('.slot.done').count(),1);
    const next=page.locator('.fcard:not(.gone)').nth(10);
    await next.focus();await page.keyboard.press('Enter');await page.waitForTimeout(510);
    assert.equal(await page.locator('.slot.done').count(),2);
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.i),'21');
    await page.keyboard.press('Home');
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.i),'0');
    await context.close();
  });

  await test('single, two and three card counts hide the fan; Marseille numbers and hidden card sum',async()=>{
    for(const [spread,keys] of [['1',['M13']],['2',['M00','M19']],['3',['M19','M17','M10']]]) {
      const {page,context}=await reading({spread});await pick(page,keys);
      assert.equal(await page.locator('#fanWrap').isVisible(),false);
      await flip(page);
      const names=await page.locator('#rvRow .rname').allTextContents();
      if(spread==='1')assert.deepEqual(names,['XIII']);
      if(spread==='2')assert.deepEqual(names,['愚者','XVIIII · 太阳']);
      if(spread==='3') {
        assert.equal(await page.locator('#rvHidden').isVisible(),true);
        assert.equal(await page.locator('#hCard .rname').innerText(),'X · 命运之轮'); // 19+17+10=46 -> 10
        await page.locator('#hCard .flip').click();
        assert.equal((await history(page))[0].cards.at(-1).hid,true);
      }
      assert.equal((await history(page)).length,1);
      await page.locator('#shareBtn').click();await page.locator('#shareOv').waitFor({state:'visible'});
      assert.ok((await page.locator('#shareImg').getAttribute('src')).startsWith('data:image/png;'));
      await context.close();
    }
  });

  await test('last wheel offers one extra; extra persists in the same history entry and share',async()=>{
    const {page,context}=await reading();
    await pick(page,['M01','M02','M10']);await flip(page);
    await page.locator('#hCard .flip').click();
    const original=(await history(page))[0];assert.equal(original.cards.length,4);
    await page.locator('.wheel-action').click();
    assert.equal(await page.locator('.wheel-action').count(),0);
    assert.equal(await page.locator('#shareBtn').isVisible(),false);
    await page.locator('#rvExtra .flip').click();await page.waitForTimeout(650);
    const records=await history(page);
    assert.equal(records.length,1);assert.equal(records[0].id,original.id);assert.equal(records[0].ts,original.ts);
    assert.equal(records[0].cards.length,5);
    assert.equal(records[0].cards.filter(c=>c.extra).length,1);
    assert.ok(!['M01','M02','M10'].includes(records[0].cards.find(c=>c.extra).key));
    await page.locator('#shareBtn').click();await page.locator('#shareOv').waitFor({state:'visible'});
    if(output)await page.locator('#shareImg').screenshot({path:path.join(output,'wheel-share.png')});
    await page.locator('#shareClose').click();
    if(output)await page.screenshot({path:path.join(output,'reading-extra.png'),fullPage:true});
    await context.close();
  });

  await test('first share completes when extra and hidden cards use the same uncached image',async()=>{
    const {page,context}=await reading();
    // Routing disables the HTTP cache, reproducing the concurrent image loads
    // seen on the protected staging host instead of relying on a warm cache.
    await context.route('**/*',route=>route.continue());
    await pick(page,['M01','M02','M10']);await flip(page);
    const remaining=await page.locator('.fcard').evaluateAll(els=>els.map(el=>el.dataset.key).filter(k=>!['M01','M02','M10'].includes(k)));
    await page.evaluate(v=>Math.random=()=>v,(remaining.indexOf('M13')+.1)/remaining.length);
    await page.locator('.wheel-action').click();
    assert.equal(await page.locator('#rvExtra .rname').innerText(),'XIII');
    assert.equal(await page.locator('#hCard .rname').innerText(),'XIII');
    await page.locator('#rvExtra .flip').click();await page.locator('#hCard .flip').click();
    await page.locator('#shareBtn').click();
    await page.locator('#shareOv').waitFor({state:'visible',timeout:10000});
    assert.ok((await page.locator('#shareImg').getAttribute('src')).startsWith('data:image/png;'));
    assert.equal((await history(page))[0].cards.filter(c=>c.key==='M13').length,2);
    await context.close();
  });

  await test('wheel elsewhere does not trigger; revealed hidden wheel triggers one extra',async()=>{
    const {page,context}=await reading();
    await pick(page,['M10','M01','M02']);await flip(page);
    assert.equal(await page.locator('.wheel-action').count(),0);
    await page.locator('#reShuffle').click();await pick(page,['M19','M17','M10']);
    // Last primary wheel does trigger, but only after it is turned over.
    await page.locator('#rvRow .rcard .flip').nth(0).click();
    assert.equal(await page.locator('.wheel-action').count(),0);
    await page.locator('#reShuffle').click();await pick(page,['M19','M20','M07']);await flip(page); // 46 -> hidden wheel
    assert.equal(await page.locator('#hCard .rname').innerText(),'X · 命运之轮');
    assert.equal(await page.locator('.wheel-action').count(),0);
    await page.locator('#hCard .flip').click();
    assert.equal(await page.locator('.wheel-action').count(),1);
    const original=(await history(page))[0];
    await page.locator('.wheel-action').click();
    await page.locator('#rvExtra .flip').click();
    const updated=(await history(page))[0];
    assert.equal(updated.id,original.id);assert.equal(updated.ts,original.ts);
    assert.ok(updated.cards[3].hid);assert.ok(updated.cards[4].extra);
    assert.equal(await page.locator('.wheel-action').count(),0);
    const layout=await page.evaluate(()=>{
      const h=document.getElementById('hCard').getBoundingClientRect();
      const e=document.querySelector('#rvExtra .rcard').getBoundingClientRect();
      return {hx:h.x,ex:e.x,hy:h.y,ey:e.y};
    });
    assert.ok(layout.hx<layout.ex);assert.equal(layout.hy,layout.ey);
    await context.close();
  });

  await test('reverse last wheel also offers extra, and minor cards keep their Roman numbers',async()=>{
    const {page,context}=await reading({minor:true,rev:true,spread:'2'});
    await page.evaluate(()=>{Math.random=()=>.1});
    await pick(page,['cup_09','M10']);await flip(page);
    assert.equal(await page.locator('#rvRow .rname').first().innerText(),'VIIII · 圣杯');
    assert.equal(await page.locator('#rvRow .rcard.rev').count(),2);
    assert.equal(await page.locator('#rvHidden').isVisible(),false);
    assert.equal(await page.locator('.wheel-action').count(),1);
    await context.close();
  });

  await test('birthday validity, five calculated cards in 3+2 layout, saved preferences',async()=>{
    const {page,context}=await reading();
    await page.clock.setFixedTime(new Date('2026-07-03T12:00:00Z'));
    await page.locator('#spreadInd').click();await page.locator('#bdayHead').click();
    for(const [id,value] of [['bY','1990'],['bM','2'],['bD','30']])await page.locator('#'+id).fill(value);
    await page.locator('#bStart').click();assert.equal(await page.locator('#bErr').isVisible(),true);
    await page.locator('#bM').fill('7');await page.locator('#bD').fill('3');await page.locator('#bStart').click();
    assert.equal(await page.locator('#rvRow .rcard').count(),5);
    assert.deepEqual(await page.locator('#rvRow .rposition').allTextContents(),['年','月','日','业力','流年']);
    await page.locator('#rvRow').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished)));
    const boxes=await page.locator('#rvRow .rcard').evaluateAll(els=>els.map(e=>({x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y})));
    assert.equal(boxes[0].y,boxes[2].y);assert.equal(boxes[3].y,boxes[4].y);assert.ok(boxes[3].y>boxes[0].y);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lx-prefs')).spread),'bday');
    await flip(page);
    assert.deepEqual((await page.locator('#rvRow .rname').allTextContents()).slice(0,4),['XVIIII · 太阳','VII · 战车','III · 皇后','II · 女祭司']);
    const record=(await history(page))[0];
    assert.deepEqual(record.cards.map(c=>c.position),['年','月','日','业力','流年']);
    const digit=n=>{while(n>9)n=String(n).split('').reduce((sum,d)=>sum+Number(d),0);return n;};
    assert.equal(record.cards[4].key,'M'+String(digit(2026+7+3)).padStart(2,'0'));
    if(output)await page.screenshot({path:path.join(output,'birthday.png'),fullPage:true});
    await page.evaluate(()=>{window.drawn=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){window.drawn.push(t);return f.call(this,t,...a)}});
    await page.locator('#shareBtn').click();await page.locator('#shareOv').waitFor({state:'visible'});
    for(const position of ['年','月','日','业力','流年'])assert.ok((await page.evaluate(()=>window.drawn)).includes(position));
    await page.locator('#shareClose').click();
    const legacy={...record,cards:record.cards.map(({position,...card})=>card)};
    await page.evaluate(record=>localStorage.setItem('lx-history',JSON.stringify([record])),legacy);
    await page.locator('#historyBtn').click();
    assert.ok((await page.locator('.hd-kind').allTextContents()).includes('流年'));
    assert.equal(await page.locator('.hd-kind').evaluateAll(els=>els.some(el=>/[：:]/.test(el.textContent))),false);
    await page.evaluate(()=>window.drawn=[]);
    await page.locator('.hd-share').click();await page.locator('#shareOv').waitFor({state:'visible'});
    for(const position of ['年','月','日','业力','流年'])assert.ok((await page.evaluate(()=>window.drawn)).includes(position));
    assert.deepEqual(await history(page),[legacy]);
    await context.close();
  });

  await test('historical re-share keeps original date, hidden/extra tags, back returns to history',async()=>{
    const {page,context}=await reading();
    const rec={id:'test-old',ts:new Date(2020,1,3,10).getTime(),spread:'3',cards:[{key:'M19',cn:'XVIIII · 太阳',rev:true},{key:'M10',cn:'X · 命运之轮',hid:true},{key:'M02',cn:'II · 女祭司',extra:true}]};
    await page.evaluate(r=>localStorage.setItem('lx-history',JSON.stringify([r])),rec);
    await page.locator('#historyBtn').click();
    assert.ok((await page.locator('.hd-date').innerText()).includes('2020年2月3日'));
    assert.ok((await page.locator('.hd-names').innerText()).includes('隐藏'));
    assert.ok((await page.locator('.hd-names').innerText()).includes('追加'));
    const text=[];
    await page.evaluate(()=>{window.drawn=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){window.drawn.push(t);return f.call(this,t,...a)}});
    await page.locator('.hd-share').click();await page.locator('#shareOv').waitFor({state:'visible'});
    const drawn=await page.evaluate(()=>window.drawn);
    assert.ok(drawn.includes('2020 年 2 月 3 日'));assert.ok(drawn.includes('隐 藏 牌'));assert.ok(drawn.includes('追 加 牌'));assert.ok(drawn.includes('鲸灵匣'));
    await page.locator('#shareClose').click();assert.equal(await page.locator('#historyOv').isVisible(),true);
    await page.locator('#drawBtn').click();assert.equal(await page.locator('#draw').isVisible(),true);
    assert.deepEqual(await history(page),[rec]);
    await context.close();
  });

  await test('mobile and desktop layout, intrinsic motif ratio, front images lazy until selected',async()=>{
    for(const width of [320,390,768,1440]) {
      const {page,context}=await reading({minor:true});await page.setViewportSize({width,height:900});await page.waitForTimeout(100);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      const ratio=await page.locator('.motif.sun').evaluate(img=>{const r=img.getBoundingClientRect();return {css:getComputedStyle(img).height,natural:img.naturalWidth/img.naturalHeight,rendered:img.offsetWidth/img.offsetHeight}});
      assert.ok(Math.abs(ratio.natural-ratio.rendered)<.01);
      const front=await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>/\/M\d\d\./.test(e.name)));
      assert.equal(front.length,0);
      await page.waitForTimeout(750);
      if(output&&width===390)await page.screenshot({path:path.join(output,'home-light.png'),fullPage:true});
      if(output&&width===1440)await page.screenshot({path:path.join(output,'home-desktop.png'),fullPage:true});
      await page.locator('#themeBtn').click();
      if(output&&width===390)await page.screenshot({path:path.join(output,'home-dark.png'),fullPage:true});
      await context.close();
    }
  });

  await test('fixed navigation preserves reading; clear requires confirmation and danger color',async()=>{
    const {page,context}=await reading({spread:'1'});
    await pick(page,['M01']);await flip(page);
    const original=await history(page);
    const nav=await page.locator('.main-nav').boundingBox();
    await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
    const scrolled=await page.locator('.main-nav').boundingBox();
    assert.equal(nav.y,scrolled.y);assert.equal(nav.height,72);
    await page.locator('#historyBtn').click();
    assert.equal(await page.locator('#historyBtn').getAttribute('aria-current'),'page');
    await page.locator('#drawBtn').focus();await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'historyBtn');
    assert.equal(await page.locator('#historyClear').evaluate(el=>getComputedStyle(el).color),await page.locator('.hd-del').evaluate(el=>getComputedStyle(el).color));
    page.once('dialog',dialog=>dialog.dismiss());
    await page.locator('#historyClear').click();assert.deepEqual(await history(page),original);
    await page.locator('#drawBtn').click();
    assert.equal(await page.locator('#reveal').isVisible(),true);
    await page.locator('#historyBtn').click();
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#historyClear').click();assert.deepEqual(await history(page),[]);
    await page.locator('#drawBtn').click();
    assert.equal(await page.locator('#rvRow .rcard.flipped').count(),1);
    await context.close();
  });

  await test('history export and import round-trip with dedupe',async()=>{
    const {page,context}=await reading({spread:'1'});
    await pick(page,['M01']);await flip(page);
    const original=await history(page);
    await page.locator('#historyBtn').click();
    page.on('dialog',d=>d.accept());
    const [download]=await Promise.all([
      page.waitForEvent('download'),
      page.locator('#historyExport').click()
    ]);
    const payload=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
    assert.equal(payload.version,1);
    assert.deepEqual(payload.history,original);
    await page.locator('#historyClear').click();
    assert.deepEqual(await history(page),[]);
    await page.locator('#historyImport').click();
    await page.locator('#importText').fill(JSON.stringify(payload));
    await page.locator('#importOk').click();
    assert.deepEqual(await history(page),original);
    await page.locator('#historyImport').click();
    await page.locator('#importText').fill(JSON.stringify(payload));
    await page.locator('#importOk').click();
    assert.equal((await history(page)).length,original.length);
    await context.close();
  });

  await test('visible text uses supplied web fonts across all new UI surfaces',async()=>{
    const {page,context}=await reading();
    if(await page.locator('#updateOv').isVisible())await page.locator('#updOk').click();
    const audit=async(label)=>{
      const bad=await page.evaluate(()=>{
        const out=[];
        for(const el of document.querySelectorAll('*')){
          // Question input deliberately stays on system-ui while typing: the
          // question woodblock subsets are loaded on demand only after submit.
          if(el.id==='questionInput')continue;
          if(el.closest('[hidden]'))continue;
          const cs=getComputedStyle(el);
          if(cs.display==='none'||cs.visibility==='hidden')continue;
          const ownText=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join('');
          const value=(el.tagName==='TEXTAREA'||el.tagName==='INPUT')?(el.value||el.placeholder||''):'';
          if(!ownText&&!value)continue;
          const ff=cs.fontFamily;
          if(ff.includes('OrcaWoodblock')||ff.includes('OrcaQuestionWoodblock'))continue;
          out.push({tag:el.tagName,id:el.id,cls:String(el.className||'').slice(0,40),ff,text:(ownText||value).slice(0,24)});
        }
        return out;
      });
      assert.deepEqual(bad,[],label+': '+JSON.stringify(bad));
    };
    await audit('home');
    await page.locator('#spreadInd').click();await audit('spread picker');await page.locator('#spreadClose').click();
    await page.locator('#historyBtn').click();await audit('history');
    await page.locator('#historyImport').click();
    await page.locator('#importText').fill('{"app":"OrcaTarot","history":[]}');
    await audit('import dialog');
    await page.locator('#importClose').click();
    await page.locator('#drawBtn').click();
    await openQuestion(page);
    await page.locator('#questionInput').fill('测试问题');
    await audit('question dialog');
    await page.locator('#questionCancel').click();
    await page.locator('#spreadInd').click();
    await page.locator('#yearHead').click();
    await audit('year mode tabs');
    const loadingLink=await page.locator('#loadingRetry').evaluate(el=>getComputedStyle(el).fontFamily);
    assert.ok(loadingLink.includes('OrcaWoodblock'),'loading retry link: '+loadingLink);
    assert.equal(await page.evaluate(()=>document.fonts.check('16px OrcaWoodblock')),true);
    await context.close();
  });

  await test('spread rows keep breathing room below their top divider',async()=>{
    const {page,context}=await reading();
    const home=await page.evaluate(()=>{
      const divider=document.querySelector('header.top').getBoundingClientRect().bottom;
      const tools=document.querySelector('.reading-tools');
      const ind=document.querySelector('#spreadInd').getBoundingClientRect().top;
      return {padding:parseFloat(getComputedStyle(tools).paddingTop),ind:ind-divider};
    });
    assert.ok(home.padding>=20,'top divider to spread indicator: '+JSON.stringify(home));
    assert.ok(home.ind>=24,'top divider to spread icon: '+JSON.stringify(home));
    await page.locator('#spreadInd').click();
    await page.waitForTimeout(450);
    const sheet=await page.evaluate(()=>{
      const top=document.querySelector('.sh-sheet').getBoundingClientRect().top;
      const title=document.querySelector('#spreadTitle').getBoundingClientRect().top;
      return title-top;
    });
    assert.ok(sheet>=26,'sheet top border to title: '+sheet);
    await context.close();
  });

  await test('site icons are orca everywhere with no legacy sun asset',async()=>{
    const {page,context}=await reading();
    const links=await page.evaluate(()=>[...document.querySelectorAll('link[rel*="icon"]')].map(l=>({rel:l.rel,href:l.getAttribute('href'),sizes:l.getAttribute('sizes')})));
    assert.ok(links.some(l=>l.rel.includes('apple-touch-icon')),'missing apple-touch-icon link');
    assert.ok(links.some(l=>l.href==='favicon.ico'),'missing favicon.ico link');
    const url=path=>new URL(path,page.url()).href;
    for(const path of ['favicon.ico','apple-touch-icon.png','apple-touch-icon-precomposed.png']){
      const res=await page.request.get(url(path));
      assert.equal(res.status(),200,'missing root icon '+path);
      assert.ok((res.headers()['content-type']||'').startsWith('image/'),'bad icon content type '+path);
    }
    const manifest=await (await page.request.get(url('manifest.json'))).json();
    assert.ok(!Object.keys(manifest.files).some(k=>/^assets\/app-icon\.[0-9a-f]+\.png$/.test(k)),'legacy sun icon still shipped');
    assert.ok(manifest.files['favicon.ico']&&manifest.files['apple-touch-icon.png'],'canonical icons missing from manifest');
    const touch=await page.request.get(url('apple-touch-icon.png'));
    const linked=await page.request.get(url(links.find(l=>l.rel.includes('apple-touch-icon')).href));
    assert.ok((await linked.body()).equals(await touch.body()),'apple-touch-icon link must serve the canonical orca icon');
    await context.close();
  });

  await test('history uses the bottom navigation and count follows the last record in the scroller',async()=>{
    const {page,context}=await reading();
    const records=Array.from({length:20},(_,i)=>({id:'test-'+i,ts:Date.now()-i*60000,spread:'1',cards:[{key:'M01',cn:'I · 魔术师',rev:false}]}));
    await page.evaluate(records=>localStorage.setItem('lx-history',JSON.stringify(records)),records);
    await page.locator('#historyBtn').click();
    assert.equal(await page.locator('#historyClose').count(),0);
    const before=await page.locator('#historyCount').boundingBox();
    const scroller=await page.locator('#historyScroll').boundingBox();
    assert.ok(before.y>scroller.y+scroller.height,'Count must follow all 20 records');
    await page.locator('#historyScroll').evaluate(el=>el.scrollTop=el.scrollHeight);
    const after=await page.locator('#historyCount').boundingBox();
    const last=await page.locator('.hd-item').last().boundingBox();
    assert.ok(after.y>=last.y+last.height);
    assert.ok(after.y+after.height<=scroller.y+scroller.height+1); // scrollHeight rounds to whole pixels
    const navTop=(await page.locator('.main-nav').boundingBox()).y;
    assert.ok(after.y+after.height<=navTop,'Last count clears the tab bar');
    assert.equal(await page.locator('#historyScroll').evaluate(el=>el.getBoundingClientRect().bottom),844,'History scrolls under the tab bar without a second blank strip');
    assert.equal(await page.locator('#historyCount').innerText(),'共 20 条 · 存于本机');
    await page.locator('#drawBtn').click();assert.equal(await page.locator('#draw').isVisible(),true);
    await context.close();
  });

  await test('fan and center card fit on the initial screen in short portrait and landscape viewports',async()=>{
    for(const [width,height] of [[320,568],[360,640],[390,667],[390,844],[430,932],[640,360],[844,390],[1440,900]]){
      const {page,context}=await reading({minor:true});
      await page.setViewportSize({width,height});await page.waitForTimeout(100);
      await page.evaluate(()=>scrollTo(0,0));
      const view=await page.evaluate(()=>{
        const fan=document.getElementById('fanWrap').getBoundingClientRect();
        const nav=document.querySelector('.main-nav').getBoundingClientRect();
        const cards=[...document.querySelectorAll('.fcard')].filter(el=>getComputedStyle(el).visibility==='visible').map(el=>el.getBoundingClientRect());
        const center=cards.sort((a,b)=>Math.abs(a.x+a.width/2-(fan.x+fan.width/2))-Math.abs(b.x+b.width/2-(fan.x+fan.width/2)))[0];
        const slots=document.getElementById('slots').getBoundingClientRect();
        const prompt=document.getElementById('fanPrompt').getBoundingClientRect();
        return {slotFanGap:prompt.top-slots.bottom,fanTop:fan.top,fanBottom:fan.bottom,navTop:nav.top,cardTop:center.top,cardBottom:center.bottom,overflow:document.documentElement.scrollWidth>innerWidth};
      });
      if(height>=500)assert.ok(view.slotFanGap>=6&&view.slotFanGap<=100,'Avoid a large empty block below slots: '+JSON.stringify({width,height,...view}));
      assert.ok(view.navTop-view.cardBottom<=50,'The fan should sit close to navigation: '+JSON.stringify({width,height,...view}));
      assert.ok(view.fanBottom<=view.navTop,JSON.stringify({width,height,...view}));
      assert.ok(view.cardTop>=view.fanTop&&view.cardBottom<=view.fanBottom,JSON.stringify(view));
      assert.equal(view.overflow,false);
      if(output&&width===320)await page.screenshot({path:path.join(output,'home-short.png')});
      if(output&&width===844)await page.screenshot({path:path.join(output,'home-landscape.png')});
      await context.close();
    }
  });

  await test('fronts reuse one request per round and survive reload with cached images or storage eviction',async()=>{
    const {page,context}=await reading();
    let requests=0;
    await context.route('**/M01.*.webp',route=>{requests++;return route.continue();});
    const card=page.locator('.fcard[data-key="M01"]');
    await card.evaluate(el=>el.scrollIntoView({block:'nearest',inline:'center'}));
    await card.dispatchEvent('click');
    await page.waitForFunction(async()=>{
      for(const name of await caches.keys()){
        const cache=await caches.open(name);
        if((await cache.keys()).some(r=>/M01\./.test(r.url)))return true;
      }
      return false;
    });
    assert.equal(await page.locator('#draw').isVisible(),true);
    assert.equal(requests,1);
    await page.waitForTimeout(510);
    await pick(page,['M02','M03']);await flip(page);
    await page.locator('#reShuffle').click();await pick(page,['M01','M02','M03']);await flip(page);
    assert.equal(requests,1,'Same-round and next-round consumers reuse the image');
    await page.reload();
    await page.locator('#appLoading').waitFor({state:'hidden'});
    // CacheStorage may be evicted by the browser between documents (including
    // WebKit's test data store). Verify offline reuse when data remains, and
    // verify network recovery if the browser has discarded it.
    const retained=await page.evaluate(async()=>{const urls=[];for(const name of await caches.keys())urls.push(...(await(await caches.open(name)).keys()).map(r=>r.url));return ['M01.','M02.','M03.'].every(key=>urls.some(url=>url.includes(key)))});
    await context.unroute('**/M01.*.webp');
    if(retained)await context.route('**/assets/cards/M*.webp',route=>route.abort());
    else limitations.push(browser.browserType().name()+': CacheStorage was evicted between documents; network recovery tested instead of offline reuse.');
    await pick(page,['M01','M02','M03']);await flip(page);
    await page.waitForFunction(()=>[...document.querySelectorAll('#rvRow .front img')].every(i=>i.complete&&i.naturalWidth>0));
    await context.close();
  });

  await test('failed image retries automatically, offers manual recovery, and share has a fallback',async()=>{
    const {page,context}=await reading({spread:'1'});
    let requests=0,recover=false;
    await context.route('**/M04.*.webp',route=>{
      requests++;return recover?route.continue():route.fulfill({status:503,body:'temporarily unavailable'});
    });
    await pick(page,['M04']);await flip(page);
    await page.locator('.image-retry').waitFor({state:'visible'});
    assert.equal(requests,2);
    await page.evaluate(()=>{window.drawn=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){window.drawn.push(t);return f.call(this,t,...a)}});
    await page.locator('#shareBtn').click();await page.locator('#shareOv').waitFor({state:'visible'});
    assert.ok((await page.evaluate(()=>window.drawn)).includes('牌面暂不可用'));
    await page.locator('#shareClose').click();
    const original=await history(page);recover=true;
    await page.locator('.image-retry').click();
    await page.waitForFunction(()=>document.querySelector('#rvRow .front img').naturalWidth>0);
    assert.deepEqual(await history(page),original);
    await context.close();
  });

  await test('stalled image times out and retries; corrupted disk cache repairs itself',async()=>{
    const {page,context}=await reading({spread:'1'});
    await page.addInitScript(()=>{
      const fetchImage=window.fetch.bind(window),timer=window.setTimeout.bind(window);
      let shortened=false,stalled=false;window.stalledRequests=0;
      window.setTimeout=(fn,delay,...args)=>{
        if(delay===8000&&!shortened){shortened=true;delay=150;}
        return timer(fn,delay,...args);
      };
      window.fetch=(input,options)=>{
        if(String(input).includes('/M06.')&&!stalled){
          stalled=true;window.stalledRequests++;
          return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new DOMException('Timed out','AbortError')),{once:true}));
        }
        return fetchImage(input,options);
      };
    });
    await page.reload();await pick(page,['M06']);await flip(page);
    await page.waitForFunction(()=>document.querySelector('#rvRow .front img').naturalWidth>0);
    assert.equal(await page.evaluate(()=>window.stalledRequests),1);
    await page.locator('#reShuffle').click();
    await page.evaluate(async()=>{
      const {IMG}=await import('./js/images.js');
      const cache=await caches.open('orca-card-images-v1:'+new URL('js/',location.href).pathname);
      await cache.put(new URL(IMG.M08,location.href).href,new Response('corrupted image',{status:200}));
    });
    let requests=0;
    await context.route('**/M08.*.webp',route=>{requests++;return route.continue();});
    await pick(page,['M08']);await flip(page);
    await page.waitForFunction(()=>document.querySelector('#rvRow .front img').naturalWidth>0);
    assert.equal(requests,1,'Corrupt cached image should recover with one network retry');
    await context.close();
  });

  await test('cache storage denied still loads card fronts',async()=>{
    const {page,context}=await reading({spread:'1'});
    await page.addInitScript(()=>Object.defineProperty(window,'caches',{value:{open:()=>Promise.reject(new Error('denied'))}}));
    await page.reload();await pick(page,['M05']);await flip(page);
    await page.waitForFunction(()=>document.querySelector('#rvRow .front img').naturalWidth>0);
    await context.close();
  });

  await test('iOS guide: force open, three images, close persists, triple brand opens',async()=>{
    const {page,context}=await reading();
    await page.goto(url+'#guide');await page.locator('#guideOv').waitFor({state:'visible'});
    await page.locator('#gdImgWebapp').evaluate(img=>img.decode());
    assert.equal(await page.locator('#guideOv img').count(),3);
    if(output)await page.screenshot({path:path.join(output,'ios-guide.png'),fullPage:true});
    await page.locator('#guideOk').click();assert.equal(await page.evaluate(()=>localStorage.getItem('lx-guide-done')),'1');
    await page.locator('.brand').click({clickCount:3});assert.equal(await page.locator('#guideOv').isVisible(),true);
    await page.keyboard.press('Escape');assert.equal(await page.locator('#guideOv').isVisible(),false);
    await context.close();
  });

  await test('uprighting preserves reversal and record identity, including extra cards and historical shares',async()=>{
    const {page,context}=await reading({minor:true,rev:true,spread:'2'});
    await page.evaluate(()=>Math.random=()=>.1);
    await pick(page,['M19','M10']);await flip(page);
    const original=(await history(page))[0];
    assert.equal(await page.locator('.straighten:visible').count(),2);
    await page.locator('#rvRow .straighten').first().click();
    await page.waitForTimeout(900);
    const updated=(await history(page))[0];
    assert.equal(updated.id,original.id);assert.equal(updated.ts,original.ts);
    assert.equal(updated.cards[0].rev,true);assert.equal(updated.cards[0].uprighted,true);
    assert.equal(await page.locator('#rvRow .front img.rev').count(),1);
    assert.equal((await page.locator('#rvRow .rrev').first().innerText()).trim(),'逆位（已旋正）');
    await page.locator('.wheel-action').click();await page.locator('#rvExtra .flip').click();
    await page.locator('#rvExtra .straighten').click();
    const record=(await history(page))[0];
    assert.equal(record.cards.at(-1).uprighted,true);
    assert.equal(new Set(record.cards.map(c=>c.key)).size,3,'Extra excludes every main card');
    await page.locator('#historyBtn').click();
    assert.equal(await page.locator('.hd-secondary').count(),1);
    assert.equal(await page.locator('.hd-secondary .hd-thumb').evaluate(el=>el.offsetWidth),32);
    assert.equal(await page.locator('.hd-cards .hd-thumb').first().evaluate(el=>el.offsetWidth),60);
    assert.equal(await page.locator('.hd-cards img.rev').count(),1);
    assert.ok((await page.locator('.hd-names').innerText()).includes('逆位（已旋正）'));
    assert.ok(!(await page.locator('.hd-date').innerText()).includes(new Date().getFullYear()+'年'));
    await page.evaluate(()=>{window.drawn=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){window.drawn.push(t);return f.call(this,t,...a)}});
    await page.locator('.hd-share').click();await page.locator('#shareOv').waitFor({state:'visible'});
    assert.ok((await page.evaluate(()=>window.drawn)).includes('逆位（已旋正）'));
    if(output)fs.writeFileSync(path.join(output,'uprighted-share.png'),Buffer.from((await page.locator('#shareImg').getAttribute('src')).split(',')[1],'base64'));
    await page.locator('#shareClose').click();await page.locator('#drawBtn').click();
    await page.locator('#themeBtn').click();await page.locator('#shareBtn').click();
    await page.locator('#shareOv').waitFor({state:'visible'});
    if(output)fs.writeFileSync(path.join(output,'uprighted-share-dark.png'),Buffer.from((await page.locator('#shareImg').getAttribute('src')).split(',')[1],'base64'));
    assert.deepEqual(await history(page),[record]);
    await context.close();
  });

  await test('hidden cards stay eligible in the remaining deck and do not recalculate after an extra',async()=>{
    const {page,context}=await reading({spread:'3'});
    await pick(page,['M01','M02','M10']);await flip(page); // hidden = M13
    await page.locator('#hCard .flip').click();
    const hname=await page.locator('#hCard .rname').innerText();
    // The same extra draw can choose the conceptual hidden card, but never a primary.
    const remaining=await page.locator('.fcard').evaluateAll(els=>els.map(el=>el.dataset.key).filter(k=>!['M01','M02','M10'].includes(k)));
    const random=(remaining.indexOf('M13')+.1)/remaining.length;
    await page.evaluate(v=>Math.random=()=>v,random);
    await page.locator('.wheel-action').click();await page.locator('#rvExtra .flip').click();
    const cards=(await history(page))[0].cards;
    assert.equal(cards[3].key,'M13');assert.equal(cards[3].hid,true);
    assert.equal(cards[4].key,'M13');assert.equal(cards[4].extra,true);
    assert.equal(await page.locator('#hCard .rname').innerText(),hname);
    await context.close();
  });

  await test('loading remains visible while styles stall, then releases; reduced motion remains usable',async()=>{
    const context=await browser.newContext({viewport:{width:402,height:874},reducedMotion:'reduce'});
    let release;const gate=new Promise(resolve=>release=resolve);
    await context.route('**/css/app.css',async route=>{await gate;await route.continue()});
    const page=await context.newPage();
    const navigation=page.goto(url,{waitUntil:'commit'});
    await page.locator('#appLoading').waitFor({state:'visible'});
    assert.ok(await page.locator('#loadingText').isVisible());
    assert.equal(await page.locator('#loadingText').innerText(),'让直觉，浮出水面');
    const still=await page.locator('.whale-breath').evaluate(el=>({animation:getComputedStyle(el).animationName,position:getComputedStyle(el).backgroundPositionX}));
    assert.equal(still.animation,'none');assert.ok(Math.abs(parseFloat(still.position)-11.111111)<.001);
    release();await navigation;await page.locator('#appLoading').waitFor({state:'hidden'});
    assert.equal(await page.locator('#appShell').getAttribute('aria-busy'),'false');
    assert.equal(await page.locator('.brand-whale').evaluate(img=>img.naturalWidth>0),true);
    await context.close();
  });

  await test('loading shows ten real breath frames, honors saved theme, and stays visible for the full calm cycle',async()=>{
    const context=await browser.newContext({viewport:{width:402,height:874},colorScheme:'light'});
    await context.addInitScript(()=>{
      localStorage.setItem('lx-theme','dark');
      const decode=HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode=function(){const ready=decode.call(this);return this.src.startsWith('data:image/webp;')?ready.then(()=>new Promise(resolve=>{window.releaseLoadingBack=resolve})):ready};
    });
    let release;const gate=new Promise(resolve=>release=resolve);
    await context.route('**/js/app.js',async route=>{await gate;await route.continue()});
    const page=await context.newPage();const navigation=page.goto(url,{waitUntil:'commit'});
    await page.locator('#appLoading').waitFor({state:'visible'});
    await page.locator('.whale-breath').evaluate(async el=>{
      const img=new Image();img.src=getComputedStyle(el).backgroundImage.slice(5,-2);await img.decode();
    });
    await page.waitForFunction(()=>typeof window.releaseLoadingBack==='function');
    assert.equal(await page.locator('#appLoading').evaluate(el=>el.classList.contains('is-ready')),false);
    await page.evaluate(()=>window.releaseLoadingBack());
    await page.waitForFunction(()=>document.querySelector('#appLoading.is-ready .whale-breath')?.getAnimations().some(a=>a.animationName==='whale-breath'));
    assert.equal((await page.locator('#appLoading').innerText()).trim(),'让直觉，浮出水面');
    assert.equal(await page.locator('#appLoading').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(25, 33, 61)');
    const hashes=[],sampleTimes=[100,320,560,810,1090,1370,1620,1850,2070,2290];
    for(let frame=0;frame<10;frame++){
      await page.locator('.whale-breath').evaluate(async(el,t)=>{
        const animation=el.getAnimations()[0];animation.pause();animation.currentTime=t;
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      },sampleTimes[frame]);
      const snapshot=await page.locator('.whale-breath').evaluate(async el=>{
        const style=getComputedStyle(el),image=new Image();image.src=style.backgroundImage.slice(5,-2);await image.decode();
        const index=Math.round(parseFloat(style.backgroundPositionX)/100*9),canvas=document.createElement('canvas');canvas.width=image.width/10;canvas.height=image.height;
        canvas.getContext('2d').drawImage(image,index*canvas.width,0,canvas.width,canvas.height,0,0,canvas.width,canvas.height);
        return {index,png:canvas.toDataURL('image/png').split(',')[1]};
      });
      assert.equal(snapshot.index,frame);const png=Buffer.from(snapshot.png,'base64');
      hashes.push(require('node:crypto').createHash('sha256').update(png).digest('hex'));
      if(output&&[3,4,5].includes(frame))fs.writeFileSync(path.join(output,'loading-frame-'+frame+'.png'),png);
    }
    assert.equal(new Set(hashes).size,10,'Each frame must show a different drawing');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.locator('.whale-breath').evaluate(el=>{const a=el.getAnimations()[0];a.currentTime=2400;a.play()});
    release();await navigation;await page.locator('#appLoading').waitFor({state:'hidden'});
    await context.close();
  });

  await test('icon notice displays for missing/zero flag in every browser and only dismissal persists one',async()=>{
    for(const [stored,returning,standalone,expected] of [[null,false,false,true],['0',true,false,true],['1',false,false,false],[null,true,true,true],['1',true,true,false]]){
      const context=await browser.newContext();
      await context.addInitScript(({stored,returning,standalone})=>{
        if(!localStorage.getItem('test-notice-seeded')){
          localStorage.setItem('test-notice-seeded','1');
          if(stored!==null)localStorage.setItem('lx-icon-notice-v2',stored);
          if(returning)localStorage.setItem('lx-visited','1');
          localStorage.setItem('lx-upd-2026-10a','1'); // The old gate cannot suppress v2.
          localStorage.setItem('lx-guide-done','1');
        }
        Object.defineProperty(navigator,'standalone',{value:standalone});
      },{stored,returning,standalone});
      const page=await context.newPage();await page.goto(url);await page.locator('#appLoading').waitFor({state:'hidden'});
      assert.equal(await page.locator('#updateOv').isVisible(),expected);
      if(expected){
        assert.equal(await page.evaluate(()=>document.activeElement.id),'updClose');
        assert.notEqual(await page.evaluate(()=>localStorage.getItem('lx-icon-notice-v2')),'1','Opening alone must not mark seen');
        if(output)await page.screenshot({path:path.join(output,'update.png')});
        await page.locator('#updClose').click();assert.equal(await page.locator('#updateOv').isVisible(),false);
        assert.equal(await page.evaluate(()=>localStorage.getItem('lx-icon-notice-v2')),'1');
        await page.reload();await page.locator('#appLoading').waitFor({state:'hidden'});
        assert.equal(await page.locator('#updateOv').isVisible(),false);
      }
      await page.goto(url+'#guide');await page.locator('#guideOv').waitFor({state:'visible'});
      await page.locator('#guideOk').click();await page.waitForTimeout(100);
      assert.equal(await page.locator('#updateOv').isVisible(),false);
      if(stored==='1'){
        await page.goto(url+'?source=preview#update');await page.locator('#appLoading').waitFor({state:'hidden'});
        assert.equal(await page.locator('#updateOv').isVisible(),true);await page.keyboard.press('Escape');
      }
      await context.close();
    }
  });

  await test('first iOS onboarding yields to the unseen icon notice, then both stay dismissed',async()=>{
    const context=await browser.newContext({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'});
    const page=await context.newPage();await page.goto(url);await page.locator('#appLoading').waitFor({state:'hidden'});
    assert.equal(await page.locator('#guideOv').isVisible(),true);assert.equal(await page.locator('#updateOv').isVisible(),false);
    await page.locator('#guideOk').click();await page.locator('#updateOv').waitFor({state:'visible'});
    await page.locator('#updOk').click();
    assert.equal(await page.evaluate(()=>localStorage.getItem('lx-icon-notice-v2')),'1');
    await page.reload();await page.locator('#appLoading').waitFor({state:'hidden'});
    assert.equal(await page.locator('#guideOv').isVisible(),false);assert.equal(await page.locator('#updateOv').isVisible(),false);
    await context.close();
  });

  await test('reading names, reversed controls, supplements and actions stay in content flow across heights',async()=>{
    const {page,context}=await reading({spread:'3',rev:true});await page.evaluate(()=>Math.random=()=>.1);
    await pick(page,['M19','M20','M07']);await flip(page);await page.locator('#hCard .flip').click();
    await page.locator('.wheel-action').click();await page.locator('#rvExtra .flip').click();await page.waitForTimeout(700);
    for(const [width,height] of [[320,568],[402,874],[430,932],[844,390]]){
      await page.setViewportSize({width,height});
      const layout=await page.evaluate(()=>{
        const rect=id=>document.querySelector(id).getBoundingClientRect();
        const main=rect('#rvRow'),supplement=rect('.rv-supplement'),actions=rect('.rv-acts');
        const overlap=[...document.querySelectorAll('#reveal .rcard')].some(card=>{
          const name=card.querySelector('.rname').getBoundingClientRect(),flip=card.querySelector('.flip').getBoundingClientRect();
          const controls=card.querySelector('.rrev')?.getBoundingClientRect();
          return name.top<flip.bottom+5||(controls&&controls.top<name.bottom);
        });
        return {supplementGap:supplement.top-main.bottom,actionGap:actions.top-supplement.bottom,overlap,overflow:document.documentElement.scrollWidth>innerWidth};
      });
      assert.ok(layout.supplementGap>=23&&layout.supplementGap<=41,JSON.stringify({width,height,...layout}));
      assert.ok(layout.actionGap>=23&&layout.actionGap<=41,JSON.stringify({width,height,...layout}));
      assert.equal(layout.overlap,false);assert.equal(layout.overflow,false);
      if(output&&width===402)await page.screenshot({path:path.join(output,'reading-responsive.png'),fullPage:true});
    }
    await context.close();
  });

  await test('slots have explicit horizontal rows, icons render locally, loading reuses one decoded inline back after a complete calm cycle',async()=>{
    const context=await browser.newContext({viewport:{width:402,height:690},isMobile:true,hasTouch:true});
    await context.addInitScript(()=>{localStorage.setItem('lx-icon-notice-v2','1');localStorage.setItem('lx-guide-done','1');
      new MutationObserver(()=>{const el=document.getElementById('appLoading');if(el?.classList.contains('is-ready')&&window.orcaCycleStarted===undefined)window.orcaCycleStarted=performance.now();if(el?.hidden&&window.orcaLoadingHiddenAt===undefined)window.orcaLoadingHiddenAt=performance.now()}).observe(document,{subtree:true,attributes:true,attributeFilter:['hidden','class']});
    });
    const page=await context.newPage();await page.goto(url);await page.locator('#appLoading').waitFor({state:'hidden'});
    const duration=await page.evaluate(()=>window.orcaLoadingHiddenAt-window.orcaCycleStarted);assert.ok(duration>=2390,JSON.stringify({duration}));
    assert.equal(await page.locator('#spreadIcon use').getAttribute('href'),'#spread-3');
    assert.ok(await page.locator('#spreadIcon svg').evaluate(el=>el.getBBox().width>0));
    assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>/icons.*\.svg/.test(r.name)).length),0);
    const core=await page.evaluate(async()=>{const {IMG}=await import('./js/images.js'),{getLoadedImage}=await import('./js/card-images.js');return {same:getLoadedImage(IMG.BACK)===window.orcaBackImage,width:window.orcaBackImage?.naturalWidth,backRequests:performance.getEntriesByType('resource').filter(r=>/card-back\./.test(r.name)).length,iterations:getComputedStyle(document.querySelector('.whale-breath')).animationIterationCount}});
    assert.equal(core.same,true);assert.ok(core.width>0);assert.equal(core.backRequests,0);assert.equal(core.iterations,'1');
    for(const spread of ['1','2','3','bday']){
      if(spread==='bday')await page.evaluate(()=>localStorage.setItem('lx-prefs',JSON.stringify({spread:'bday'})));
      else await page.evaluate(spread=>localStorage.setItem('lx-prefs',JSON.stringify({spread})),spread);
      await page.reload();await page.locator('#appLoading').waitFor({state:'hidden'});
      const boxes=await page.locator('#slots .slot').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}}));
      const count=spread==='bday'?5:+spread;assert.equal(boxes.length,count);
      for(let i=1;i<Math.min(3,count);i++){assert.ok(Math.abs(boxes[i].y-boxes[0].y)<1,JSON.stringify(boxes));assert.ok(boxes[i].x>boxes[i-1].x)}
      if(count===5){assert.ok(boxes[3].y>boxes[0].y);assert.ok(Math.abs(boxes[3].y-boxes[4].y)<1)}
      if(output&&spread==='3')await page.screenshot({path:path.join(output,'safari-horizontal-slots.png')});
    }
    await context.close();
  });

  await test('birthday form is immediately selected; history captions belong under cards with centered 3+2 sharing',async()=>{
    const {page,context}=await reading();await page.locator('#spreadInd').click();await page.locator('#bdayHead').click();
    assert.equal(await page.locator('#bdayRow').getAttribute('class'),'sp-row on');assert.equal(await page.locator('#bdayHead').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.sp-row.on').count(),1);assert.equal(await page.locator('#bdayForm').isVisible(),true);
    const settings=await page.locator('.reading-options').evaluate(el=>{const a=el.children[0].getBoundingClientRect(),b=el.children[1].getBoundingClientRect();return {left:a.x-el.getBoundingClientRect().x,gap:b.x-a.right}});
    assert.ok(Math.abs(settings.left)<1&&settings.gap>=16&&settings.gap<=24,JSON.stringify(settings));
    await page.locator('#bY').fill('1990');await page.locator('#bM').fill('7');await page.locator('#bD').fill('3');await page.locator('#bStart').click();await flip(page);
    await page.locator('#historyBtn').click();
    assert.deepEqual(await page.locator('.hd-cards .hd-kind').allTextContents(),['年','月','日','业力','流年']);
    assert.equal(await page.locator('.hd-kind').evaluateAll(els=>els.some(el=>/[：:]/.test(el.textContent))),false);
    assert.equal(await page.locator('.hd-date').evaluateAll(els=>els.some(el=>/[：:]/.test(el.textContent))),false);
    const positionBounds=await page.locator('.hd-reading-card').evaluateAll(els=>els.map(el=>({label:el.querySelector('.hd-kind').getBoundingClientRect().bottom,card:el.querySelector('.hd-thumb').getBoundingClientRect().top})));
    assert.ok(positionBounds.every(r=>r.label<r.card));
    const figures=await page.locator('.hd-cards .hd-reading-card').evaluateAll(els=>els.map(el=>{const r=el.querySelector('.hd-thumb').getBoundingClientRect(),cap=el.querySelector('figcaption').getBoundingClientRect();return {x:r.x,y:r.y,bottom:r.bottom,captionTop:cap.top}}));
    assert.equal(figures.length,5);assert.ok(figures.every(r=>r.captionTop>=r.bottom+5));assert.ok(figures.slice(0,3).every(r=>Math.abs(r.y-figures[0].y)<1));assert.ok(figures.slice(3).every(r=>Math.abs(r.y-figures[3].y)<1&&r.y>figures[0].y));
    await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('.hd-scroll')).opacity)===1&&[...document.querySelectorAll('.hd-cards img')].every(i=>i.complete&&i.naturalWidth>0));
    if(output)await page.screenshot({path:path.join(output,'history-caption-birthday.png'),fullPage:true});
    await page.evaluate(()=>{window.positions=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(text,x,y,...rest){if(['年','月','日','业力','流年'].includes(text))window.positions.push({text,x,y});return f.call(this,text,x,y,...rest)}});
    await page.locator('.hd-share').click();await page.locator('#shareOv').waitFor({state:'visible'});
    const positions=await page.evaluate(()=>window.positions);assert.equal(positions.length,5);assert.equal(positions[0].y,positions[2].y);assert.equal(positions[3].y,positions[4].y);assert.ok(positions[3].y>positions[0].y);assert.ok(positions[3].x<375&&positions[4].x>375);
    if(output)fs.writeFileSync(path.join(output,'birthday-share-3-2.png'),Buffer.from((await page.locator('#shareImg').getAttribute('src')).split(',')[1],'base64'));
    await context.close();
  });

  await test('card backs need no network during fan, flight, slots and reveal; faces decode before flipping',async()=>{
    const context=await browser.newContext({viewport:{width:402,height:760}});
    await context.addInitScript(()=>{
      localStorage.setItem('lx-guide-done','1');localStorage.setItem('lx-icon-notice-v2','1');localStorage.setItem('lx-prefs',JSON.stringify({spread:'3',minor:false}));
      const decode=HTMLImageElement.prototype.decode;let held=false;
      HTMLImageElement.prototype.decode=function(){const ready=decode.call(this);if(this.hasAttribute('data-card-src')&&!held){held=true;return ready.then(()=>new Promise(resolve=>{window.releaseFace=resolve}))}return ready};
    });
    let backRequests=0;await context.route('**/card-back.*.webp',route=>{backRequests++;return route.abort()});
    const page=await context.newPage();await page.goto(url);await page.locator('#appLoading').waitFor({state:'hidden'});
    assert.equal(await page.locator('.fcard img').count(),0);
    await page.locator('.fcard[data-key="M01"]').dispatchEvent('click');
    assert.equal(await page.locator('.flyghost .back-art').evaluate(el=>getComputedStyle(el).backgroundImage.includes('data:image/webp;base64,')),true);
    await page.waitForTimeout(510);assert.equal(await page.locator('.slot.done .back-art').count(),1);
    await pick(page,['M02','M03']);await page.waitForFunction(()=>typeof window.releaseFace==='function');
    const card=page.locator('#rvRow .rcard').first();await card.locator('.flip').click();
    assert.equal(await card.locator('.flip').getAttribute('aria-busy'),'true');assert.equal(await card.evaluate(el=>el.classList.contains('flipped')),false);
    assert.equal(await card.locator('.face.back .back-art').evaluate(el=>getComputedStyle(el).backgroundImage.includes('data:image/webp;base64,')),true);
    await page.evaluate(()=>window.releaseFace());await card.locator('.front img').waitFor({state:'visible'});await page.waitForFunction(()=>document.querySelector('#rvRow .rcard').classList.contains('flipped'));
    assert.equal(await card.evaluate(el=>el.classList.contains('front-ready')),true);
    assert.equal(await card.locator('.front img').evaluate(el=>el.complete&&el.naturalWidth>0),true);
    assert.equal(backRequests,0);
    if(output)await page.screenshot({path:path.join(output,'decoded-back-and-face.png')});
    await context.close();
  });

  await test('selection prepares the real face nodes before results; warm clicks flip synchronously',async()=>{
    const context=await browser.newContext({viewport:{width:402,height:760}});
    await context.addInitScript(()=>{
      localStorage.setItem('lx-guide-done','1');localStorage.setItem('lx-icon-notice-v2','1');localStorage.setItem('lx-prefs',JSON.stringify({spread:'3',minor:false}));
      window.faceDecodes=[];const decode=HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode=function(){if(this.hasAttribute('data-card-src'))window.faceDecodes.push({node:this,connected:this.isConnected});return decode.call(this)};
    });
    const page=await context.newPage();let requests=0;await context.route(/\/M0[123]\.[^/]+\.webp$/,route=>{requests++;return route.continue()});
    await page.goto(url);await page.locator('#appLoading').waitFor({state:'hidden'});
    await page.locator('.fcard[data-key="M01"]').dispatchEvent('click');
    await page.waitForFunction(()=>window.faceDecodes.some(d=>d.node.dataset.cardSrc.includes('/M01.')&&d.node.complete&&d.node.naturalWidth>0));
    assert.equal(await page.locator('#draw').isVisible(),true);
    assert.equal(await page.evaluate(()=>window.faceDecodes.find(d=>d.node.dataset.cardSrc.includes('/M01.')).connected),false);
    await page.waitForTimeout(350);await pick(page,['M02','M03']);
    await page.waitForFunction(()=>[...document.querySelectorAll('#rvRow .rcard')].every(el=>el.classList.contains('front-ready')));
    assert.equal(await page.evaluate(()=>document.querySelector('#rvRow .front img')===window.faceDecodes.find(d=>d.node.dataset.cardSrc.includes('/M01.')).node),true);
    await page.waitForFunction(()=>window.faceDecodes.some(d=>d.node.dataset.cardSrc.includes('/M06.')));
    const before=await page.evaluate(()=>window.faceDecodes.length);
    const fast=await page.locator('#rvRow .rcard').first().evaluate(card=>{card.querySelector('.flip').click();return {flipped:card.classList.contains('flipped'),busy:card.querySelector('.flip').getAttribute('aria-busy')}});
    assert.equal(fast.flipped,true);assert.equal(fast.busy,null);
    assert.equal(await page.evaluate(()=>window.faceDecodes.length),before);assert.equal(requests,3);
    for(const card of (await page.locator('#rvRow .rcard .flip').all()).slice(1))await card.click();
    await page.locator('#rvHidden').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>document.querySelector('#hCard .front img')===window.faceDecodes.find(d=>d.node.dataset.cardSrc.includes('/M06.')).node),true);
    await context.close();
  });

  await test('dark artwork is a dedicated normal-color asset without CSS or Canvas inversion',async()=>{
    const {page,context}=await reading({spread:'1'});await page.locator('#themeBtn').click();
    const artwork=await page.locator('.brand-whale').evaluate(img=>({src:img.src,filter:getComputedStyle(img).filter,blend:getComputedStyle(img).mixBlendMode}));
    assert.ok(artwork.src.includes('app-icon-orca-dark.'));assert.equal(artwork.filter,'none');assert.equal(artwork.blend,'normal');
    assert.ok((await page.locator('.whale-breath').evaluate(el=>getComputedStyle(el).backgroundImage)).includes('whale-breath-dark-strip.'));
    assert.equal(await page.locator('.whale-breath').evaluate(el=>getComputedStyle(el).filter),'none');
    await pick(page,['M19']);await flip(page);
    await page.evaluate(()=>{window.inversions=[];const proto=CanvasRenderingContext2D.prototype;for(const key of ['filter','globalCompositeOperation']){const original=Object.getOwnPropertyDescriptor(proto,key);if(original?.set)Object.defineProperty(proto,key,{...original,set(value){if(String(value).includes('invert')||value==='screen')window.inversions.push(value);original.set.call(this,value)}})}});
    await page.locator('#shareBtn').click();await page.locator('#shareOv').waitFor({state:'visible'});assert.deepEqual(await page.evaluate(()=>window.inversions),[]);
    if(output)fs.writeFileSync(path.join(output,'normal-dark-art-share.png'),Buffer.from((await page.locator('#shareImg').getAttribute('src')).split(',')[1],'base64'));
    await context.close();
  });


  await test('spread, question entry, empty slots and fan share one centered vertical axis',async()=>{
    const {page,context}=await reading();
    for(const size of [{width:390,height:844},{width:320,height:568}]){
      await page.setViewportSize(size);await page.waitForTimeout(100);
      const boxes=await page.evaluate(()=>['spreadInd','questionOpen','slots','fanWrap'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return {id,cx:r.x+r.width/2,y:r.y,bottom:r.bottom}}));
      assert.ok(boxes.every(b=>Math.abs(b.cx-size.width/2)<2),JSON.stringify(boxes));
      assert.ok(boxes.slice(1).every((b,i)=>b.y>=boxes[i].bottom-1),JSON.stringify(boxes));
    }
    await context.close();
  });

  await test('question modal wraps long text, confirms or cancels edits, restores focus and survives small viewports',async()=>{
    const {page,context}=await reading({spread:'1'});
    assert.equal(await page.locator('#questionInput').isVisible(),false);
    await openQuestion(page);
    assert.equal(await page.locator('#questionOv').evaluate(el=>el.matches(':modal')),true);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'questionInput');
    const long='面对现在的工作和未来的生活我应该怎样做出更适合自己的选择？'.repeat(5);
    await page.locator('#questionInput').fill(long);
    const expected=Array.from(long).slice(0,120).join('');
    assert.equal(await page.locator('#questionInput').inputValue(),expected);
    assert.equal(await page.locator('#questionCount').innerText(),'120 / 120');
    const geometry=await page.locator('#questionInput').evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.clientHeight,scrollHeight:el.scrollHeight}));
    assert.ok(geometry.scrollHeight>geometry.height);assert.ok(geometry.scrollWidth<=geometry.width+1);
    await page.locator('#questionForm button[type=submit]').click();
    assert.equal(await page.locator('#questionOv').isVisible(),false);
    await page.waitForFunction(()=>document.activeElement.id==='questionOpen');
    assert.equal(await page.locator('#readingQuestion').innerText(),expected);
    await openQuestion(page);await page.locator('#questionInput').fill('这次取消');await page.locator('#questionCancel').click();
    assert.equal(await page.locator('#readingQuestion').innerText(),expected);
    await openQuestion(page);assert.equal(await page.locator('#questionInput').inputValue(),expected);
    await page.locator('#questionInput').fill('Esc 也取消');await page.keyboard.press('Escape');
    assert.equal(await page.locator('#questionOv').isVisible(),false);assert.equal(await page.locator('#readingQuestion').innerText(),expected);
    await openQuestion(page);await page.locator('#questionInput').fill('第一行');await page.keyboard.press('Enter');await page.keyboard.type('second line');
    assert.equal(await page.locator('#questionOv').isVisible(),true);assert.ok((await page.locator('#questionInput').inputValue()).includes('\n'));
    await page.locator('#questionInput').fill('🐋'.repeat(121));assert.equal(Array.from(await page.locator('#questionInput').inputValue()).length,120);
    await page.locator('#questionCancel').click();
    for(const dark of [false,true]){
      if(dark)await page.locator('#themeBtn').click();
      await openQuestion(page);
      await page.setViewportSize({width:320,height:360});
      await page.waitForTimeout(100);
      const box=await page.locator('#questionOv').boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=321&&box.y+box.height<=361,JSON.stringify(box));
      await page.locator('#questionForm button[type=submit]').scrollIntoViewIfNeeded();
      const action=await page.locator('#questionForm button[type=submit]').boundingBox();assert.ok(action.y>=0&&action.y+action.height<=361);
      if(output)await page.screenshot({path:path.join(output,'question-modal-'+(dark?'dark':'light')+'.png')});
      await page.locator('#questionCancel').click();await page.setViewportSize({width:390,height:844});
    }
    await pick(page,['M01']);assert.equal(await page.locator('#readingQuestion').innerText(),expected);await flip(page);
    assert.equal((await history(page))[0].question,expected);
    await context.close();
  });

  await test('question editing keeps one system font and never downloads question fonts while typing',async()=>{
    const {page,context}=await reading();let requests=0;
    await context.route('**/fonts/question-woodblock/*.woff2',route=>{requests++;return route.continue()});
    await openQuestion(page);
    const before=await page.locator('#questionInput').evaluate(el=>getComputedStyle(el).fontFamily);
    for(const text of ['永明问题','转职去留怎么选择','龘🐋AB']){
      await page.locator('#questionInput').fill(text);await page.waitForTimeout(100);
      assert.equal(await page.locator('#questionInput').evaluate(el=>getComputedStyle(el).fontFamily),before);
    }
    assert.ok(before.includes('system-ui'));assert.equal(requests,0);
    for(const selector of ['#questionTitle','#questionHint','#questionCount','#questionCancel','#questionForm button[type=submit]'])assert.ok((await page.locator(selector).evaluate(el=>getComputedStyle(el).fontFamily)).includes('OrcaWoodblock'));
    assert.ok(parseFloat(await page.locator('#questionPlaceholder').evaluate(el=>getComputedStyle(el).fontSize))<=12);
    assert.equal(await page.locator('#questionOpen').evaluate(el=>getComputedStyle(el).fontFamily.includes('OrcaWoodblock')),true);
    await page.locator('#questionCancel').click();await context.close();
  });

  await test('questions stay local, wrap with supplied woodblock fonts, and persist through extra cards, history and shares',async()=>{
    const {page,context}=await reading({spread:'1'});
    const question=('转职 & 去留 <img src=x onerror=alert(1)> 🐋，接下来应该怎么做？').repeat(3);
    const expected=Array.from(question).slice(0,120).join('').replace(/\s+/gu,' ').trim();
    const fontsBefore=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>/\.woff2?/.test(r.name)).length);
    await setQuestion(page,question);
    await pick(page,['M10']);
    assert.equal(await page.locator('#readingQuestion').innerText(),expected);
    assert.equal(await page.locator('#questionEditor').isVisible(),false);
    assert.ok((await page.locator('#readingQuestion').evaluate(el=>getComputedStyle(el).fontFamily)).includes('OrcaQuestionWoodblock'));
    await flip(page);const original=(await history(page))[0];assert.equal(original.question,expected);
    await page.locator('.wheel-action').click();await page.locator('#rvExtra .flip').click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('lx-history'))[0].cards.length===2);
    const updated=(await history(page))[0];assert.equal(updated.id,original.id);assert.equal(updated.question,expected);
    await page.evaluate(()=>{window.textDraws=[];window.shareGeometry=[];const p=CanvasRenderingContext2D.prototype,original=p.fillText,draw=p.drawImage,fill=p.fillRect;p.fillText=function(text,x,y,...rest){window.textDraws.push({text,x,y,font:this.font,width:this.measureText(text).width,height:this.canvas.height});return original.call(this,text,x,y,...rest)};p.drawImage=function(img,x,y,w,h,...rest){if(img.naturalWidth===img.naturalHeight&&img.naturalWidth>=180)window.shareGeometry.push({kind:'whale',x,y,w,h,height:this.canvas.height});return draw.call(this,img,x,y,w,h,...rest)};p.fillRect=function(x,y,w,h){if(x===556&&w===132&&h===132)window.shareGeometry.push({kind:'qr',x,y,w,h,height:this.canvas.height});return fill.call(this,x,y,w,h)}});
    await page.locator('#shareBtn').click();await page.locator('#shareOv').waitFor({state:'visible'});
    async function checkShare(){
      const texts=await page.evaluate(()=>window.textDraws),questionLines=texts.filter(t=>t.font.includes('OrcaQuestionWoodblock'));
      assert.equal(questionLines.map(t=>t.text).join(''),expected);assert.ok(questionLines.length>1);
      assert.ok(questionLines.every(t=>t.width<=626&&t.x===375));
      assert.ok(texts.some(t=>t.text==='让直觉，浮出水面'));
      const brands=texts.filter(t=>t.text==='鲸灵匣');assert.equal(brands.length,1);assert.ok(brands[0].y>brands[0].height-258);
      assert.equal(texts.some(t=>t.text.includes('T A R O T')||t.text.includes('扫码')),false);
      const geometry=await page.evaluate(()=>window.shareGeometry),whale=geometry.find(r=>r.kind==='whale'),qr=geometry.find(r=>r.kind==='qr');
      assert.ok(whale&&qr);assert.equal(whale.y+whale.h/2,qr.y+qr.h/2);assert.equal(qr.y+qr.h/2,qr.height-160);
    }
    await checkShare();
    if(output)fs.writeFileSync(path.join(output,'question-share.png'),Buffer.from((await page.locator('#shareImg').getAttribute('src')).split(',')[1],'base64'));
    await page.locator('#shareClose').click();await page.locator('#historyBtn').click();
    assert.equal(await page.locator('.hd-question').innerText(),expected);assert.equal(await page.locator('.hd-question img').count(),0);
    await page.evaluate(()=>{window.textDraws=[];window.shareGeometry=[]});await page.locator('.hd-share').click();await page.locator('#shareOv').waitFor({state:'visible'});await checkShare();
    await page.locator('#shareClose').click();await page.locator('#drawBtn').click();await page.locator('#reShuffle').click();
    assert.equal(await page.locator('#questionPreview').innerText(),expected);assert.equal(await page.locator('#questionEditor').isVisible(),true);
    await setQuestion(page,'   ');await pick(page,['M01']);await flip(page);
    assert.equal(await page.locator('#readingQuestion').isVisible(),false);assert.equal((await history(page))[0].question,undefined);
    await page.locator('#historyBtn').click();assert.equal(await page.locator('.hd-item').first().locator('.hd-question').count(),0);
    const fontsAfter=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>/\.woff2?/.test(r.name)).length);assert.ok(fontsAfter>fontsBefore);const fontUse=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/fonts/question-woodblock/')));assert.ok(fontUse.length<50);assert.ok(fontUse.reduce((n,r)=>n+(r.encodedBodySize||0),0)<2000000);
    await context.close();
  });

  await test('question uses actual supplied woodblock glyphs rather than a declared local family or sans fallback',async()=>{
    const {page,context}=await reading({spread:'1'});
    let externalFonts=0;await context.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//,route=>{externalFonts++;return route.abort()});
    await setQuestion(page,'永明问题');await pick(page,['M01']);
    const proof=await page.evaluate(async()=>{
      const {loadQuestionFont}=await import('./js/question-font.js');const loaded=await loadQuestionFont('永明问题');
      const matches=(range,cp)=>range.split(',').some(raw=>{const r=raw.trim().replace('U+','').split('-');return cp>=parseInt(r[0],16)&&cp<=parseInt(r[r.length-1],16)});
      let source;
      function scan(sheet){for(const rule of sheet.cssRules){if(rule.styleSheet)scan(rule.styleSheet);if(rule.type===CSSRule.FONT_FACE_RULE&&rule.style.fontFamily.includes('OrcaQuestionWoodblock')&&matches(rule.style.unicodeRange,0x6c38))source={src:rule.style.src,base:sheet.href};}}
      for(const sheet of document.styleSheets)scan(sheet);
      const url=new URL(source.src.match(/url\(["']?([^"')]+)/)[1],source.base).href;
      const reference=new FontFace('IndependentWoodblockReference','url("'+url+'")',{weight:'400'});await reference.load();document.fonts.add(reference);
      async function raster(family){const cv=document.createElement('canvas');cv.width=96;cv.height=96;const g=cv.getContext('2d');g.font='400 64px '+family;g.fillText('永',8,72);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',g.getImageData(0,0,96,96).data))).map(n=>n.toString(16).padStart(2,'0')).join('');}
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return {faces:loaded.length,loaded:loaded.every(f=>f.status==='loaded'),actual:await raster('OrcaQuestionWoodblock'),reference:await raster('IndependentWoodblockReference'),sans:await raster('sans-serif')};
    });
    assert.ok(proof.faces>0&&proof.loaded);assert.equal(proof.actual,proof.reference);assert.notEqual(proof.actual,proof.sans);assert.equal(externalFonts,0);
    if(browser.browserType().name()==='chromium'){
      const cdp=await context.newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');const doc=await cdp.send('DOM.getDocument'),node=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#readingQuestion'});
      const fonts=await cdp.send('CSS.getPlatformFontsForNode',{nodeId:node.nodeId});assert.ok(fonts.fonts.some(f=>f.isCustomFont&&f.familyName.includes('OrcaQuestionWoodblock')&&f.glyphCount>=1),JSON.stringify(fonts));
    }
    if(output)await page.screenshot({path:path.join(output,'actual-woodblock-question.png'),fullPage:true});
    await context.close();
  });

  await test('share waits for question glyph subsets instead of exporting fallback text',async()=>{
    const {page,context}=await reading({spread:'1'});
    let release,requested=0;const gate=new Promise(resolve=>release=resolve);
    await context.route('**/fonts/question-woodblock/*.woff2',async route=>{requested++;await gate;await route.continue()});
    await setQuestion(page,'龘');await pick(page,['M01']);await flip(page);await page.locator('#shareBtn').click();
    await page.waitForFunction(()=>document.fonts.status==='loading');await page.waitForTimeout(200);
    assert.ok(requested>0);assert.equal(await page.locator('#shareOv').isVisible(),false);
    release();await page.locator('#shareOv').waitFor({state:'visible'});
    assert.ok((await page.locator('#shareImg').getAttribute('src')).startsWith('data:image/png;'));
    const faces=await page.evaluate(()=>document.fonts.load('400 22px OrcaQuestionWoodblock','龘'));assert.ok(faces.length>0);
    await context.close();
  });

  await test('history thumbnails are actually visible after opening, scrolling and reopening, including deferred hidden-lazy decodes',async()=>{
    for(const deferHiddenLazy of [false,true]){
      const context=await browser.newContext({viewport:{width:402,height:760},isMobile:true,hasTouch:true});
      await context.addInitScript(defer=>{
        localStorage.setItem('lx-guide-done','1');localStorage.setItem('lx-icon-notice-v2','1');
        const first={id:'history-main-hidden-extra',ts:Date.now(),spread:'3',cards:[{key:'M01',cn:'I · 魔术师'},{key:'M02',cn:'II · 女祭司'},{key:'M10',cn:'X · 命运之轮'},{key:'M13',cn:'XIII',hid:true},{key:'M19',cn:'XVIIII · 太阳',extra:true}]};
        const rows=Array.from({length:12},(_,i)=>({id:'history-scroll-'+i,ts:Date.now()-60000*(i+1),spread:'1',cards:[{key:'M'+String(i+3).padStart(2,'0'),cn:'测试牌'}]}));
        rows.unshift(first);rows.push({id:'history-birthday',ts:Date.now()-86400000,spread:'bday',cards:['年','月','日','业力','流年'].map((position,i)=>({key:'M'+String(i+15).padStart(2,'0'),cn:'测试牌',position}))});
        localStorage.setItem('lx-history',JSON.stringify(rows));window.hiddenLazyDecodes=0;
        if(defer){const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){if(this.closest('.hd-thumb')&&this.hidden&&this.loading==='lazy'){window.hiddenLazyDecodes++;return new Promise(()=>{})}return decode.call(this)}}
      },deferHiddenLazy);
      const page=await context.newPage();await page.goto(url);await page.locator('#appLoading').waitFor({state:'hidden'});
      const original=await history(page);await page.locator('#historyBtn').click();
      async function visibleCardImages(selector,count){
        await page.waitForFunction(({selector,count})=>{const imgs=[...document.querySelectorAll(selector)];return imgs.length===count&&imgs.every(img=>!img.hidden&&getComputedStyle(img).display!=='none'&&img.complete&&img.naturalWidth>0&&img.getBoundingClientRect().width>0)},{selector,count},{timeout:3000});
      }
      await visibleCardImages('.hd-item:first-child .hd-thumb img',5);
      assert.equal(await page.locator('.hd-item:first-child .hd-secondary img').count(),2);
      await page.locator('#historyScroll').evaluate(el=>el.scrollTop=el.scrollHeight);
      await visibleCardImages('.hd-item:last-of-type .hd-thumb img',5);
      await page.locator('#historyScroll').evaluate(el=>el.scrollTop=0);await visibleCardImages('.hd-item:first-child .hd-thumb img',5);
      await page.locator('#drawBtn').click();await page.locator('#historyBtn').click();
      await page.locator('#historyScroll').evaluate(el=>el.scrollTop=0);await visibleCardImages('.hd-item:first-child .hd-thumb img',5);
      assert.deepEqual(await history(page),original);assert.equal(await page.evaluate(()=>window.hiddenLazyDecodes),0);
      if(output&&deferHiddenLazy)await page.screenshot({path:path.join(output,'history-real-visible-thumbnails.png')});
      await context.close();
    }
  });

  await test('history image failure offers recovery without losing the record',async()=>{
    const {page,context}=await reading({spread:'1'});let recover=false;
    await context.route('**/M21.*.webp',route=>recover?route.continue():route.fulfill({status:503,body:'temporary failure'}));
    const record={id:'history-retry',ts:Date.now(),spread:'1',cards:[{key:'M21',cn:'XXI · 世界'}]};
    await page.evaluate(r=>localStorage.setItem('lx-history',JSON.stringify([r])),record);await page.locator('#historyBtn').click();
    await page.locator('.hd-image-retry').waitFor({state:'visible',timeout:4000});assert.deepEqual(await history(page),[record]);
    recover=true;await page.locator('.hd-image-retry').click();await page.waitForFunction(()=>{const img=document.querySelector('.hd-thumb img');return img&&!img.hidden&&img.complete&&img.naturalWidth>0});
    assert.equal(await page.locator('.hd-image-retry').isVisible(),false);assert.deepEqual(await history(page),[record]);
    await context.close();
  });

  await test('spread chooser has 6 spreads; seasons uses per-suit pools, quincunx layout, locks minor toggle, and shares quincunx',async()=>{
    const {page,context}=await reading({minor:true,rev:true,spread:'3'});
    await page.evaluate(()=>{window.__origRandom=Math.random;Math.random=()=>.1;});
    await page.locator('#spreadInd').click();
    assert.equal(await page.locator('.sp-head').count(),6);
    assert.equal(await page.locator('.sp-head').nth(0).innerText(),'');
    assert.equal(await page.locator('.sp-head').nth(1).innerText(),'');
    assert.equal(await page.locator('.sp-head').nth(2).innerText(),'');
    assert.equal((await page.locator('#bdayHead').innerText()).trim(),'生日牌阵');
    assert.equal((await page.locator('#seasonsHead').innerText()).trim(),'四季牌阵');
    assert.equal((await page.locator('#yearHead').innerText()).trim(),'年轮牌阵');
    await page.locator('#seasonsHead').click();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lx-prefs')).spread),'seasons');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lx-prefs')).minor),true);
    await page.locator('#spreadInd').click();
    assert.equal(await page.locator('#tMinor').isDisabled(),true);
    await page.locator('#spreadClose').click();

    const poolKeys=()=>page.locator('.fcard').evaluateAll(els=>els.map(e=>e.dataset.key));
    const checkQuincunx=async(selector)=>{
      for(const [width,height] of [[320,568],[390,844],[430,932],[844,390],[1440,900]]){
        await page.setViewportSize({width,height});await page.waitForTimeout(80);
        const res=await page.evaluate(sel=>{
          const map={};
          for(const el of document.querySelectorAll(sel)){
            const r=el.getBoundingClientRect();
            map[el.dataset.area]={l:r.left,r:r.right,t:r.top,b:r.bottom,cx:(r.left+r.right)/2,cy:(r.top+r.bottom)/2};
          }
          const areas=Object.keys(map);
          let overlap=false;
          for(let i=0;i<areas.length;i++)for(let j=i+1;j<areas.length;j++){
            const a=map[areas[i]],b=map[areas[j]];
            if(a.l<b.r-1&&a.r>b.l+1&&a.t<b.b-1&&a.b>b.t+1)overlap=true;
          }
          return {map,overlap,overflow:document.documentElement.scrollWidth>innerWidth};
        },selector);
        assert.equal(res.overflow,false,'overflow at '+width+'x'+height);
        assert.equal(res.overlap,false,'overlap at '+width+'x'+height+': '+JSON.stringify(res.map));
        const m=res.map;
        assert.ok(m.tl.cx<m.center.cx&&m.center.cx<m.tr.cx,'horizontal center order at '+width+'x'+height);
        assert.ok(m.bl.cx<m.center.cx&&m.center.cx<m.br.cx,'bottom horizontal order at '+width+'x'+height);
        assert.ok(m.tl.cy<m.center.cy&&m.center.cy<m.bl.cy,'left vertical order at '+width+'x'+height);
        assert.ok(m.tr.cy<m.center.cy&&m.center.cy<m.br.cy,'right vertical order at '+width+'x'+height);
      }
      await page.setViewportSize({width:390,height:844});await page.waitForTimeout(80);
    };

    assert.ok((await page.locator('#fanPrompt').innerText()).includes('已选 0 / 5 · 核心 · 大阿尔卡纳'));
    let keys=await poolKeys();assert.equal(keys.length,22);assert.ok(keys.every(k=>/^M\d\d$/.test(k)));
    await checkQuincunx('#slots .slot');
    if(output)await page.screenshot({path:path.join(output,'seasons-draw.png')});

    const pickOne=async key=>{
      const card=page.locator('#fanTrack .fcard[data-key="'+key+'"]');
      await card.evaluate(el=>el.scrollIntoView({block:'nearest',inline:'center'}));
      await card.dispatchEvent('click');
      await page.waitForTimeout(510);
    };
    await pickOne('M10');
    assert.ok((await page.locator('#fanPrompt').innerText()).includes('已选 1 / 5 · 圣杯·水'));
    keys=await poolKeys();assert.equal(keys.length,14);assert.ok(keys.every(k=>k.startsWith('cup_')));
    await page.setViewportSize({width:1440,height:900});await page.waitForTimeout(100);
    const fanMid=await page.evaluate(()=>{
      const rs=[...document.querySelectorAll('.fcard')].filter(el=>getComputedStyle(el).visibility==='visible').map(el=>el.getBoundingClientRect());
      return (Math.min(...rs.map(r=>r.left))+Math.max(...rs.map(r=>r.right)))/2;
    });
    assert.ok(Math.abs(fanMid-720)<=25,'14-card fan must be centered at 1440px, got '+fanMid);
    await page.setViewportSize({width:390,height:844});await page.waitForTimeout(80);
    await pickOne('cup_01');
    assert.ok((await page.locator('#fanPrompt').innerText()).includes('已选 2 / 5 · 金币·土'));
    keys=await poolKeys();assert.equal(keys.length,14);assert.ok(keys.every(k=>k.startsWith('coin_')));
    await pickOne('coin_09');
    assert.ok((await page.locator('#fanPrompt').innerText()).includes('已选 3 / 5 · 权杖·火'));
    keys=await poolKeys();assert.equal(keys.length,14);assert.ok(keys.every(k=>k.startsWith('wand_')));
    await pickOne('wand_01');
    assert.ok((await page.locator('#fanPrompt').innerText()).includes('已选 4 / 5 · 宝剑·风'));
    keys=await poolKeys();assert.equal(keys.length,14);assert.ok(keys.every(k=>k.startsWith('sword_')));
    await pickOne('sword_01');
    await page.locator('#reveal').waitFor({state:'visible'});
    await page.locator('#rvRow').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
    await checkQuincunx('#rvRow .rcard');

    await flip(page);
    assert.deepEqual(await page.locator('#rvRow .rposition').allTextContents(),['核心','圣杯·水','金币·土','权杖·火','宝剑·风']);
    assert.equal(await page.locator('#rvRow .rcard[data-area="bl"] .rname').innerText(),'VIIII · 钱币');
    assert.equal(await page.locator('#rvHidden').isVisible(),false);
    assert.equal(await page.locator('.wheel-action').count(),0);
    await page.locator('#rvRow .rcard[data-area="center"] .straighten').click();
    await page.waitForTimeout(400);
    const rec=(await history(page))[0];
    assert.equal(rec.spread,'seasons');
    assert.equal(rec.cards.length,5);
    assert.equal(rec.cards[0].rev,true);assert.equal(rec.cards[0].uprighted,true);
    if(output)await page.screenshot({path:path.join(output,'seasons-reveal.png'),fullPage:true});

    await page.evaluate(()=>{if(window.__origRandom)Math.random=window.__origRandom;window.drawn=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,...a){window.drawn.push(t);return f.call(this,t,...a)}});
    await page.locator('#shareBtn').click();await page.locator('#shareOv').waitFor({state:'visible'});
    const drawn=await page.evaluate(()=>window.drawn);
    for(const pos of ['核心','圣杯·水','金币·土','权杖·火','宝剑·风'])assert.ok(drawn.includes(pos),'share missing '+pos);
    assert.ok(drawn.includes('VIIII · 钱币'));
    if(output)fs.writeFileSync(path.join(output,'seasons-share.png'),Buffer.from((await page.locator('#shareImg').getAttribute('src')).split(',')[1],'base64'));
    await page.locator('#shareClose').click();

    await page.locator('#historyBtn').click();
    assert.equal((await page.locator('.hd-spread').first().innerText()).trim(),'四季牌阵');
    await page.waitForFunction(()=>[...document.querySelectorAll('.hd-item:first-child .hd-thumb img')].every(img=>!img.hidden&&img.complete&&img.naturalWidth>0));
    await page.evaluate(()=>window.drawn=[]);
    await page.locator('.hd-share').first().click();await page.locator('#shareOv').waitFor({state:'visible'});
    const redrawn=await page.evaluate(()=>window.drawn);
    for(const pos of ['核心','圣杯·水','金币·土','权杖·火','宝剑·风'])assert.ok(redrawn.includes(pos),'reshare missing '+pos);
    await page.locator('#shareClose').click();

    // Switching back to a regular spread restores minor toggle & preference.
    await page.locator('#drawBtn').click();
    await page.locator('#spreadInd').click();
    await page.locator('.sp-row[data-s="3"] .sp-head').click();
    assert.equal(await page.locator('.fcard').count(),78);
    await page.locator('#spreadInd').click();
    assert.equal(await page.locator('#tMinor').isDisabled(),false);
    assert.equal(await page.locator('#tMinor').isChecked(),true);
    await context.close();
  });

  await test('year wheel uses 22 majors, clock and 12-house tabs, live switching, history and geometric shares',async()=>{
    const {page,context}=await reading({minor:true,rev:true,spread:'3'});
    await page.evaluate(()=>{window.__origRandom=Math.random;Math.random=()=>.1;});
    assert.equal(await page.locator('#yearModeTabs').isVisible(),false);
    await page.locator('#spreadInd').click();
    await page.locator('#yearHead').click();
    assert.equal(await page.locator('#yearModeTabs').isVisible(),true);
    assert.equal(await page.locator('#yearModeClock').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('#yearModeHouses').getAttribute('aria-selected'),'false');
    assert.equal(await page.locator('.fcard').count(),22);
    assert.ok(await page.locator('.fcard').evaluateAll(els=>els.every(e=>/^M\d\d$/.test(e.dataset.key))));
    assert.ok((await page.locator('#fanPrompt').innerText()).includes('已选 0 / 12 · 1月'));
    await page.locator('#spreadInd').click();
    assert.equal(await page.locator('#tMinor').isDisabled(),true);
    await page.locator('#spreadClose').click();

    const checkWheel=async(selector,mode)=>{
      const geo=await page.evaluate(sel=>{
        const boxes=[...document.querySelectorAll(sel)].map((el,i)=>{
          const r=el.getBoundingClientRect();
          return {i,l:r.left,r:r.right,t:r.top,b:r.bottom,cx:(r.left+r.right)/2,cy:(r.top+r.bottom)/2};
        });
        let overlap=null;
        for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
          const a=boxes[i],b=boxes[j];
          if(a.l<b.r-0.5&&a.r>b.l+0.5&&a.t<b.b-0.5&&a.b>b.t+0.5)overlap=[i,j,a,b];
        }
        return {boxes,overlap,overflow:document.documentElement.scrollWidth>innerWidth};
      },selector);
      assert.equal(geo.overflow,false,'year overflow ('+mode+')');
      assert.equal(geo.overlap,null,'year overlap ('+mode+'): '+JSON.stringify(geo.overlap));
      const b=geo.boxes;
      if(mode==='clock'){
        assert.ok(b.every((x,i)=>i===11||b[11].cy<x.cy),'12月 must be topmost');
        assert.ok(b.every((x,i)=>i===5||b[5].cy>x.cy),'6月 must be bottommost');
        assert.ok(b.every((x,i)=>i===2||b[2].cx>x.cx),'3月 must be rightmost');
        assert.ok(b.every((x,i)=>i===8||b[8].cx<x.cx),'9月 must be leftmost');
        assert.ok(Math.abs(b[11].cx-b[5].cx)<2,'12月 & 6月 vertically aligned');
        assert.ok(Math.abs(b[2].cy-b[8].cy)<2,'3月 & 9月 horizontally aligned');
        assert.ok(b[0].cx>b[11].cx&&b[0].cx<b[1].cx&&b[0].cy>b[11].cy&&b[0].cy<b[1].cy,'1月 must sit at 1 o-clock');
      }else{
        assert.ok(b.every((x,i)=>i===0||b[0].cx<x.cx),'1宫 must be leftmost (9 o-clock)');
        assert.ok(b.every((x,i)=>i===3||b[3].cy>x.cy),'4宫 must be bottommost (6 o-clock)');
        assert.ok(b.every((x,i)=>i===6||b[6].cx>x.cx),'7宫 must be rightmost (3 o-clock)');
        assert.ok(b.every((x,i)=>i===9||b[9].cy<x.cy),'10宫 must be topmost (12 o-clock)');
        assert.ok(Math.abs(b[9].cx-b[3].cx)<2,'10宫 & 4宫 vertically aligned');
        assert.ok(Math.abs(b[0].cy-b[6].cy)<2,'1宫 & 7宫 horizontally aligned');
        assert.ok(b[1].cy>b[0].cy&&b[1].cx>b[0].cx,'2宫 must sit below & right of 1宫 (8 o-clock)');
        assert.ok(b[11].cy<b[0].cy&&b[11].cx>b[0].cx,'12宫 must sit above & right of 1宫 (10 o-clock)');
      }
    };
    const checkShareWheel=(drawn,labels,mode)=>{
      const byLabel={};
      for(const d of drawn){
        if(!labels.includes(d.text))continue;
        if(!byLabel[d.text]||d.y<byLabel[d.text].y)byLabel[d.text]=d;
      }
      for(const l of labels)assert.ok(byLabel[l],'share missing '+l);
      const pts=labels.map(l=>byLabel[l]);
      if(mode==='clock'){
        assert.ok(pts.every((p,i)=>i===11||pts[11].y<p.y),'share 12月 must be topmost');
        assert.ok(pts.every((p,i)=>i===5||pts[5].y>p.y),'share 6月 must be bottommost');
        assert.ok(pts.every((p,i)=>i===2||pts[2].x>p.x),'share 3月 must be rightmost');
        assert.ok(pts.every((p,i)=>i===8||pts[8].x<p.x),'share 9月 must be leftmost');
        assert.ok(pts[0].x>pts[11].x&&pts[0].x<pts[1].x&&pts[0].y>pts[11].y&&pts[0].y<pts[1].y,'share 1月 must sit at 1 o-clock');
      }else{
        assert.ok(pts.every((p,i)=>i===0||pts[0].x<p.x),'share 1宫 must be leftmost');
        assert.ok(pts.every((p,i)=>i===3||pts[3].y>p.y),'share 4宫 must be bottommost');
        assert.ok(pts.every((p,i)=>i===6||pts[6].x>p.x),'share 7宫 must be rightmost');
        assert.ok(pts.every((p,i)=>i===9||pts[9].y<p.y),'share 10宫 must be topmost');
        assert.ok(pts[1].y>pts[0].y&&pts[1].x>pts[0].x,'share 2宫 below & right of 1宫');
        assert.ok(pts[11].y<pts[0].y&&pts[11].x>pts[0].x,'share 12宫 above & right of 1宫');
      }
    };
    const monthLabels=Array.from({length:12},(_,i)=>(i+1)+'月');
    const houseLabels=Array.from({length:12},(_,i)=>(i+1)+'宫');

    // Keyboard switching on draw screen: ArrowRight -> 十二宫位, ArrowLeft -> 时钟.
    await page.locator('#yearModeClock').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'yearModeHouses');
    assert.equal(await page.locator('#yearModeHouses').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('#yearModeClock').getAttribute('aria-selected'),'false');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lx-prefs')).yearMode),'houses');
    assert.ok((await page.locator('#fanPrompt').innerText()).includes('已选 0 / 12 · 1宫'));
    assert.equal((await page.locator('.year-slot-center').innerText()).trim(),'1宫');
    await checkWheel('#slots .slot','houses');

    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'yearModeClock');
    assert.equal(await page.locator('#yearModeClock').getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('#yearModeHouses').getAttribute('aria-selected'),'false');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lx-prefs')).yearMode),'clock');
    assert.ok((await page.locator('#fanPrompt').innerText()).includes('已选 0 / 12 · 1月'));
    assert.equal((await page.locator('.year-slot-center').innerText()).trim(),'1月');
    await checkWheel('#slots .slot','clock');
    if(output)await page.screenshot({path:path.join(output,'year-draw.png')});

    const chosen=['M00','M01','M02','M03','M04','M05','M06','M07','M08','M09','M11','M10'];
    await pick(page,chosen);
    await page.locator('#rvRow').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
    assert.equal(await page.locator('#yearModeTabs').isVisible(),true);
    assert.equal(await page.locator('#rvRow .rcard').count(),12);
    assert.deepEqual(await page.locator('#rvRow .rposition').allTextContents(),monthLabels);

    for(const [width,height] of [[320,568],[390,844],[430,932],[844,390],[1440,900]]){
      await page.setViewportSize({width,height});await page.waitForTimeout(80);
      await checkWheel('#rvRow .rcard','clock');
    }
    await page.setViewportSize({width:390,height:844});await page.waitForTimeout(80);

    // Flip 1月 on the wheel, flip 4月 from the list, switch focus back to 1月, straighten 1月.
    await page.locator('#rvRow .rcard[data-i="0"] .flip').click();
    await page.waitForTimeout(450);
    assert.equal(await page.locator('#yearFocus .yf-pos').innerText(),'1月');
    assert.equal(await page.locator('#yearFocus .yf-name').innerText(),'愚者');
    assert.equal(await page.locator('#yearList .yl-item').first().locator('.yl-name').innerText(),'愚者');
    await page.locator('#yearList [data-year-i="3"]').click();
    await page.waitForTimeout(450);
    assert.equal(await page.locator('#yearFocus .yf-pos').innerText(),'4月');
    await page.locator('#rvRow .rcard[data-i="0"] .flip').click();
    assert.equal(await page.locator('#yearFocus .yf-pos').innerText(),'1月');
    await page.locator('#yearFocus .straighten').click();
    assert.ok((await page.locator('#yearFocus .yf-rev').innerText()).includes('逆位（已旋正）'));
    assert.ok((await page.locator('#yearList .yl-item').first().innerText()).includes('逆位（已旋正）'));

    // Reveal remaining cards via button.
    assert.equal(await page.locator('#revealAll').isVisible(),true);
    await page.locator('#revealAll').click();
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#rvRow .rcard.flipped').count(),12);
    assert.equal(await page.locator('#revealAll').isVisible(),false);
    assert.equal(await page.locator('#rvHidden').isVisible(),false);
    assert.equal(await page.locator('.wheel-action').count(),0);
    assert.equal(await page.locator('#shareBtn').isVisible(),true);

    const clockRec=(await history(page))[0];
    assert.equal(clockRec.spread,'year');
    assert.equal(clockRec.yearMode,'clock');
    assert.equal(clockRec.cards.length,12);
    assert.deepEqual(clockRec.cards.map(c=>c.position),monthLabels);
    assert.equal(clockRec.cards[0].rev,true);assert.equal(clockRec.cards[0].uprighted,true);
    if(output)await page.screenshot({path:path.join(output,'year-reveal.png'),fullPage:true});
    await page.locator('#themeBtn').click();
    if(output)await page.screenshot({path:path.join(output,'year-reveal-dark.png'),fullPage:true});
    await page.locator('#themeBtn').click();

    await page.evaluate(()=>{if(window.__origRandom)Math.random=window.__origRandom;window.drawn=[];const f=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t,x,y,...a){window.drawn.push({text:t,x,y});return f.call(this,t,x,y,...a)}});
    await page.locator('#shareBtn').click();await page.locator('#shareOv').waitFor({state:'visible'});
    const drawn=await page.evaluate(()=>window.drawn);
    assert.ok(drawn.some(d=>d.text==='年轮牌阵'));
    assert.equal(drawn.some(d=>d.text===new Date().getFullYear()+' 年'),false);
    checkShareWheel(drawn,monthLabels,'clock');
    if(output)fs.writeFileSync(path.join(output,'year-share.png'),Buffer.from((await page.locator('#shareImg').getAttribute('src')).split(',')[1],'base64'));
    await page.locator('#shareClose').click();

    // Live switch to 十二宫位 right on #reveal preserves flips/uprighting and updates history in place.
    await page.locator('#yearModeHouses').click();
    assert.equal(await page.locator('#rvRow .rcard.flipped').count(),12);
    assert.equal(await page.locator('#rvRow .rcard[data-i="0"]').evaluate(el=>el.classList.contains('uprighted')),true);
    assert.deepEqual(await page.locator('#rvRow .rposition').allTextContents(),houseLabels);
    assert.equal(await page.locator('#yearFocus .yf-pos').innerText(),'1宫');
    assert.ok((await page.locator('#yearFocus .yf-rev').innerText()).includes('逆位（已旋正）'));
    assert.deepEqual(await page.locator('#yearList .yl-pos').allTextContents(),houseLabels);
    assert.ok((await page.locator('#yearList .yl-item').first().innerText()).includes('逆位（已旋正）'));
    const allRecs=await history(page);
    assert.equal(allRecs.length,1);
    const housesRec=allRecs[0];
    assert.equal(housesRec.id,clockRec.id);
    assert.equal(housesRec.ts,clockRec.ts);
    assert.equal(housesRec.yearMode,'houses');
    assert.deepEqual(housesRec.cards.map(c=>c.position),houseLabels);

    for(const [width,height] of [[320,568],[390,844],[430,932],[844,390],[1440,900]]){
      await page.setViewportSize({width,height});await page.waitForTimeout(80);
      await checkWheel('#rvRow .rcard','houses');
    }
    await page.setViewportSize({width:390,height:844});await page.waitForTimeout(80);
    if(output)await page.screenshot({path:path.join(output,'year-houses-reveal.png'),fullPage:true});

    await page.evaluate(()=>window.drawn=[]);
    await page.locator('#shareBtn').click();await page.locator('#shareOv').waitFor({state:'visible'});
    const housesDrawn=await page.evaluate(()=>window.drawn);
    assert.ok(housesDrawn.some(d=>d.text==='年轮牌阵'));
    assert.equal(housesDrawn.some(d=>d.text===new Date().getFullYear()+' 年'),false);
    checkShareWheel(housesDrawn,houseLabels,'houses');
    if(output)fs.writeFileSync(path.join(output,'year-houses-share.png'),Buffer.from((await page.locator('#shareImg').getAttribute('src')).split(',')[1],'base64'));
    await page.locator('#shareClose').click();

    // History re-share isolation: switch fresh draw back to 时钟, re-share saved 十二宫位 record.
    await page.locator('#reShuffle').click();
    await page.locator('#yearModeClock').click();
    await page.locator('#historyBtn').click();
    assert.equal((await page.locator('.hd-spread').first().innerText()).trim(),'年轮牌阵');
    assert.equal(await page.locator('.hd-item:first-child .hd-reading-card').count(),12);
    await page.waitForFunction(()=>[...document.querySelectorAll('.hd-item:first-child .hd-thumb img')].every(img=>!img.hidden&&img.complete&&img.naturalWidth>0));
    await page.evaluate(()=>window.drawn=[]);
    await page.locator('.hd-share').first().click();await page.locator('#shareOv').waitFor({state:'visible'});
    const redrawn=await page.evaluate(()=>window.drawn);
    assert.ok(redrawn.some(d=>d.text==='年轮牌阵'));
    assert.equal(redrawn.some(d=>d.text===new Date().getFullYear()+' 年'),false);
    checkShareWheel(redrawn,houseLabels,'houses');
    await page.locator('#shareClose').click();

    // Legacy year record without yearMode or positions falls back cleanly to 时钟 mode (1月..12月).
    const legacyYear={id:'legacy-year',ts:clockRec.ts,spread:'year',cards:clockRec.cards.map(({position,...c})=>c)};
    await page.evaluate(r=>localStorage.setItem('lx-history',JSON.stringify([r])),legacyYear);
    await page.locator('#drawBtn').click();
    await page.locator('#yearModeHouses').click();
    await page.locator('#historyBtn').click();
    await page.waitForFunction(()=>[...document.querySelectorAll('.hd-item:first-child .hd-thumb img')].every(img=>!img.hidden&&img.complete&&img.naturalWidth>0));
    await page.evaluate(()=>window.drawn=[]);
    await page.locator('.hd-share').first().click();await page.locator('#shareOv').waitFor({state:'visible'});
    const legacyDrawn=await page.evaluate(()=>window.drawn);
    checkShareWheel(legacyDrawn,monthLabels,'clock');
    await page.locator('#shareClose').click();
    await context.close();
  });

  assert.deepEqual(errors,[],'Uncaught browser errors');
  const report={passed:reports,failures,errors,limitations};
  if(output)fs.writeFileSync(path.join(output,'browser-report.json'),JSON.stringify(report,null,2));
  return report;
}
module.exports={run};
if(require.main===module) {
  const engine=process.env.BROWSER_ENGINE||'chromium';const launcher=require('playwright')[engine];
  (async()=>{const browser=await launcher.launch({headless:true});try{const report=await run(browser,process.argv[2]||'http://127.0.0.1:8765/',process.argv[3]);console.log(JSON.stringify(report,null,2));if(report.failures.length)process.exitCode=1;}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
}
