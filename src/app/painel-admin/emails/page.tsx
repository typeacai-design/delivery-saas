import {getAdminSession} from '@/lib/admin-auth'
import {redirect} from 'next/navigation'
import Central from './central'
export default async function Page(){
 if(!await getAdminSession())redirect('/painel-admin/login')
 return <Central/>
}