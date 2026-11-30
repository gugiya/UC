import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
interface Member{id:number;name:string;department:string;isExcluded:boolean}
interface Access{id:string;groupwareId:string;displayName:string;isActive:boolean;enabled:boolean;role:'admin'|'viewer'|'leader'|'user'|null;department:string|null;memberId:number|null}
function PermissionRow({user,members,onSaved,onAccessError}:{user:Access;members:Member[];onSaved:()=>void;onAccessError:()=>void}){
 const [enabled,setEnabled]=useState(user.enabled);
 const [role,setRole]=useState(user.role??'user');
 const [department,setDepartment]=useState(user.department??'');
 const [memberId,setMemberId]=useState(user.memberId?String(user.memberId):'');
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 async function save(){setBusy(true);setMessage('');try{
 const response=await fetch(`/api/admin/team-members/permissions/${encodeURIComponent(user.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled,role,department,memberId:memberId?Number(memberId):null})});
 const result=await response.json();if(!response.ok){if([401,403].includes(response.status))onAccessError();throw new Error(result.error??result.message??'저장 실패');}setMessage(result.message);onSaved();
 }catch(error){setMessage((error as Error).message);}finally{setBusy(false);}}
 const control='h-9 rounded-md border border-slate-300 bg-white px-2 text-sm max-w-full';
 return <tr className="border-b align-top"><td className="p-3"><p className="font-medium">{user.displayName}</p><p className="text-xs text-slate-500">{user.groupwareId}</p>{!user.isActive&&<p className="text-xs text-red-600">계정 차단됨</p>}</td>
 <td className="p-3"><label className="flex items-center gap-2"><input aria-label={`${user.displayName} UC 사용 허용`} type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)} disabled={busy}/>허용</label></td>
 <td className="p-3"><select aria-label={`${user.displayName} UC 역할`} className={control} value={role} onChange={event=>{const next=event.target.value as typeof role;setRole(next);if(next==='admin')setDepartment('');if(['admin','viewer'].includes(next))setMemberId('');}} disabled={busy}><option value="admin">전체 관리자</option><option value="viewer">전체 조회 (조회 전용)</option><option value="leader">팀장</option><option value="user">일반 사용자</option></select></td>
 <td className="p-3"><select aria-label={`${user.displayName} 조회 부서`} className={control} value={department} disabled={busy||role==='admin'} onChange={event=>{setDepartment(event.target.value);setMemberId('');}}><option value="">{['admin','viewer'].includes(role)?'전체 부서':'부서 선택'}</option>{[...new Set(members.map(member=>member.department))].sort().map(dept=><option key={dept}>{dept}</option>)}</select></td>
 <td className="p-3"><select aria-label={`${user.displayName} 본인 팀원 연결`} className={control} value={memberId} disabled={busy||['admin','viewer'].includes(role)} onChange={event=>setMemberId(event.target.value)}><option value="">{role==='user'?'본인 선택 (필수)':'선택 사항'}</option>{members.filter(member=>member.department===department).map(member=><option value={member.id} key={member.id}>{member.name}{member.isExcluded?' (적용 제외)':''}</option>)}</select></td>
 <td className="p-3"><Button size="sm" disabled={busy} onClick={save}>{busy?'저장 중…':'저장'}</Button>{message&&<p role="status" className="mt-2 max-w-52 text-xs">{message}</p>}</td></tr>;
}
export default function UcPermissions({onAccessError}:{onAccessError:()=>void}){
 const [search,setSearch]=useState('');
 const [users,setUsers]=useState<Access[]>([]);const [members,setMembers]=useState<Member[]>([]);const [error,setError]=useState('');const [loading,setLoading]=useState(true);
 async function load(){setError('');try{const response=await fetch('/api/admin/team-members/permissions',{credentials:'same-origin'});const data=await response.json();if(!response.ok){if([401,403].includes(response.status))onAccessError();throw new Error(data.error??data.message??'권한 조회 실패');}setUsers(data.users);setMembers(data.members);}catch(error){setError((error as Error).message);}finally{setLoading(false);}}
 useEffect(()=>{void load();},[]);
 return <section className="rounded-xl border bg-white p-5 space-y-4"><div className="flex items-center justify-between gap-3"><h2 className="font-semibold">UC 조회 권한</h2><Button variant="outline" size="sm" onClick={load}>새로고침</Button></div>
 <p className="text-sm text-slate-600">전체 관리자는 모든 부서를 조회·관리하며 여러 계정에 지정할 수 있습니다. 전체 조회는 조회 부서를 ‘전체 부서’로 두면 모든 부서를, 특정 부서를 고르면 그 부서만 조회만 할 수 있습니다. 팀장은 지정 부서, 일반 사용자는 연결한 본인 데이터만 조회합니다. 팀원 등록·수정은 UC 전체 관리자에게만 허용되며, 인증센터 사용자 관리의 ‘UC 팀원 관리’에서 권한을 별도로 부여합니다. 목록에 없는 인원은 인증센터에 로그인 계정을 먼저 등록해주세요.</p>
 {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
 <Input aria-label="권한 대상 성명 또는 로그인 ID 검색" placeholder="성명 또는 로그인 ID 검색" value={search} onChange={event=>setSearch(event.target.value)} className="max-w-sm" />
 {loading?<p>불러오는 중…</p>:<div className="overflow-x-auto"><table className="w-full min-w-[880px] text-left text-sm"><thead className="bg-slate-50"><tr>{['사용자','UC 사용','역할','조회 부서','본인 팀원 연결','관리'].map(label=><th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{users.filter(user=>`${user.displayName} ${user.groupwareId}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map(user=><PermissionRow key={JSON.stringify([user.id,user.enabled,user.role,user.department,user.memberId])} user={user} members={members} onSaved={()=>{}} onAccessError={onAccessError}/>)}</tbody></table></div>}
 </section>;
}
