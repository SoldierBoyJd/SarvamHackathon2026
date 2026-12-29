// Local sample accounts cannot issue a session cookie or sign in to the API.
export const judges = [
  {id:'member-aarav', name:'Aarav', full:'Aarav Kulkarni', initials:'AK', city:'Bengaluru', hint:'Ask everyone a question', color:'#904628'},
  {id:'member-aaji', name:'Aaji', full:'Vasudha Kulkarni', initials:'VK', city:'Pune', hint:'Share a recipe or a story', color:'#355d50'},
  {id:'member-diya', name:'Diya', full:'Diya Mehta', initials:'DM', city:'London', hint:'Plan a call across time zones', color:'#70445b'},
] as const;
const key = 'apnaa:judge-profile';
function current() {
  try {
    if (location.pathname === '/auth/callback') return;
    const id = sessionStorage.getItem(key);
    return judges.find(profile => profile.id === id);
  } catch { return; }
}
export const demoAccount = current();
export const demoSelf = demoAccount ?? judges[0];
export function enterDemo(id:string) {
  if (!judges.some(profile => profile.id === id)) return;
  sessionStorage.setItem(key,id);
  location.replace('/');
}
export function exitDemo() {
  sessionStorage.removeItem(key);
  location.replace('/login');
}
