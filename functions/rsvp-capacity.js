export const SESSION_CAPACITY=8;

// Each normalized email has one record. The transaction covers the whole session
// so simultaneous submissions cannot claim more than eight places.
export async function reserveRsvp(db,eventId,key,record){
  const result=await db.ref(`rsvps/${eventId}`).transaction(current=>{
    const records=current||{};
    if(Object.hasOwn(records,key)||Object.keys(records).length>=SESSION_CAPACITY)return;
    return {...records,[key]:record};
  });
  const records=result.snapshot.val()||{};
  const enrolledCount=Object.keys(records).length;
  // Concurrent requests may finish out of order; never replace a newer count
  // with an older one, or recreate an event that an administrator deleted.
  await db.ref(`events/${eventId}`).transaction(event=>event?{
    ...event,enrolledCount:Math.max(event.enrolledCount||0,enrolledCount)
  }:null);
  return {created:result.committed,accepted:Object.hasOwn(records,key),enrolledCount};
}
