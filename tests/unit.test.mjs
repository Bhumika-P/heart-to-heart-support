import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {runInNewContext} from 'node:vm';
import {pagePath,legacyRedirect} from '../scripts/routes.mjs';
import {eventInput,occurrences,rsvpInput,contactInput} from '../functions/validation.js';
const base={name:'Morning support',description:'A welcoming session.',locationTitle:'Community room',address:'123 Example Street',timezone:'America/Chicago',session:'morning',startLocal:'2030-10-26T10:00',endLocal:'2030-10-26T11:30',rsvpOpen:true};
test('biweekly recurrence preserves local time across daylight saving',()=>{const rows=occurrences({...base,occurrences:3},0);assert.equal(rows.length,3);assert.equal(rows[1].startLocal,'2030-11-09T10:00');assert.equal(rows[1].startAt-rows[0].startAt,14*86400000+3600000);});
test('event validation rejects invalid duration, recurrence, zones and past dates',()=>{for(const value of [{...base,endLocal:'2030-10-26T09:00'},{...base,timezone:'invalid/zone'},{...base,startLocal:'2000-01-01T10:00'}])assert.throws(()=>eventInput(value));assert.throws(()=>occurrences({...base,occurrences:100}));assert.throws(()=>eventInput({...base,startLocal:'2030-03-10T02:30',endLocal:'2030-03-10T04:00'},0));});
test('forms validate data and normalize email without HTML interpretation',()=>{assert.equal(rsvpInput({eventId:'abc',name:'<script>name</script>',email:' PERSON@EXAMPLE.COM '}).email,'person@example.com');assert.throws(()=>rsvpInput({eventId:'../admins',name:'X',email:'a@b.com'}));assert.throws(()=>contactInput({name:'X',email:'x@y.com\r\nBcc:a@b.com',subject:'X',message:'This is a message'}));assert.throws(()=>contactInput({name:'X',email:'a@b.com',subject:'X',message:'short'}));});
test('public HTML preserves the complete source home and about wording',async()=>{const source=JSON.parse((await readFile(new URL('../docs/source-content.json',import.meta.url),'utf8')).replace(/^\uFEFF/,''));const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#x27;');for(const [key,file,start] of [['Home Page','index.html',1],['ABOUT','about.html',2]]){const page=await readFile(new URL('../'+file,import.meta.url),'utf8');for(const paragraph of source[key].slice(start))assert.ok(page.includes(escape(paragraph)),`${file} missing: ${paragraph.slice(0,70)}`);}});
test('rules expose events only and never permit direct client writes',async()=>{const rules=JSON.parse(await readFile(new URL('../firebase-realtime-database-rules.json',import.meta.url),'utf8'));assert.equal(rules.rules['.read'],false);assert.equal(rules.rules['.write'],false);assert.equal(rules.rules.events['.read'],true);assert.match(rules.rules.rsvps['.read'],/admins/);assert.match(rules.rules.messages['.read'],/admins/);});
test('release versions agree in packages, public metadata, and every canonical page',async()=>{
 const root=resolve(import.meta.dirname,'..'),pkg=JSON.parse(await readFile(resolve(root,'package.json'),'utf8'));
 assert.equal(JSON.parse(await readFile(resolve(root,'functions/package.json'),'utf8')).version,pkg.version);
 assert.equal((await readFile(resolve(root,'dist/assets/data/version.txt'),'utf8')).trim(),pkg.version);
 for(const file of (await readdir(root)).filter(f=>f.endsWith('.html'))){
  const output=file==='index.html'?'index.html':file.slice(0,-5)+'/index.html';
  assert.ok((await readFile(resolve(root,'dist',output),'utf8')).includes(`<span data-version>v${pkg.version}</span>`),output);
 }
});
test('all internal HTML file links resolve and public build excludes private source files',async()=>{const root=resolve(import.meta.dirname,'..');for(const file of (await readdir(root)).filter(f=>f.endsWith('.html'))){const page=await readFile(resolve(root,file),'utf8');for(const match of page.matchAll(/(?:href|src)="([^"]+)"/g)){const url=match[1];if(/^(https?:|#|mailto:)/.test(url))continue;const path=decodeURIComponent(url.split(/[?#]/)[0]);if(path.startsWith('assets/js/'))continue;await readFile(resolve(root,path));}}const dist=await readdir(resolve(root,'dist'));assert.ok(!dist.includes('admins.txt'));assert.ok(!dist.includes('functions'));const contact=await readFile(resolve(root,'dist/contact/index.html'),'utf8');assert.ok(!contact.includes('heartsriseagain@gmail.com'));});

import {participantMail,reminderDue} from '../functions/participant-mail.js';
import {meetingGroups,invitationDue,invitationMail,parseSubscriptionToken,subscriptionLink} from '../functions/event-subscriptions.js';
import {DateTime} from '../functions/node_modules/luxon/build/es6/luxon.mjs';
test('subscription opt-in is explicit and independent of the 24-hour reminder',()=>{
 const data={eventId:'event',name:'Visitor',email:'visitor@example.test'};
 assert.equal(rsvpInput(data).subscriptionOptIn,false);
 assert.equal(rsvpInput({...data,subscriptionOptIn:'on',reminderOptIn:true}).subscriptionOptIn,false);
 assert.equal(rsvpInput({...data,subscriptionOptIn:true}).reminderOptIn,false);
 assert.equal(rsvpInput({...data,reminderOptIn:true}).subscriptionOptIn,false);
});
test('one calendar-week invitation groups both sessions and preserves local time across DST',()=>{
 const morning=eventInput({...base,startLocal:'2030-11-04T10:00',endLocal:'2030-11-04T11:30'},0);
 const evening=eventInput({...base,session:'evening',startLocal:'2030-11-04T18:00',endLocal:'2030-11-04T19:30'},0);
 const next=eventInput({...base,startLocal:'2030-11-18T10:00',endLocal:'2030-11-18T11:30'},0);
 const groups=meetingGroups({morning,evening,next},0);
 assert.equal(groups.length,2);assert.equal(groups[0].sessions.length,2);
 assert.equal(DateTime.fromMillis(groups[0].dueAt,{zone:base.timezone}).toFormat("yyyy-MM-dd'T'HH:mm"),'2030-10-28T10:00');
 assert.equal(morning.startAt-groups[0].dueAt,7*86400000+3600000);
 const active={status:'active',confirmedAt:groups[0].dueAt-1};
 assert.equal(invitationDue(groups[0],active,groups[0].dueAt-1),false);
 assert.equal(invitationDue(groups[0],active,groups[0].dueAt),true);
 assert.equal(invitationDue(groups[0],{...active,status:'pending'},groups[0].dueAt),false);
 assert.equal(invitationDue(groups[0],{...active,status:'unsubscribed'},groups[0].dueAt),false);
 assert.equal(invitationDue(groups[0],active,groups[0].dueAt+86400000),false);
 const body=invitationMail(groups[0],'https://example.test/unsubscribe');
 for(const text of ['MORNING SESSION','EVENING SESSION','10:00 AM','6:00 PM','RSVPs are open.','There is no fee to attend','Start at Start to Finish Strong','two accompanying workbooks','sponsorship','schedule.html','example.test/unsubscribe','separate 24-hour'])assert.ok(body.includes(text),text);
 assert.doesNotMatch(body,/\$10/);
 const missing=invitationMail(meetingGroups({morning},0)[0],'unsubscribe');assert.ok(missing.includes('No session has been published'));
});
test('subscription management links are opaque, validated, and kept in URL fragments',()=>{
 const key='a'.repeat(64),nonce='b'.repeat(64),link=subscriptionLink('unsubscribe',key,nonce);
 assert.deepEqual(parseSubscriptionToken(key+'.'+nonce),[key,nonce]);
 assert.ok(link.includes('subscription.html#action=unsubscribe'));assert.ok(!link.includes('@'));
 for(const token of ['',key,'../events','a'.repeat(500)])assert.throws(()=>parseSubscriptionToken(token));
});
test('reminders require opt-in, remain within the send window, and stop once sent',()=>{
 const now=100000000,event={startAt:now+24*3600000};
 assert.equal(reminderDue(event,{reminderOptIn:true},now),true);
 assert.equal(reminderDue(event,{reminderOptIn:false},now),false);
 assert.equal(reminderDue(event,{reminderOptIn:true,reminderDelivery:{status:'sent'}},now),false);
 assert.equal(reminderDue({startAt:now-1},{reminderOptIn:true},now),false);
 assert.equal(reminderDue({startAt:now+26*3600000},{reminderOptIn:true},now),false);
 assert.equal(reminderDue({startAt:now+30*60000},{reminderOptIn:true},now),false);
 assert.equal(reminderDue(event,{reminderOptIn:true,reminderDelivery:{status:'failed'}},now),true);
});
test('confirmation and reminder include the selected session and contact information',()=>{
 const event={name:'Morning meeting',startAt:Date.UTC(2030,0,1,16),endAt:Date.UTC(2030,0,1,18),timezone:'America/Chicago',locationTitle:'Community Room',address:'123 Example Street'};
 const confirmation=participantMail({reminderOptIn:true},event);
 for(const phrase of ['Morning meeting','10:00 AM','12:00 PM','Community Room','123 Example Street','There is no fee to attend','Start at Start to Finish Strong','two accompanying workbooks','hthlifecoaching@gmail.com','schedule.html','requested a reminder'])assert.ok(confirmation.includes(phrase),phrase);
 assert.doesNotMatch(confirmation,/\$10/);
 assert.doesNotMatch(participantMail({},event,true),/\$10/);
 assert.ok(!participantMail({reminderOptIn:false},event).includes('requested a reminder'));
 assert.ok(participantMail({},event,true).includes('requested reminder'));
});

test('clean live pages link to real directory pages and rooted assets',async()=>{
 const root=resolve(import.meta.dirname,'..'),dist=resolve(root,'dist');
 for(const file of (await readdir(root)).filter(f=>f.endsWith('.html'))){
  const output=file==='index.html'?'index.html':file.slice(0,-5)+'/index.html';
  const html=await readFile(resolve(dist,output),'utf8');
  assert.ok(html.includes(`https://support.hearttoheartlifecoaching.com${pagePath(file)}`));
  for(const [,url] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
   if(/^(https?:|#|mailto:)/.test(url))continue;
   assert.ok(url.startsWith('/'),`${output}: unrooted ${url}`);
   assert.ok(!/\.html(?:[?#]|$)/.test(url),`${output}: old page URL ${url}`);
   const path=decodeURIComponent(url.split(/[?#]/)[0]);
   await readFile(resolve(dist,'.'+path+(path.endsWith('/')?'index.html':'')));
  }
 }
 const home=await readFile(resolve(dist,'index.html'),'utf8');
 assert.match(home,/<a href="https:\/\/hearttoheartlifecoaching.com\/">Main Website<\/a>/);
 const schedule=await readFile(resolve(dist,'schedule/index.html'),'utf8');
 assert.ok(schedule.includes('id="subscribe-dialog"'));assert.ok(schedule.includes('name="subscriptionOptIn"'));
});
test('legacy page redirects preserve RSVP filters and opaque subscription fragments',()=>{
 for(const [path,search,hash] of [['/schedule/','?session=evening',''],['/subscription/','','#action=confirm&token=opaque-token']]){
  const html=legacyRedirect(path),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];let destination;
  runInNewContext(script,{URL,location:{origin:'https://support.hearttoheartlifecoaching.com',search,hash,replace:url=>{destination=url;}}});
  assert.equal(destination,'https://support.hearttoheartlifecoaching.com'+path+search+hash);
 }
});

test('session capacity accepts eight unique emails, rejects overflow, and keeps sessions separate',async()=>{
  const {reserveRsvp}=await import('../functions/rsvp-capacity.js');
  const data={'events/first':{name:'First'},'events/second':{name:'Second'}},queues=new Map();
  const db={ref(path){return {transaction(update){
    const result=(queues.get(path)||Promise.resolve()).then(()=>{
      const next=update(structuredClone(data[path]??null));
      const committed=next!==undefined;
      if(committed)data[path]=structuredClone(next);
      const snapshot=structuredClone(data[path]??null);
      return {committed,snapshot:{val:()=>snapshot}};
    });
    queues.set(path,result.then(()=>{}));return result;
  }}}};
  const record={email:'one@example.test',name:'Original name'};
  const first=await reserveRsvp(db,'first','one',record);assert.equal(first.created,true);
  const duplicate=await reserveRsvp(db,'first','one',{...record,name:'Changed'});
  assert.equal(duplicate.accepted,true);assert.equal(duplicate.created,false);
  assert.equal(data['rsvps/first'].one.name,'Original name');
  const competing=await Promise.all(Array.from({length:12},(_,i)=>reserveRsvp(db,'first',`person${i}`,{email:`person${i}@example.test`})));
  assert.equal(competing.filter(r=>r.created).length,7);
  assert.equal(competing.filter(r=>!r.accepted).length,5);
  assert.equal(Object.keys(data['rsvps/first']).length,8);
  assert.equal(data['events/first'].enrolledCount,8);
  assert.equal((await reserveRsvp(db,'first','one',record)).accepted,true);
  assert.equal((await reserveRsvp(db,'second','one',record)).created,true);
  assert.equal(data['events/second'].enrolledCount,1);
});

test('capacity count handles an empty local transaction cache before server retry',async()=>{
 const {reserveRsvp}=await import('../functions/rsvp-capacity.js');
 let publishedCount;
 const db={ref(path){return {async transaction(update){
   const initial=update(null);assert.notEqual(initial,undefined,'allow the server to retry a cold-cache transaction');
   const current=path.startsWith('events/')?{name:'Existing',enrolledCount:3}:{previous:{email:'previous@example.test'}};
   const next=update(current);if(path.startsWith('events/'))publishedCount=next.enrolledCount;
   return {committed:true,snapshot:{val:()=>next}};
 }}}};
 const result=await reserveRsvp(db,'session','new',{email:'new@example.test'});
 assert.equal(result.accepted,true);assert.equal(result.enrolledCount,2);assert.equal(publishedCount,3);
});

test('four Hope & Healing groups preserve legacy evening reservations and filter afternoon groups separately',async()=>{
 const {sessionGroups,eventGroup,groupTitle,matchesSessionFilter}=await import('../assets/js/session-groups.js');
 assert.deepEqual(sessionGroups.map(g=>g.id),['group1','group2','group3','group4']);
 const legacy1={id:'original-one',name:'Evening Session Group 1',session:'evening'};
 const legacy2={id:'original-two',name:'Evening Session Group 2',session:'evening'};
 const afternoon={id:'new-afternoon',name:'Hope & Healing – Afternoon Group 1',session:'evening'};
 assert.equal(eventGroup(legacy1),'group3');assert.equal(eventGroup(legacy2),'group4');
 assert.equal(eventGroup(afternoon),'group1');
 assert.equal(groupTitle('group2'),'Hope & Healing – Afternoon Group 2');
 assert.equal(eventGroup({name:'Evening Session Group 3',session:'evening'}),'group3');
 assert.equal(eventGroup({name:'Evening Session Group 4',session:'evening'}),'group4');
 assert.deepEqual([legacy1,legacy2,afternoon].filter(e=>matchesSessionFilter(e,'group1')).map(e=>e.id),['new-afternoon']);
 assert.deepEqual([legacy1,legacy2,afternoon].filter(e=>matchesSessionFilter(e,'group3')).map(e=>e.id),['original-one']);
});

test('four-group rows preserve reservations and keep pending Group 4 closed until enabled',async()=>{
 const helpers=await import('../assets/js/session-groups.js');
 const source=await readFile(new URL('../assets/js/schedule.js',import.meta.url),'utf8');
 const render=source.slice(source.indexOf('function render(){'),source.indexOf('if(backendReady)onValue'));
 function el(tag,text,cls){return {tag,text,cls,dataset:{},children:[],append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},setAttribute(){}};}
 const list=el('div'),notice={},document={querySelector(){return null},querySelectorAll(){return []}};
 const events=[{id:'original',name:'Evening Session Group 3',session:'evening',rsvpOpen:true},{id:'pending',name:'Evening Session Group 4',session:'evening',rsvpOpen:false}];
 const selected=[];
 function check(filter){Function('events','filter','list','notice','document','el','eventTime','action','openRsvp',...Object.keys(helpers),render+';render();')(events,filter,list,notice,document,el,()=>'',(label,handler)=>({tag:'button',handler}),e=>selected.push(e.id),...Object.values(helpers));}
 check('all');assert.deepEqual(list.children.map(group=>group.dataset.group),['group1','group2','group3','group4']);
 for(const group of [list.children[0],list.children[1],list.children[3]])assert.equal(group.children[0].children.filter(n=>n.tag==='button').length,0);
 list.children[2].children[0].children.find(n=>n.tag==='button').handler();assert.deepEqual(selected,['original']);
 check('group4');assert.equal(list.children.length,1);assert.equal(list.children[0].dataset.group,'group4');
 assert.ok(list.children[0].children[0].children.some(n=>n.text==='Meeting dates and times will be announced soon.'));
 assert.ok(list.children[0].children[0].children.some(n=>n.text==='RSVP enrollment is not open yet.'));
 events[1].rsvpOpen=true;check('group4');list.children[0].children[0].children.find(n=>n.tag==='button').handler();assert.deepEqual(selected,['original','pending']);
});

test('admin date and time preview uses the selected timezone and seasonal abbreviation', async()=>{
  const {sessionDatePreview}=await import('../assets/js/session-date-time.js');
  assert.equal(sessionDatePreview('2027-01-08','18:30','20:30','America/Chicago'),'Friday, January 8, 2027 · 6:30 PM – 8:30 PM CST');
  assert.equal(sessionDatePreview('2027-07-09','18:30','20:30','America/Chicago'),'Friday, July 9, 2027 · 6:30 PM – 8:30 PM CDT');
  assert.equal(sessionDatePreview('','','','America/Chicago'),'Choose a date, starting time, and ending time.');
});
