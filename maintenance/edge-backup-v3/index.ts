// Candidate only. Separate function; leave existing v2 endpoint untouched.
Deno.serve(async (req) => {
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 if(req.method!=="POST") return reply({error:"Method not allowed"},405);
 const token=req.headers.get("x-backup-token")||"";
 if(!/^[a-f0-9]{64}$/.test(token)) return reply({error:"Access denied"},403);
 let body; try{body=await req.json();}catch{return reply({error:"Invalid request"},400);}
 const hash=body?.known_hash;
 if(hash!=null&&(typeof hash!=="string"||!/^[a-f0-9]{32}$/.test(hash)))return reply({error:"Invalid hash"},400);
 try{
   const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),url=Deno.env.get("SUPABASE_URL");
   if(!key||!url)return reply({error:"Configuration error"},503);
   const response=await fetch(url+"/rest/v1/rpc/adore_emergency_snapshot_v3",{method:"POST",
      headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
      body:JSON.stringify({backup_token:token,known_hash:hash??null})});
   if(!response.ok)return reply({error:response.status===403?"Access denied":"Backup unavailable"},response.status===403?403:503);
   return new Response(await response.text(),{headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 }catch{return reply({error:"Backup unavailable"},503);}
});
