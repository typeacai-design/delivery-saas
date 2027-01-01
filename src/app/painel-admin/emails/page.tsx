import {getAdminSession} from '@/lib/admin-auth'
import {redirect} from 'next/navigation'
import AdminShell from '../(main)/admin-shell'
import '../(main)/admin.css'
import Central from './central'
export default async function Page(){
 if(!await getAdminSession())redirect('/painel-admin/login')
 return <AdminShell><Central/></AdminShell>
}