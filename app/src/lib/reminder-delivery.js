export async function deliverClaimed(userId, key, payload, {claim,send,release}) {
  if (!(await claim(userId,key))) return false;
  let delivered;
  try { delivered=await send(userId,payload); }
  catch(err) { await release(userId,key); throw err; }
  if (delivered===0) { await release(userId,key); return false; }
  return true;
}
