// Format the entered wall-clock time in the selected meeting timezone.
export function sessionDatePreview(date,start,end,timezone){
  if(!date||!start||!end)return 'Choose a date, starting time, and ending time.';
  const wall=Date.parse(`${date}T${start}:00Z`);
  const partsFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  let instant=wall;
  for(let i=0;i<3;i++){
    const parts=Object.fromEntries(partsFormatter.formatToParts(instant).map(p=>[p.type,p.value]));
    const shown=Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
    instant+=wall-shown;
  }
  const day=new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(Date.parse(`${date}T12:00:00Z`));
  const clock=value=>new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:'UTC'}).format(Date.parse(`${date}T${value}:00Z`));
  const zone=new Intl.DateTimeFormat('en-US',{timeZone:timezone,timeZoneName:'short'}).formatToParts(instant).find(p=>p.type==='timeZoneName').value;
  return `${day} · ${clock(start)} – ${clock(end)} ${zone}`;
}
