// Separate V7 candidate, deploy only after authorization for financial evidence backup.
// The credential is validated in the existing private database credential table.
Deno.serve(async (req)=>{
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const token=req.headers.get("x-backup-token")||"";
 if(!/^[a-f0-9]{64}$/.test(token))return reply({error:"Access denied"},403);
 let p;try{p=await req.json();}catch{return reply({error:"Invalid request"},400);}
 const action=p?.action;
 if(!["manifest","slip"].includes(action))return reply({error:"Invalid action"},400);
 if(action==="slip"&&(!/^[1-9][0-9]{0,18}$/.test(p.booking_id||"")||!/^[a-f0-9]{64}$/.test(p.sha256||"")))return reply({error:"Invalid slip request"},400);
 try{
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),url=Deno.env.get("SUPABASE_URL");
  if(!key||!url)return reply({error:"Backup unavailable"},503);
  const response=await fetch(url+"/rest/v1/rpc/adore_deposit_backup_v7",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({backup_token:token,p_action:action,p:action==="slip"?{booking_id:p.booking_id,sha256:p.sha256}:{}})});
  if(!response.ok){const e=await response.json().catch(()=>({}));return reply({error:e.code==="42501"?"Access denied":"Backup unavailable"},e.code==="42501"?403:503);}
  const data=await response.json();return data===null?reply({error:"Evidence changed or unavailable"},409):reply(data);
 }catch{return reply({error:"Backup unavailable"},503);}
});
