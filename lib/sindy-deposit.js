// All amount arithmetic is integer satang, never floating-point baht.
export function normalizeDeposit(value,stylist) {
  const fail=msg=>{throw Object.assign(new Error(msg),{status:400});};
  if(value===undefined)return undefined;
  if(stylist!=='Sindy')fail('ระบบมัดจำรองรับเฉพาะ Sindy');
  if(!value||typeof value!=='object'||Array.isArray(value))fail('ข้อมูลมัดจำไม่ถูกต้อง');
  const {status,amount_satang,slip_jpeg,remove_slip}=value;
  if(!['none','pending','paid'].includes(status)||!Number.isSafeInteger(amount_satang)||amount_satang<0||amount_satang>100000000||(status==='none'?amount_satang!==0:amount_satang===0))fail('กรุณาตรวจสอบยอดมัดจำ');
  if(remove_slip!==undefined&&typeof remove_slip!=='boolean')fail('ข้อมูลสลิปไม่ถูกต้อง');
  const result={status,amount_satang};
  if(remove_slip===true)result.remove_slip=true;
  if(slip_jpeg!==undefined){
    if(status!=='paid'||remove_slip===true||typeof slip_jpeg!=='string'||slip_jpeg.length>682668||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(slip_jpeg))fail('ไฟล์สลิปไม่ถูกต้อง');
    const image=Buffer.from(slip_jpeg,'base64');
    if(image.length<4||image.length>512000||image[0]!==255||image[1]!==216||image[2]!==255||image.at(-2)!==255||image.at(-1)!==217)fail('รองรับเฉพาะ JPEG ขนาดไม่เกิน 500 KB');
    result.slip_jpeg=slip_jpeg;
  }
  return result;
}
