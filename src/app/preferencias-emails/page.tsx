'use client'
import {useState,useEffect} from 'react'
import {models} from '@/lib/wd-mail'
export default function Pref(){
 const [opts,set]=useState<Record<string,boolean>>({}),[msg,show]=useState('Carregando…'),[ready,enable]=useState(false)
 async function save(options?:Record<string,boolean>){
 try{const r=await fetch('/api/preferencias-emails',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({options})})
 const data=await r.json()
 if(!r.ok){show(data.error);return}
 set(data);enable(true);show(options?'Preferências salvas.':'')}catch{show('Falha de conexão.')}
 }
 useEffect(()=>{void save()},[])
 return <main className="mx-auto max-w-lg p-6 text-center"><h1 className="text-2xl font-bold text-green-800">E-mails da loja</h1>
 <p className="my-4">Escolha quais novidades e resultados deseja receber. Avisos de acesso, atendimento e cobrança continuam ativos.</p>
 {ready? <>{Object.keys(models).filter(k=>models[k].optional).map(k=><label className="block p-3" key={k}><input type="checkbox" checked={!!opts[k]} onChange={e=>set({...opts,[k]:e.target.checked})}/> {models[k].subject}</label>)}
 <button className="rounded-xl bg-green-700 text-white px-5 py-3" onClick={()=>save(opts)}>Salvar preferências</button><button className="block mx-auto p-4 underline" onClick={()=>save({})}>Cancelar todos os opcionais</button></>:<a href="/login">Entrar como lojista</a>}
 <p role="status">{msg}</p><a className="block p-5" href="/configuracoes">Voltar às configurações</a></main>
}