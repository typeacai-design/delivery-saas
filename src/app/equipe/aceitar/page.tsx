'use client'
import {useState} from 'react'
import {useRouter} from 'next/navigation'
export default function AceitarConvite(){
 const router=useRouter()
 const [message,setMessage]=useState('Confirme para entrar na equipe com o endereço convidado.')
 const [busy,lock]=useState(false)
 async function accept(){
 const params=new URLSearchParams(window.location.hash.slice(1)||window.location.search)
 const token=params.get('token'),invite=params.get('invite')
 if(!token){setMessage('Convite inválido.');return}
 lock(true)
 try{
 const r=await fetch('/api/usuarios-loja/aceitar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,invite})})
 const b=await r.json()
 if(!r.ok)throw Error(b.error)
 setMessage('Convite aceito. Abrindo painel…');router.replace('/dashboard')
 }catch(e){setMessage(e instanceof Error?e.message:'Tente novamente.');lock(false)}
 }
 return <main className="min-h-screen grid place-items-center p-6 text-center"><div className="glass p-8"><h1 className="text-xl font-semibold">Acesso à equipe</h1><p className="hint mt-3">{message}</p><button disabled={busy} className="rounded-xl bg-green-700 text-white p-3 mt-5" onClick={accept}>Aceitar convite</button></div></main>
}