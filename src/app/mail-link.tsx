'use client'
import {usePathname} from 'next/navigation'
export default function MailLink(){
 const p=usePathname()
 return ['/painel-admin','/painel-admin/configuracoes','/painel-admin/lojistas'].includes(p||'')?<a href="/painel-admin/emails" style={{display:'block',position:'relative',zIndex:20,textAlign:'center',padding:'9px',background:'#075d36',color:'white',fontWeight:700}}>✉ Central de E-mails</a>:null
}