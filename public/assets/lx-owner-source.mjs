export async function lxReference(){
 const auth=window.LXAuth,uid=auth?.getUser()?.id;
 if(!uid||auth.getRole()!=='owner')throw Error('للمالك فقط');
 const {data,error}=await auth.client.from('lx_str_library').select('body,part').eq('edition','lx1').order('part');
 if(error||data?.length!==16||data.some((r,i)=>r.part!==i))throw Error('تعذّر تحميل مرجع LX الخاص');
 const bytes=Uint8Array.from(atob(data.map(x=>x.body).join('')),c=>c.charCodeAt(0));
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
 if(hash!=='c0a371957bad75edfbfbc661b69bbbd08e24cf486960825a8349cfa9adb32594'||auth.getUser()?.id!==uid||auth.getRole()!=='owner')throw Error('تعذر التحقق من المرجع أو الجلسة');
 return bytes;
}