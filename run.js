// اختبار شامل: يشغّل الخادم على قاعدة بيانات مؤقتة
const os=require('os'),path=require('path'),fs=require('fs');
process.env.DATA_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'rq-'));
process.env.ADMIN_EMAIL='admin@test.com';process.env.ADMIN_PASSWORD='AdminPass123';
const app=require('../server.js');
const assert=require('assert');
const srv=app.listen(0,async()=>{
  const base='http://127.0.0.1:'+srv.address().port;
  const jar=()=>({c:''});
  async function call(j,m,u,b){
    const r=await fetch(base+u,{method:m,headers:{'Content-Type':'application/json',cookie:j.c},body:b?JSON.stringify(b):(m==='GET'?undefined:'{}')});
    const sc=r.headers.get('set-cookie'); if(sc)j.c=sc.split(';')[0];
    let d={};try{d=await r.json()}catch(e){} return {s:r.status,d};
  }
  let n=0;const ok=(c,t)=>{assert(c,t);console.log('✓',t);n++};
  try{
    const A=jar(),S1=jar(),S2=jar(),anon=jar();
    // تسجيل
    ok((await call(S1,'POST','/api/register',{name:'سارة',email:'s1@t.com',password:'password1'})).s===200,'تسجيل مشاركة 1');
    ok((await call(S2,'POST','/api/register',{name:'نورة',email:'s2@t.com',password:'password2'})).s===200,'تسجيل مشاركة 2');
    ok((await call(anon,'POST','/api/register',{name:'x',email:'s1@t.com',password:'password1'})).s===409,'رفض بريد مكرر');
    ok((await call(anon,'POST','/api/register',{name:'x',email:'bad',password:'short'})).s===400,'رفض بيانات غير صالحة');
    // قبل الموافقة
    ok((await call(S1,'POST','/api/login',{email:'s1@t.com',password:'password1'})).s===200,'دخول المشاركة قبل الموافقة');
    ok((await call(S1,'GET','/api/me')).d.status==='pending','الحالة: بانتظار الموافقة');
    ok((await call(S1,'POST','/api/records/hifz',{surah:'البقرة'})).s===403,'منع الكتابة قبل الموافقة');
    ok((await call(anon,'POST','/api/login',{email:'s1@t.com',password:'wrong'})).s===401,'رفض كلمة مرور خاطئة');
    // المشرفة
    ok((await call(A,'POST','/api/login',{email:'admin@test.com',password:'AdminPass123'})).s===200,'دخول المشرفة');
    const list=(await call(A,'GET','/api/admin/users')).d;
    ok(list.length===2&&list.every(u=>u.status==='pending'),'ظهور طلبات التسجيل');
    ok((await call(S1,'GET','/api/admin/users')).s===403,'المشاركة لا تدخل لوحة المشرفة');
    ok((await call(anon,'GET','/api/admin/users')).s===401,'الزائر لا يدخل لوحة المشرفة');
    const id1=list.find(u=>u.email==='s1@t.com').id,id2=list.find(u=>u.email==='s2@t.com').id;
    ok((await call(A,'POST','/api/admin/users/'+id1+'/status',{status:'approved'})).s===200,'موافقة على 1');
    ok((await call(A,'POST','/api/admin/users/'+id2+'/status',{status:'rejected'})).s===200,'رفض 2');
    ok((await call(S2,'GET','/api/records/hifz')).s===401||(await call(S2,'GET','/api/records/hifz')).s===403,'المرفوضة لا تدخل');
    // بيانات
    const r=await call(S1,'POST','/api/records/hifz',{month:'رجب',week:'الأسبوع الأول',day:'السبت',surah:'البقرة',ayat:'1-5',rating:'ممتاز'});
    ok(r.s===200&&r.d.id,'إضافة سجل حفظ');
    ok((await call(S1,'PUT','/api/records/'+r.d.id,{month:'رجب',surah:'آل عمران'})).s===200,'تعديل السجل');
    ok((await call(S1,'GET','/api/records/hifz')).d[0].surah==='آل عمران','حفظ التعديل');
    for(const k of ['review','listen','tartil','karrir','masafa','mutashabih','gharib','basaer','arafto','fatabioh','munajat_tasbih','munajat_dua','munajat_istiadha'])
      ok((await call(S1,'POST','/api/records/'+k,{text:'x',done:true})).s===200,'نوع بيانات: '+k);
    ok((await call(S1,'POST','/api/records/evil',{})).s===404,'رفض نوع غير معروف');
    // دخول من جهاز آخر
    const S1b=jar();await call(S1b,'POST','/api/login',{email:'s1@t.com',password:'password1'});
    ok((await call(S1b,'GET','/api/records/hifz')).d.length===1,'البيانات من جهاز آخر');
    // استقلال: الموافقة على 2 ثم محاولة الوصول لبيانات 1
    await call(A,'POST','/api/admin/users/'+id2+'/status',{status:'approved'});
    const S2b=jar();await call(S2b,'POST','/api/login',{email:'s2@t.com',password:'password2'});
    ok((await call(S2b,'GET','/api/records/hifz')).d.length===0,'المشاركة 2 لا ترى بيانات 1');
    ok((await call(S2b,'PUT','/api/records/'+r.d.id,{surah:'اختراق'})).s===404,'منع تعديل سجل الغير');
    ok((await call(S2b,'DELETE','/api/records/'+r.d.id)).s===404,'منع حذف سجل الغير');
    ok((await call(S2b,'GET','/api/admin/users/'+id1+'/records/hifz')).s===403,'المشاركة لا تستعمل واجهة المشرفة');
    ok((await call(S1,'GET','/api/records/hifz')).d[0].surah==='آل عمران','بيانات 1 سليمة');
    // المشرفة تطلع
    ok((await call(A,'GET','/api/admin/users/'+id1+'/records/hifz')).d[0].surah==='آل عمران','المشرفة تطلع على بيانات المشاركة');
    // الومضة
    ok((await call(S1,'PUT','/api/admin/flash',{flash:'x'})).s===403,'المشاركة لا تغيّر الومضة');
    ok((await call(A,'PUT','/api/admin/flash',{flash:'ومضة جديدة'})).s===200,'المشرفة تغيّر الومضة');
    ok((await call(S1,'GET','/api/me')).d.flash==='ومضة جديدة','ظهور الومضة');
    // حذف
    ok((await call(S1,'DELETE','/api/records/'+r.d.id)).s===200,'حذف سجل');
    // CSRF: غير JSON
    const raw=await fetch(base+'/api/records/hifz',{method:'POST',headers:{'Content-Type':'text/plain',cookie:S1.c},body:'{}'});
    ok(raw.status===415,'رفض الطلبات غير JSON');
    // خروج
    await call(S1,'POST','/api/logout');ok((await call(S1,'GET','/api/me')).s===401,'تسجيل الخروج');
    // رفض لاحق يقطع الجلسة
    await call(A,'POST','/api/admin/users/'+id2+'/status',{status:'rejected'});
    ok((await call(S2b,'GET','/api/records/hifz')).s===401,'إلغاء جلسة المرفوضة');
    // كلمات المرور مشفّرة
    const db=require('better-sqlite3')(path.join(process.env.DATA_DIR,'rabee.db'));
    ok(!db.prepare('SELECT pass_hash FROM users').all().some(u=>u.pass_hash.includes('password')),'كلمات المرور مشفّرة');
    console.log('\nنجحت جميع الاختبارات ('+n+')');srv.close();process.exit(0);
  }catch(e){console.error('✗ فشل:',e.message,e.stack.split('\n')[1]);process.exit(1)}
});
