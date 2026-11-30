import {createContext,useCallback,useContext,useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {useLocation} from 'wouter';
import {useQueryClient} from '@tanstack/react-query';
import {BarChart3,Loader2,LockKeyhole} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Card,CardContent,CardDescription,CardHeader,CardTitle} from '@/components/ui/card';
export interface UcIdentity{userId:string;displayName:string;role:'admin'|'viewer'|'leader'|'user';department:string|null;scopeKey:string;departments:string[];canSelectDepartment?:boolean}
const Context=createContext<UcIdentity|null>(null);
export const useUcAccess=()=>useContext(Context);
const login='https://auth.gugiya.net/?returnTo='+encodeURIComponent('https://uc.gugiya.net/');
interface GateError{message:string;code?:string;loginUrl?:string}
export function UcGate({children}:{children:ReactNode}){
 const [path]=useLocation();const bypass=path==='/admin/team-members';
 const [user,setUser]=useState<UcIdentity|null>(null);const [checking,setChecking]=useState(true);const [error,setError]=useState<GateError|null>(null);
 const cache=useQueryClient();const last=useRef('');const generation=useRef(0);const mounted=useRef(true);
 const check=useCallback(async()=>{const sequence=++generation.current;try{
  const response=await fetch('/api/uc/session',{credentials:'same-origin',cache:'no-store'});const data=await response.json();if(!mounted.current||sequence!==generation.current)return;
  if(!response.ok){cache.clear();setUser(null);setError({message:data.error??'접근 권한을 확인할 수 없습니다.',code:data.code,loginUrl:data.loginUrl});return;}
  const signature=JSON.stringify(data);if(last.current!==signature){cache.clear();last.current=signature;}
  setUser(data);setError(null);
 }catch{if(mounted.current&&sequence===generation.current){setUser(null);setError({message:'서버에 연결할 수 없습니다.'});}}finally{if(mounted.current)setChecking(false);}},[cache]);
 useEffect(()=>{if(bypass)return;mounted.current=true;
 void check();const timer=window.setInterval(check,60000);window.addEventListener('focus',check);
 return()=>{mounted.current=false;++generation.current;window.clearInterval(timer);window.removeEventListener('focus',check);};
 },[bypass,check]);
 if(bypass)return <>{children}</>;
 if(checking)return <main className="min-h-screen bg-slate-100 flex items-center justify-center"><div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin"/>로그인 상태 확인 중</div></main>;
 if(!user)return <UcLogin gateError={error} onLoggedIn={check}/>;
 const label=user.role==='admin'?'전체 관리자 · 전체 부서':user.role==='viewer'?(user.department?`${user.department} · 부서 조회 · 조회 전용`:'전체 조회 · 전체 부서 · 조회 전용'):user.role==='leader'?`${user.department} · 팀장 · 조회 전용`:`${user.department} · 본인 데이터 · 조회 전용`;
 return <Context.Provider value={user}><div className="border-b bg-slate-900 px-4 py-2 text-xs text-white flex flex-wrap justify-end items-center gap-3"><span>{user.displayName} · {label}</span><a className="underline" href={login+'&logout=1'}>계정 전환</a></div><div key={last.current}>{children}</div></Context.Provider>;
}
// Mirrors the auth.gugiya.net login card (migration-tool/src/pages/login.tsx).
function UcLogin({gateError,onLoggedIn}:{gateError:GateError|null;onLoggedIn:()=>Promise<void>}){
 const [groupwareId,setGroupwareId]=useState('');const [password,setPassword]=useState('');
 const [error,setError]=useState('');const [submitting,setSubmitting]=useState(false);
 // A missing session is the normal signed-out state, so it gets no alert.
 const shown=error||(gateError&&gateError.code!=='AUTH_REQUIRED'?gateError.message:'');
 const passwordChange=!error&&gateError?.code==='PASSWORD_CHANGE_REQUIRED'?gateError.loginUrl:undefined;
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const id=groupwareId.trim();
  if(!id){setError('그룹웨어 ID를 입력해 주세요.');return;}
  if(!password){setError('비밀번호를 입력해 주세요.');return;}
  setError('');setSubmitting(true);
  try{
   const response=await fetch('/api/uc/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({groupwareId:id,password})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok){setError(data.error??'로그인할 수 없습니다.');return;}
   setPassword('');await onLoggedIn();
  }catch{setError('서버에 연결할 수 없습니다.');}finally{setSubmitting(false);}
 }
 return <main className="min-h-screen bg-slate-100 flex items-center justify-center px-4">
  <Card className="w-full max-w-sm border-slate-200 shadow-lg">
   <CardHeader className="space-y-4 text-center">
    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white"><BarChart3 className="h-6 w-6"/></div>
    <div><CardTitle className="text-xl text-slate-900">Amaranth10 구축현황 대시보드</CardTitle><CardDescription className="mt-2">등록된 인원만 이용할 수 있습니다.</CardDescription></div>
   </CardHeader>
   <CardContent>
    <form className="space-y-4" onSubmit={submit}>
     <div className="space-y-1.5"><Label htmlFor="groupware-id">Amaranth10 그룹웨어 ID</Label>
      <Input id="groupware-id" value={groupwareId} onChange={event=>setGroupwareId(event.target.value)} placeholder="Amaranth10 그룹웨어 ID 입력" autoComplete="username" autoCapitalize="none" autoFocus/></div>
     <div className="space-y-1.5"><Label htmlFor="password">비밀번호</Label>
      <div className="relative"><LockKeyhole className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"/>
       <Input id="password" type="password" value={password} onChange={event=>setPassword(event.target.value)} placeholder="비밀번호 입력" autoComplete="current-password" className="pl-9"/></div></div>
     {shown&&<div role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{shown}{passwordChange&&<> <a className="font-medium underline" href={passwordChange}>인증센터에서 변경하기</a></>}</div>}
     <Button type="submit" className="w-full" disabled={submitting}>{submitting?<><Loader2 className="mr-2 h-4 w-4 animate-spin"/>확인 중</>:'접속하기'}</Button>
    </form>
    <p className="mt-5 text-center text-sm text-slate-500">ID 생성이 필요하여 관리자에게 요청하세요.</p>
    <p className="mt-5 text-center text-xs text-slate-400">접근 시도와 접속기록이 저장됩니다.</p>
   </CardContent>
  </Card>
 </main>;
}
