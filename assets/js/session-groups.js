export const sessionGroups=[
  {id:'group1',number:1,period:'afternoon'},
  {id:'group2',number:2,period:'afternoon'},
  {id:'group3',number:3,period:'evening'},
  {id:'group4',number:4,period:'evening'}
];
export function eventGroup(event){
  const number=Number(event.name.match(/\bgroup\s*([1-4])\b/i)?.[1]||0);
  // Renumber legacy evening groups without changing their reservation IDs.
  if(number){
    if(number<=2&&!/afternoon/i.test(event.name)&&(/evening/i.test(event.name)||event.session==='evening'))return `group${number+2}`;
    return `group${number}`;
  }
  return event.session==='evening'?'group3':null;
}
export function groupTitle(id){
  const group=sessionGroups.find(group=>group.id===id);
  if(!group)return '';
  return `Hope & Healing – ${group.period==='afternoon'?'Afternoon':'Evening'} Group ${group.number}`;
}
export function sessionTitle(event){return groupTitle(eventGroup(event))||event.name;}
export function matchesSessionFilter(event,filter){return filter==='all'||event.session===filter||eventGroup(event)===filter;}
